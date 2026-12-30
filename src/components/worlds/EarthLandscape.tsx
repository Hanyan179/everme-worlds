import type {SceneDetail} from '@everme/api-types';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { connections, itinerary, routes } from '@/lib/voyage';
import { ids, looks, lookLabel, type LookId } from '@/scenes/catalog';
import {
  ArrowLeft,
  Maximize,
  Minimize,
  Waves,
  Layers,
  ChevronUp,
  Compass,
  Trees,
  Sparkles,
  TrainFront,
  X,
  ArrowUpRight,
  Brush,
  CloudSun,
  ChevronDown,
} from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/auth';
import { useSiteConfig } from '@/data/siteConfig';
import { aboutContentQueryOptions } from '@/data/pageContent';
import { useReadingPlan } from '@/data/readingPlan';
import { worldsQuery } from '@/data/worlds';
import { localizedPath, useLocale } from '@/hooks/useLocale';
import { focusKey, sameRoom, type ReadingRoom } from '@/lib/scenicReading';
import { guideTo, guidedPath, upcoming } from '@/store/landscapeCollection';
import { LocaleLink } from '@/i18n/locale-link';
import { stripLocalePrefix } from '@/i18n/start-i18n';
import { sceneNameIn } from '@/lib/evermeWorld';
import {
  collectionScene,
  boatHref,
  isOrbitPlace,
  universeHref,
  ORBIT_PLACES,
  LANDSCAPE_PLACES,
  landscapeHref,
  trialLink,
  isBoundWorld,
  skylineHref,
  trainHref,
  type CollectionPlace,
  type CollectionEdition,
  orbitHref,
} from '@/lib/worlds';
import { RoutePreview } from './ScenePreview';
import { futurePages } from './usePublicScenery';
import { TimeLens } from './TimeLens';
import { LandscapeObject } from './LandscapeObject';
import { TrialControls } from './TrialControls';
import { WalkControl } from './WalkControl';
import './InkFlight.css';
import './JourneyChrome.css';
import './Crosswind.css';

// The transparent section must still receive touch and wheel movement.
// Only the fading interface leaves the tab order during a crossing.
function followCamera(node: HTMLDivElement | null) {
  if (!node) return;
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const sync = () => {
    const phase = root.dataset.passage;
    node.inert =
      (node.hasAttribute('data-playing') || phase === 'prepare' || phase === 'travel') &&
      !reduced.matches &&
      !root.classList.contains('no-gpu');
  };
  sync();
  const watch = new MutationObserver(sync);
  watch.observe(root, { attributes: true, attributeFilter: ['data-passage', 'class'] });
  watch.observe(node, { attributes: true, attributeFilter: ['data-playing'] });
  reduced.addEventListener('change', sync);
  return () => {
    watch.disconnect();
    reduced.removeEventListener('change', sync);
  };
}

