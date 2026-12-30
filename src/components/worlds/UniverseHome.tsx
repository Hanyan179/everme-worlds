import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { aboutContentQueryOptions } from '@/data/pageContent';
import { pickText } from '@/lib/i18nText';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, LockKeyhole, Globe2, ArrowUpRight, SkipForward } from 'lucide-react';
import { stripLocalePrefix } from '@/i18n/start-i18n';
import { useAuth } from '@/contexts/auth';
import { LocaleLink } from '@/i18n/locale-link';
import { useSiteConfig } from '@/data/siteConfig';
import { localizedPath, useLocale } from '@/hooks/useLocale';
import { bindSceneDrag } from '@/scenes/gesture';
import { endCrossing, readCrossing, scrubTo, walkAt, walkTo } from '@/store/landscapeWalk';
import { adjacent, stopHref, stopAtPier, overlapFor, harborStop as portAt } from '@/lib/voyage';
import {
  universeHref,
  skylineHref,
  orbitHref,
  landscapeHref,
  boatHref,
  trainHref,
  LANDSCAPE_PLACES,
} from '@/lib/worlds';
import { SkyAtlas } from './SkyAtlas';
import { HarborRide } from './HarborRide';
import {
  currentStage,
  mooringAt,
  moveBoat,
  listenArrival,
  turnPlanet,
  panAlongPier,
  type ApproachMark,
  type ApproachFrame,
} from '@/store/arrivalLens';
import { keepsHarborView, skyPosition } from '@/store/readingPlace';
import { getRouteScene, setEarthHomeCoords, subscribeEvermeStage } from '@/store/evermeStage';
import './Worlds.css';

const sky = 'orbital-cosmos';
const flight = 1540;
const approach = 2100;
const toHorizon = overlapFor(sky, 'archive-orbit') * 1360;
const landmarks: ApproachMark[] = ['home', ...LANDSCAPE_PLACES, 'room', 'station', 'bay'];

/** Home is a prologue, not a chooser. The whole map remains in the sky menu. */
export default function UniverseHome({ visit, query }: { visit: string; query: string }) {
  const { t } = useTranslation();
  const config = useSiteConfig();
  const { isOwner, loading } = useAuth();
  const args = new URLSearchParams(query);
  const readPrivate = args.get('edition') === 'private';
  const edition = readPrivate && isOwner ? 'private' : 'public';
  const requested = args.get('view');
  const [returning] = useState(() => mooringAt(visit));
  const view = requested ?? (returning ? 'harbor' : null);
  const personal = edition === 'private';
  const rootRef = useRef<HTMLElement>(null);
  const pendingRef = useRef(false);
  const navigate = useNavigate();
  const locale = useLocale();
  const [stage, setStage] = useState<ApproachFrame['stage']>(view === 'harbor' ? 'port' : 'sky');
  // The camera can finish boarding before the first station page loads.
  // Retire the pier controls on departure, even if that page is still pending.
  const route = useSyncExternalStore(subscribeEvermeStage, getRouteScene, () => sky);
  const boardingTrain = route === 'look-sea-rail';
  const near = stage !== 'sky';
  // A direct or reduced-motion return may beat the first WebGL frame.
  // Keep the harbour in view until its camera projects real entrances.
  const [waitingForPort, setWaitingForPort] = useState(view === 'harbor');
  const [finishReturn, setFinishReturn] = useState<ApproachFrame['finishReturn']>();
  const focusDoorRef = useRef(false);
  const [ride, setRide] = useState(returning?.ride);
  const aboard = ride !== undefined;
  const [looking, setLooking] = useState<ApproachMark>();
  const ownerName = config.author.trim();
  // Begin with a person's own words. Don't issue a profile request in the
  // opening sky, or derive a line of biography from the private curation.
  const profile = useQuery({
    ...aboutContentQueryOptions,
    enabled: !config.disabled_pages.includes('about') && (stage === 'descent' || stage === 'port'),
    staleTime: 0,
    retry: false,
  });
  const present =
    profile.isEnabled && profile.isSuccess ? profile.data.chapters.find((c) => c.year === 'NOW') : undefined;
  const working = present && pickText(present.title, locale).trim();
  const glance = (id: ApproachMark) => ({
    onPointerEnter: (e: React.PointerEvent) => {
      if (e.pointerType !== 'touch') setLooking(id);
    },
    onPointerLeave: () => setLooking(undefined),
    onFocus: () => setLooking(id),
    onBlur: () => setLooking(undefined),
  });
  const marksRef = useRef(new Map<ApproachMark, HTMLAnchorElement>());
  useLayoutEffect(() => {
    if (finishReturn || !focusDoorRef.current) return;
    focusDoorRef.current = false;
    rootRef.current?.querySelector<HTMLElement>('.voyage-start')?.focus({ preventScroll: true });
  }, [finishReturn]);
  useEffect(() => {
    if (view === 'atlas') return;
    let last: ApproachFrame['stage'] | undefined;
    let shortcut: ApproachFrame['finishReturn'] | null = null;
    return listenArrival(
      (frame) => {
        if (shortcut !== frame.finishReturn) {
          const finish = frame.finishReturn;
          shortcut = finish;
          focusDoorRef.current = !finish && document.activeElement === rootRef.current?.querySelector('.skip-return');
          setFinishReturn(() => finish);
        }
        // On an orbital descent the route is already decided. The old globe
        // menu must not flash between the atlas and the first layer of clouds.
        const crossing = readCrossing();
        const approaching =
          view === 'harbor' &&
          frame.stage === 'earth' &&
          crossing?.from === sky &&
          crossing.to === 'hearth-ridge' &&
          crossing.phase >= portAt;
        const now = approaching ? 'descent' : frame.stage;
        if (last !== now) {
          last = now;
          setStage(last);
          setLooking(undefined);
          if (last === 'port') setWaitingForPort(false);
        }
        const w = document.documentElement.clientWidth,
          h = innerHeight;
        const placed: { x: number; y: number }[] = [];
        for (const [id, el] of marksRef.current) {
          const point = frame.marks.find((m) => m.id === id);
          const x = (point?.x ?? 0) * w,
            y = (point?.y ?? 0) * h;
          const visible =
            point?.visible &&
            x > 27 &&
            y > 71 &&
            x < w - 27 &&
            y < h - (id === 'bay' ? 10 : 98) &&
            !placed.some((prev) => Math.hypot(prev.x - x, prev.y - y) < 44);
          el.hidden = !visible;
          if (!visible) continue;
          placed.push({ x, y });
          el.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%)';
          if (id === 'bay' && point.width) {
            el.style.setProperty('--hull', Math.round(w * point.width) + 'px');
          }
          const side =
            id === 'bay'
              ? x + w * (point.width ?? 0) * 0.5 + 174 > w
                ? 'left'
                : 'right'
              : x > w * 0.57
                ? 'left'
                : 'right';
          if (el.dataset.side !== side) el.dataset.side = side;
        }
      },
      (toPier) => {
        const port = toPier && !config.disabled_pages.includes('about');
        setRide(undefined);
        walkTo(sky, port ? 1 : 0);
        if (port) scrubTo(sky, 'hearth-ridge', false, portAt);
        else endCrossing(sky);
        setStage(port ? 'port' : 'sky');
        rootRef.current?.style.setProperty(
          '--travel',
          port ? String((flight + approach * portAt) / (flight + approach)) : '0',
        );
      },
      visit,
    );
  }, [view, config.disabled_pages, visit]);
  const room = !config.disabled_pages.includes('about');
  const before = adjacent(sky, -1, room);
  const after = adjacent(sky, 1, room);
  const { lat, lon } = config.launch_pad;
  useEffect(() => {
    setEarthHomeCoords(
      typeof lat === 'number' && typeof lon === 'number' && Number.isFinite(lat) && Number.isFinite(lon)
        ? { lat, lon }
        : null,
    );
  }, [lat, lon]);

  const move = useCallback(
    (pixels: number, fresh?: boolean) => {
      if (
        rootRef.current?.inert ||
        rootRef.current?.hasAttribute('data-aboard') ||
        pendingRef.current ||
        loading ||
        document.querySelector('dialog[open],.snav.is-menu,.snav.is-more')
      )
        return;
      const travel = readCrossing();
      const offset = travel?.from === sky ? travel.phase * (travel.reverse ? -toHorizon : approach) : 0;
      const here = walkAt(sky) * flight + offset;
      const aim = here + pixels;
      const v =
        fresh !== undefined && after?.place === 'home'
          ? flight +
            approach *
              stopAtPier(
                (here - flight) / approach,
                (aim - flight) / approach,
                fresh,
                !document.documentElement.dataset.passage &&
                  (currentStage() === 'port' || document.documentElement.classList.contains('no-gpu')),
              )
          : aim;
      const position = Math.max(0, Math.min(1, v / flight));
      const reverse = v < 0;
      const stop = reverse ? before : after;
      const u = Math.min(1, Math.max(0, reverse ? -v / toHorizon : (v - flight) / approach));
      walkTo(sky, position);
      const still = document.documentElement.classList.contains('no-gpu');
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (still) setStage(!reverse && u > 0.35 ? 'port' : position > 0.47 ? 'earth' : 'sky');
      rootRef.current?.style.setProperty('--travel', String(Math.min(1, Math.max(0, v / (flight + approach)))));
      if (!stop || !u) {
        endCrossing(sky);
        return;
      }
      const enter = () => {
        pendingRef.current = true;
        if (stop.place !== 'home') walkTo(stop.id, Number(reverse));
        void navigate({ href: localizedPath(stopHref(stop, edition, reverse), locale) }).finally(() => {
          endCrossing(sky);
          pendingRef.current = false;
          walkTo(sky, 0);
        });
      };
      if (still || reduced) {
        if (reverse || u === 1) enter();
        else if (stop.place === 'home') scrubTo(sky, stop.id, false, u);
        else enter();
      } else scrubTo(sky, stop.id, reverse, u, enter);
    },
    [before, after, edition, navigate, locale, loading],
  );
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const turn = (dx: number) => {
      const scale = Math.max(292, Math.min(innerWidth, innerHeight));
      return panAlongPier((-dx * 2.48) / scale) || turnPlanet((dx * 3.42) / scale);
    };
    let freshDrag = true;
    let lastWheel = -Infinity;
    const unbind = bindSceneDrag(
      node,
      (hit) => {
        if (node.hasAttribute('data-aboard')) return null;
        freshDrag = true;
        return hit.closest<HTMLElement>('a,button') ?? node;
      },
      (dy) => {
        move((dy * flight) / Math.max(372, innerHeight * 0.84), freshDrag);
        freshDrag = false;
      },
      undefined,
      turn,
    );
    const wheel = (e: WheelEvent) => {
      if (node.hasAttribute('data-aboard') || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        if (turn(-e.deltaX * 0.41)) e.preventDefault();
        return;
      }
      if (!e.deltaY) return;
      e.preventDefault();
      const now = performance.now();
      move(e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? innerHeight : 1), now - lastWheel > 225);
      lastWheel = now;
    };
    const key = (e: KeyboardEvent) => {
      if (node.inert || node.hasAttribute('data-aboard')) return;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.defaultPrevented ||
        (e.target instanceof Element && e.target.closest('a,button,textarea,input,[contenteditable="true"]'))
      )
        return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') move(e.key === 'ArrowDown' ? 253 : -253, !e.repeat);
      else if (e.key === 'PageUp' || e.key === 'PageDown' || e.key === ' ')
        move(e.key === 'PageUp' || e.shiftKey ? -836 : 836, !e.repeat);
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && currentStage() === 'port')
        panAlongPier(e.key === 'ArrowRight' ? 0.5 : -0.5);
      else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && currentStage() === 'earth')
        turn(e.key === 'ArrowRight' ? 78 : -78);
      else if (e.key === 'End') move(flight + approach);
      else if (e.key === 'Home' || e.key === 'Escape') {
        endCrossing(sky);
        walkTo(sky, 0);
        setStage('sky');
        node.style.removeProperty('--travel');
      } else return;
      e.preventDefault();
    };
    node.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      unbind();
      node.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    };
  }, [move, view]);
  useEffect(() => {
    if (view === 'atlas') return;
    return () => {
      // The router can replace the entry key while mounting this very
      // landing. Do not cancel the pier selected by the incoming visit.
      const toPier =
        stripLocalePrefix(location.pathname) === '' && new URLSearchParams(location.search).get('view') === 'harbor';
      if (!toPier && !keepsHarborView()) endCrossing(sky);
    };
  }, [view]);
  // The last frames of a descent have no globe buttons. Never resume
  // one of those frames as the idle view after visiting another page.
  useLayoutEffect(() => {
    if (view === 'atlas' || loading) return;
    if (view === 'harbor' && room) return;
    const trip = readCrossing();
    const leavingRoom = trip?.from === 'hearth-ridge' && trip.to === sky;
    const position = leavingRoom ? 0.624 : (skyPosition(visit) ?? 0);
    walkTo(sky, position);
    const node = rootRef.current;
    if (node) node.style.setProperty('--travel', String((position * flight) / (flight + approach)));
    if (document.documentElement.classList.contains('no-gpu')) {
      const ticket = requestAnimationFrame(() => setStage(position > 0.45 ? 'earth' : 'sky'));
      return () => cancelAnimationFrame(ticket);
    }
  }, [view, loading, room, visit]);
  useEffect(() => {
    if (view === 'harbor' && room && !loading) {
      walkTo(sky, 1);
      if (returning?.ride?.still === false) moveBoat(returning.ride.distance);
      else scrubTo(sky, 'hearth-ridge', false, portAt);
      rootRef.current?.style.setProperty('--travel', String((flight + portAt * approach) / (flight + approach)));
      if (document.documentElement.classList.contains('no-gpu')) {
        const frame = requestAnimationFrame(() => setStage('port'));
        return () => cancelAnimationFrame(frame);
      }
    }
  }, [view, room, loading, edition, returning]);
  const slide = (station: number) => {
    const point = readCrossing();
    const extra = point?.from === sky ? point.phase * (point.reverse ? -toHorizon : approach) : 0;
    move(station - walkAt(sky) * flight - extra);
  };
  function board(event: MouseEvent<HTMLAnchorElement>) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    walkTo('tidal-inlet', 0);
    event.preventDefault();
    if (
      document.documentElement.classList.contains('no-gpu') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setRide({ still: true, distance: 0 });
      return;
    }
    setRide({ still: false, distance: 0 });
    moveBoat(0);
  }
  function disembark() {
    scrubTo(sky, 'hearth-ridge', false, portAt);
    setRide(undefined);
    requestAnimationFrame(() => {
      const mark = marksRef.current.get('bay');
      const button = mark && !mark.hidden ? mark : rootRef.current?.querySelector<HTMLElement>('[data-choice="bay"]');
      button?.focus({ preventScroll: true });
    });
  }
  if (view === 'atlas') return <SkyAtlas edition={edition} />;
  return (
    <section
      ref={rootRef}
      inert={boardingTrain}
      data-edition={edition}
      data-stage={stage}
      data-returning={finishReturn ? '' : undefined}
      data-waiting-for-port={(waitingForPort && !aboard && stage === 'port') || undefined}
      data-aboard={aboard ? '' : undefined}
      className="universe-home opening"
      aria-labelledby={aboard ? 'aboard-title' : 'universe-title'}
    >
      {finishReturn && (
        <button className="skip-return" type="button" onClick={finishReturn}>
          {t('worlds.voyage.skipReturn')}
          <SkipForward size={15} aria-hidden />
        </button>
      )}
      {ride && <HarborRide still={ride.still} initialDistance={ride.distance} edition={edition} onReturn={disembark} />}
      <nav className="landing-points" inert={aboard} aria-label={t('worlds.placesTitle')}>
        {landmarks.map((id) => {
          const inside = id === 'room';
          const main = id === 'home';
          const station = id === 'station';
          if ((main || inside) && !room) return null;
          const destination =
            inside && after
              ? stopHref(after, edition)
              : main
                ? skylineHref('harbor', edition)
                : station
                  ? trainHref('port', edition)
                  : id === 'bay'
                    ? boatHref(edition)
                    : landscapeHref(id === 'room' ? 'coast' : id, edition);
          const label = main
            ? t('worlds.voyage.city')
            : inside
              ? ownerName
                ? t('worlds.voyage.atHome', { name: ownerName })
                : t('worlds.places.home')
              : station
                ? t('worlds.voyage.station')
                : id === 'bay'
                  ? t('worlds.voyage.boat')
                  : t('worlds.earthOrbit.places.' + id + '.short');
          return (
            <LocaleLink
              key={id}
              className="arrival-point"
              hidden
              data-mark={id}
              {...glance(id)}
              to={destination}
              ref={(n) => {
                if (n) marksRef.current.set(id, n);
                else marksRef.current.delete(id);
              }}
              aria-label={label}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
                if (id === 'bay') return board(event);
                if (!inside && !main) return;
                event.preventDefault();
                slide(flight + (inside ? 1 : portAt) * approach);
              }}
            >
              <i aria-hidden />
              <span>
                {label}
                <ArrowUpRight size={13} aria-hidden />
              </span>
            </LocaleLink>
          );
        })}
      </nav>
      {!aboard && room && (stage === 'port' || stage === 'descent' || stage === 'inside') && (
        <div className="flight-steps">
          <button className="return-earth" type="button" onClick={() => slide(flight * 0.624)}>
            <ArrowUp size={14} aria-hidden />
            {t('worlds.voyage.returnEarth')}
          </button>
          {stage !== 'port' && (
            <button
              className="continue-flight"
              type="button"
              onClick={() => slide(flight + approach * (stage === 'inside' ? 1 : portAt))}
            >
              {t(stage === 'inside' ? 'worlds.voyage.enter' : 'worlds.voyage.descend')}
              <ArrowDown size={14} aria-hidden />
            </button>
          )}
        </div>
      )}
      <header
        className="universe-intro"
        data-arriving={near}
        inert={aboard || stage === 'descent' || stage === 'inside'}
      >
        <h1 id="universe-title" key={stage} lang={near ? locale : 'en'}>
          {stage === 'port'
            ? room && ownerName
              ? t('worlds.voyage.shoreHouse', { author: ownerName })
              : t('worlds.voyage.city')
            : near
              ? t('worlds.personalHome', { author: config.author || config.name })
              : 'A universe of your own.'}
        </h1>
        {stage === 'earth' && <small className="orbit-tip">{t('worlds.voyage.spin')}</small>}
        {stage === 'earth' && (
          <LocaleLink className="landing-choice" to={orbitHref(edition)}>
            <Globe2 size={14} aria-hidden />
            {t('worlds.orbit')}
          </LocaleLink>
        )}
        {stage === 'port' && (
          <>
            {room && (
              <p className="harbor-note">
                <span key={looking ?? 'home'}>
                  {looking === 'station'
                    ? t('worlds.voyage.onTheTrain')
                    : looking === 'bay'
                      ? t('worlds.voyage.inTheBoat')
                      : working && (
                          <>
                            <span>{t('worlds.voyage.roomNext')}</span> {working}
                          </>
                        )}
                </span>
              </p>
            )}
            <LocaleLink
              className="landing-choice"
              {...glance('station')}
              data-choice="station"
              to={trainHref('port', edition)}
            >
              {t('worlds.voyage.station')} <ArrowUpRight size={14} aria-hidden />
            </LocaleLink>
            <LocaleLink
              className="landing-choice"
              {...glance('bay')}
              data-choice="bay"
              to={boatHref(edition)}
              onClick={board}
            >
              {t('worlds.voyage.boat')} <ArrowUpRight size={14} aria-hidden />
            </LocaleLink>
          </>
        )}
        {after && (
          <LocaleLink
            className="voyage-start"
            to={
              after.place === 'home' && stage === 'sky'
                ? orbitHref(edition)
                : after.place === 'home' && stage === 'earth'
                  ? skylineHref('harbor', edition)
                  : stopHref(after, edition)
            }
            onClick={(event) => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0 || loading)
                return;
              event.preventDefault();
              slide(
                stage === 'sky' && after.place === 'home'
                  ? flight * 0.624
                  : stage === 'earth'
                    ? flight + approach * portAt
                    : flight + approach,
              );
            }}
          >
            <span>
              {t(
                stage === 'earth'
                  ? 'worlds.voyage.descend'
                  : stage === 'port'
                    ? 'worlds.voyage.enter'
                    : near
                      ? 'worlds.voyage.start'
                      : 'worlds.voyage.hint',
              )}
            </span>
            <ArrowDown size={14} aria-hidden />
          </LocaleLink>
        )}
      </header>
      {!aboard && !isOwner && !loading && readPrivate && (
        <a className="universe-edition" target="_blank" rel="noreferrer" href="/admin/pages?tab=worlds#private-links">
          <LockKeyhole size={14} aria-hidden />
          {t('worlds.studio.signIn')} · {t('worlds.studio.private')}
        </a>
      )}
      {!aboard && isOwner && (
        <LocaleLink
          className="universe-edition"
          to={
            stage === 'port'
              ? skylineHref('harbor', personal ? 'public' : 'private')
              : universeHref(personal ? 'public' : 'private')
          }
        >
          {personal ? <Globe2 size={14} aria-hidden /> : <LockKeyhole size={14} aria-hidden />}
          {t(personal ? 'worlds.studio.editionPublic' : 'worlds.studio.editionPrivate')}
        </LocaleLink>
      )}
    </section>
  );
}