export function EarthLandscape({
  place,
  search,
  edition = 'public',
  look,
  sample: initialSize,
  inlet = false,
  studio,
}: {
  studio?:SceneDetail;
  inlet?: boolean;
  place: CollectionPlace;
  search: string;
  edition?: CollectionEdition;
  look?: LookId;
  sample?: number;
}) {
  const { isOwner } = useAuth();
  const { t } = useTranslation();
  const locale = useLocale();
  const { data, isSuccess: mapReady } = useQuery(worldsQuery);
  const { disabled_pages } = useSiteConfig();
  const earth = data?.filter(isBoundWorld).find((w) => w.id === 'earth');
  const orbitOpen = (!!earth || edition === 'private') && !isOrbitPlace(place);
  const homeOpen = !disabled_pages.includes('about');
  // A deliberate flight through an empty sky can land at the cape.
  // Be conservative if the plan list is still loading or unavailable.
  const fromMeadow = edition === 'public' && place === 'prairie' && !look;
  const skyCanRead = homeOpen && earth?.resource.reference.kind === 'page';
  const future = useQuery({
    ...aboutContentQueryOptions,
    enabled: fromMeadow && skyCanRead,
    staleTime: 0,
    retry: false,
  });
  const flyThrough =
    fromMeadow &&
    mapReady &&
    (!skyCanRead || (future.isSuccess && !future.isFetching && futurePages(future.data.chapters, locale).length === 0));
  const scene = inlet ? 'tidal-inlet' : collectionScene(place, look);
  // The real sky can be visible a frame before the router releases
  // this page. Never flash the outgoing month over the emerging suns.
  const reachedSky = useRouterState({ select: (s) => stripLocalePrefix(s.location.pathname) === '' });
  const line = useMemo(() => connections(scene, search, homeOpen), [scene, search, homeOpen]);
  const rail = look === 'look-sea-rail';
  const routesRef = useRef<HTMLDialogElement>(null);
  const readHereRef = useRef<((key: string) => void) | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [readAlong, setReadAlong] = useState<{ pause: () => boolean }>();
  const cosmic = isOrbitPlace(place);
  const [scrub, setScrub] = useState<{ scene: string; from: number; size: number }>();
  const sample = scrub?.scene === scene && scrub.from === initialSize ? scrub.size : initialSize;
  const showCount = useCallback(
    (value: number | undefined) => {
      setScrub(
        value === undefined || initialSize === undefined ? undefined : { scene, from: initialSize, size: value },
      );
    },
    [scene, initialSize],
  );
  const rehearsal = sample !== undefined && edition === 'private' && isOwner;
  const variants = ids.filter((key) => {
    if (looks[key].place !== place) return false;
    if (rehearsal || look === key) return true;
    if (inlet) return key === 'look-night-drift';
    return key !== 'look-night-drift' && key !== 'look-side-b' && key !== 'look-ink-flight' && key !== 'look-crosswind';
  });
  // There is a single way back at the top left. Keep the orbit link
  // in the route sheet, separate from the return to a visited object.
  const arrival = !rehearsal && !!line.station;
  const previousLabel = rehearsal ? undefined : line.backLabel;
  const previous = previousLabel ? line.route(false, edition) : undefined;
  const personal = edition === 'private' && isOwner && !rehearsal && !studio;
  const { data: plan, isError: planFailed } = useReadingPlan(personal);
  // "Visit" from the editor carries a reference in this tab, never in
  // the URL. Resolve the selected scene before mounting its reader. Use
  // replace so Back returns to the original row, not an empty intermediate.
  const navigate = useNavigate();
  const field = new URLSearchParams(search).get('field');
  const source = focusKey({ place, look }, edition);
  const pendingKey = personal && !inlet ? upcoming(source) : undefined;
  const [arrivingRef] = useState(() => (pendingKey ? source : undefined));
  const calendar = !studio && !look && !rehearsal && (place === 'saturn' || place === 'blackhole');
  const selectedField = place === 'saturn' ? 'stars' : 'library';
  const onClock = calendar && field !== selectedField && arrivingRef !== source && !pendingKey;
  const chosen = pendingKey && !planFailed ? plan?.route(pendingKey, { place, look }) : undefined;
  const transfer = chosen && !sameRoom(chosen, { place, look }) ? chosen : undefined;
  useLayoutEffect(() => {
    if (!pendingKey || !transfer || upcoming(source) !== pendingKey) return;
    const next = guidedPath(source)?.next;
    guideTo(focusKey(transfer, edition), pendingKey, next);
    void navigate({
      href: localizedPath(landscapeHref(transfer.place, edition, transfer.look), locale),
      replace: true,
      resetScroll: false,
    });
  }, [pendingKey, source, transfer, edition, locale, navigate]);
  const purpose = (dest: CollectionPlace, variant?: LookId) => {
    if (rehearsal) return t('worlds.trial.sample');
    if (edition === 'public') return t('worlds.routeNote.' + (variant ?? dest));
    if (!variant && dest === 'saturn') return t('worlds.era.orbit');
    if (!variant && dest === 'blackhole') return t('worlds.era.lookBack');
    const authored = variant ? lookLabel(variant, locale, 'carrier') : t('worlds.carrier.' + dest);
    const amount = plan?.items({ place: dest, look: variant }).length;
    return amount === 0 ? t('worlds.voyage.blank') : amount ? authored + ' · ' + amount : authored;
  };
  const closeRoutes = () => routesRef.current?.close();
  function readRoute(room: ReadingRoom, key: string) {
    if (scene === collectionScene(room.place, room.look)) {
      readHereRef.current?.(key);
      return;
    }
    if (inlet && room.look === 'look-night-drift' && flightRef.current?.(true, key)) return;
    guideTo(focusKey(room, edition), key);
    void navigate({ href: localizedPath(landscapeHref(room.place, edition, room.look), locale) });
  }
  const nextScene = (dest: CollectionPlace, variant?: LookId) =>
    rehearsal ? trialLink(dest, sample, variant) : { to: landscapeHref(dest, edition, variant) };
  const changeView = (variant?: LookId) =>
    rehearsal ? trialLink(place, sample, variant) : { to: line.nearby(place, edition, variant) };
  const choices: readonly CollectionPlace[] = cosmic ? ORBIT_PLACES : LANDSCAPE_PLACES;
  const [quiet, setQuiet] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const flightRef = useRef<(forward: boolean, reading?: string) => boolean>(null);
  const onWing = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    if (flightRef.current?.(!look)) event.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || document.querySelector('dialog[open]')) return;
      if (e.target instanceof Element && e.target.closest('input,select,textarea,[contenteditable="true"]')) return;
      if (document.querySelector('.scene-reading')) return;
      if (e.key === 'Escape') setQuiet(false);
      if (e.key.toLowerCase() === 'h') setQuiet((v) => !v);
      // Only the editor's synthetic tour cycles through storage slots.
      // Visitors follow the train ticket and narrative connections.
      if (rehearsal && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        const i = choices.indexOf(place),
          n = choices.length;
        const next = choices[(i + n + (e.key === 'ArrowRight' ? 1 : -1)) % n];
        navRef.current?.querySelector<HTMLAnchorElement>('[data-for="' + next + '"]')?.click();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [place, choices, rehearsal]);
  if (transfer || (pendingKey && !plan && !planFailed)) return null;
  return (
    <section
      className="earth-landscape"
      hidden={place === 'blackhole' && reachedSky}
      aria-labelledby="landscape-title"
      data-studio={studio?true:undefined}
      data-place={place}
      data-look={look}
      data-inlet={inlet || undefined}
      data-sea={inlet || look === 'look-night-drift' || undefined}
      data-time={onClock || undefined}
      data-edition={edition}
      data-quiet={quiet}
      data-trial={rehearsal ? sample : undefined}
    >
      <div className="landscape-controls" ref={followCamera}>
        <button
          type="button"
          className="landscape-quiet"
          onClick={() => setQuiet((v) => !v)}
          aria-label={t(quiet ? 'worlds.walk.show' : 'worlds.walk.hide')}
          aria-pressed={quiet}
        >
          {quiet ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
        <div className="landscape-caption">
          {studio?<a className="world-breadcrumb" href="/admin/scenes"><ArrowLeft size={14} aria-hidden/>{t('worlds.studio.backToScenes')}</a>:<LocaleLink
            className="world-breadcrumb"
            data-return={previous ? previousLabel : undefined}
            to={previous ?? (orbitOpen ? orbitHref(edition) : universeHref(edition))}
          >
            <ArrowLeft size={14} aria-hidden />
            {previous
              ? t('worlds.voyage.' + previousLabel)
              : orbitOpen
                ? t('worlds.earthOrbit.backToOrbit')
                : t('worlds.universe')}
          </LocaleLink>}
          {rehearsal && initialSize !== undefined && (
            <TrialControls
              key={'trial-' + place}
              place={place}
              count={sample}
              initial={initialSize}
              look={look}
              preview={showCount}
            />
          )}
          {studio&&<div className="landscape-edition">
            <a href={'/admin/scenes?id='+studio.scene.id}>{t('worlds.studio.editScene')}</a>
          </div>}
          {isOwner && !rehearsal && !studio && (
            <div className="landscape-edition">
              <LocaleLink
                className="edition-toggle"
                aria-label={t(edition === 'private' ? 'worlds.studio.editionPublic' : 'worlds.studio.editionPrivate')}
                to={line.here(place, edition === 'private' ? 'public' : 'private')}
              >
                {t('worlds.studio.' + edition)}{' '}
                <span>→ {t('worlds.studio.' + (edition === 'private' ? 'public' : 'private'))}</span>
              </LocaleLink>
              <a href={'/admin/pages?tab=worlds#' + edition + '-' + place}>{t('worlds.studio.manage')}</a>
            </div>
          )}
          {calendar && (place === 'saturn' || !onClock) && (
            <nav className="landscape-depth">
              <LocaleLink
                to={
                  onClock
                    ? place === 'saturn'
                      ? landscapeHref('saturn', edition, 'look-stars')
                      : landscapeHref('valley', edition, 'look-forest')
                    : landscapeHref(place, edition)
                }
              >
                <Layers size={15} aria-hidden />
                {t(
                  onClock
                    ? place === 'saturn'
                      ? 'worlds.era.influence'
                      : 'worlds.era.library'
                    : place === 'saturn'
                      ? 'worlds.era.orbit'
                      : 'worlds.era.lookBack',
                )}
              </LocaleLink>
            </nav>
          )}
          {!studio && !calendar && variants.length > 0 && !(look && previous) && (
            <div className="landscape-depth">
              {look ? (
                <>
                  <LocaleLink {...changeView()} onClick={look === 'look-daybreak' ? onWing : undefined}>
                    {looks[look].motion === 'rise' ? (
                      <ChevronDown size={15} aria-hidden />
                    ) : (
                      <ChevronUp size={15} aria-hidden />
                    )}
                    {lookLabel(look, locale, 'back')}
                  </LocaleLink>
                  {look === 'look-daybreak' && !rehearsal && (
                    <LocaleLink to={trainHref('cloud', edition)}>
                      <TrainFront size={16} aria-hidden />
                      {t('worlds.voyage.train')}
                    </LocaleLink>
                  )}
                </>
              ) : (
                variants
                  .filter((key) => key !== 'look-sea-rail' || !arrival)
                  .map((key) => (
                    <LocaleLink
                      key={key}
                      onClick={key === 'look-daybreak' || inlet ? onWing : undefined}
                      {...(key === 'look-sea-rail' && !rehearsal
                        ? { to: trainHref('coast', edition) }
                        : key === 'look-daybreak' && flyThrough
                          ? { to: line.nearby('coast', edition) }
                          : changeView(key))}
                    >
                      {key === 'look-forest' ? (
                        <Trees size={16} aria-hidden />
                      ) : key === 'look-stars' ? (
                        <Sparkles size={16} aria-hidden />
                      ) : looks[key].motion === 'rise' ? (
                        <CloudSun size={16} aria-hidden />
                      ) : looks[key].motion === 'dive' ? (
                        <Waves size={16} aria-hidden />
                      ) : looks[key].motion === 'ink' ? (
                        <Brush size={16} aria-hidden />
                      ) : key === 'look-sea-rail' ? (
                        <TrainFront size={16} aria-hidden />
                      ) : (
                        <Layers size={16} aria-hidden />
                      )}
                      {inlet
                        ? t('worlds.voyage.pass')
                        : key === 'look-sea-rail'
                          ? t('worlds.voyage.train')
                          : key === 'look-daybreak' && flyThrough
                            ? t('worlds.voyage.flyToCape')
                            : lookLabel(key, locale, 'action')}
                    </LocaleLink>
                  ))
              )}
            </div>
          )}
          <h1 id="landscape-title" key={place}>
            {studio?studio.scene.name:calendar
              ? t(
                  onClock
                    ? place === 'saturn'
                      ? 'worlds.era.orbit'
                      : 'worlds.era.lookBack'
                    : place === 'saturn'
                      ? 'worlds.era.influence'
                      : 'worlds.era.library',
                )
              : sceneNameIn(scene, locale)}
          </h1>
        </div>
        {studio&&(!studio.items.length||studio.missing.length>0)&&<a className="studio-empty-note" href={'/admin/scenes?id='+studio.scene.id}>
          {t(studio.source_missing||studio.missing.length?'worlds.studio.gap':'worlds.studio.empty')}
        </a>}
        {!studio&&<><button
          className="open-journey"
          title={t('worlds.voyage.along')}
          aria-label={t('worlds.voyage.along')}
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            setMenuOpen(true);
            routesRef.current?.showModal();
          }}
        >
          <Compass size={16} aria-hidden /> <span>{t('worlds.voyage.along')}</span>
        </button>
        <dialog
          className="collection-sheet route-sheet"
          ref={routesRef}
          onClose={() => setMenuOpen(false)}
          aria-labelledby="route-sheet-title"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              const b = event.currentTarget.getBoundingClientRect();
              if (
                event.clientX < b.left ||
                event.clientX > b.right ||
                event.clientY < b.top ||
                event.clientY > b.bottom
              )
                event.currentTarget.close();
            }
          }}
        >
          <header>
            <h2 id="route-sheet-title">{t('worlds.voyage.along')}</h2>
            <button type="button" aria-label={t('worlds.walk.close')} onClick={() => routesRef.current?.close()}>
              <X size={18} />
            </button>
          </header>
          <nav ref={navRef} aria-label={t('worlds.navigation')} className="route-stack">
            {!rehearsal && (
              <div className="route-index">
                <LocaleLink to={skylineHref('atlas', edition)}>
                  {t('worlds.voyage.atlas')}
                  <ArrowUpRight size={15} />
                </LocaleLink>
                {(!!earth || edition === 'private') && (
                  <LocaleLink to={orbitHref(edition)}>
                    {t('worlds.orbit')}
                    <ArrowUpRight size={15} />
                  </LocaleLink>
                )}
              </div>
            )}
            {Object.entries(routes).map(([section, stops]) => {
              if (rehearsal && section === 'arrival') return null;
              return (
                <div key={section} className="route-leg" data-leg={section}>
                  <h3>{t('worlds.voyage.line' + section)}</h3>
                  {stops.map((step, i) => {
                    const afloat = step.id === 'tidal-inlet';
                    if ((step.place === 'home' && !homeOpen) || (afloat && rehearsal)) return null;
                    const caption = step.place === 'home' ? t('worlds.voyage.city') : sceneNameIn(step.id, locale);
                    const description =
                      step.place === 'home'
                        ? t('worlds.routeNote.home')
                        : step.place === 'sky'
                          ? t('worlds.routeNote.sky')
                          : afloat
                            ? t('worlds.routeNote.inlet')
                            : purpose(step.place, step.look);
                    const destination =
                      step.place === 'sky'
                        ? { to: universeHref(edition) }
                        : step.place === 'home'
                          ? { to: skylineHref('harbor', edition) }
                          : afloat
                            ? { to: boatHref(edition) }
                            : nextScene(step.place, step.look);
                    const label = (
                      <>
                        <small>{String(i + 1).padStart(2, '0')}</small>
                        <span>{caption}</span>
                      </>
                    );
                    if (
                      menuOpen &&
                      edition === 'public' &&
                      !afloat &&
                      step.place !== 'home' &&
                      step.place !== 'sky' &&
                      step.place !== 'saturn' &&
                      step.place !== 'blackhole'
                    )
                      return (
                        <RoutePreview
                          key={step.id}
                          to={destination.to}
                          room={{ place: step.place, look: step.look }}
                          current={step.id === scene}
                          fallback={description}
                          close={closeRoutes}
                          read={readRoute}
                        >
                          {label}
                        </RoutePreview>
                      );
                    return (
                      <LocaleLink
                        key={step.id}
                        {...destination}
                        className="route-stop"
                        aria-current={step.id === scene ? 'page' : undefined}
                        onClick={closeRoutes}
                        data-for={step.place}
                      >
                        {label}
                        <small>{description}</small>
                      </LocaleLink>
                    );
                  })}
                </div>
              );
            })}
            <div className="route-excursions">
              <h3>{t('worlds.voyage.lineobjects')}</h3>
              {ids
                .filter(
                  (key) =>
                    !itinerary.some((step) => step.id === key) &&
                    (key !== 'look-side-b' || look === key || rehearsal) &&
                    ((key !== 'look-ink-flight' && key !== 'look-crosswind') || homeOpen || rehearsal),
                )
                .map((entry) => {
                  const where = looks[entry].place;
                  const destination = nextScene(where, entry);
                  const label = (
                    <>
                      <small>
                        {t(
                          entry === 'look-ink-flight' && !rehearsal
                            ? 'worlds.voyage.painting'
                            : entry === 'look-crosswind' && !rehearsal
                              ? 'worlds.voyage.sheets'
                              : 'worlds.voyage.more',
                        )}
                      </small>
                      <span>{lookLabel(entry, locale, 'title')}</span>
                    </>
                  );
                  const description = purpose(where, entry);
                  if (menuOpen && edition === 'public')
                    return (
                      <RoutePreview
                        key={entry}
                        to={destination.to}
                        room={{ place: where, look: entry }}
                        current={entry === scene}
                        fallback={description}
                        close={closeRoutes}
                        read={readRoute}
                      >
                        {label}
                      </RoutePreview>
                    );
                  return (
                    <LocaleLink
                      key={entry}
                      className="route-stop"
                      {...destination}
                      onClick={closeRoutes}
                      aria-current={entry === scene ? 'page' : undefined}
                    >
                      {label}
                      <small>{description}</small>
                    </LocaleLink>
                  );
                })}
            </div>
          </nav>
        </dialog></>}
        <WalkControl
          flightRef={flightRef}
          onReadAlong={setReadAlong}
          key={rail ? [scene, line.via, edition].join('/') : scene}
          place={place}
          scene={scene}
          journey={studio||rehearsal ? undefined : { edition, home: homeOpen, line, flyThrough }}
        />
        {inlet ? (
          <LandscapeObject
            key={'inlet/' + edition}
            place="coast"
            look="look-night-drift"
            edition={edition}
            quiet={quiet}
            onDive={(reading) => flightRef.current?.(true, reading)}
          />
        ) : onClock ? (
          <TimeLens key={place + edition} past={place === 'blackhole'} edition={edition} />
        ) : (
          <LandscapeObject
            key={place + (rehearsal ? 'sample' : edition)}
            place={place}
            edition={edition}
            studio={studio}
            quiet={quiet}
            readHere={readHereRef}
            onSwim={look === 'look-night-drift' ? () => flightRef.current?.(true) ?? false : undefined}
            onReadAlong={readAlong?.pause}
            look={look}
            sample={rehearsal ? sample : undefined}
          />
        )}
      </div>
    </section>
  );
}
