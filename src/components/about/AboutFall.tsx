// Everme 关于页 —— 归家灯火 · 山海纪事与亮灯木屋（纯宋体与 1px 细线，承接持久背景 cabin-homestead 地貌）
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAboutContent, studyJourneyQuery, type About } from '@/data/pageContent';
import { useSiteConfig } from '@/data/siteConfig';
import { englishSectionTitle } from '@/data/siteSections';
import { SCENE_METAS } from '@/lib/evermeWorld';
import { pickText } from '@/lib/i18nText';
import { defaultLocale } from '@/lib/locales';
import { PRODUCT_BRAND } from '@/lib/productBrand';
import { descriptionIn, sectionTitleIn } from '@/lib/siteIdentity';
import { LocaleLink } from '@/i18n/locale-link';
import { stripLocalePrefix } from '@/i18n/start-i18n';
import EvermeCompanion from '@/components/common/EvermeCompanion';
import OwnerFillHint from '@/components/common/OwnerFillHint';
import { ChronicleFolio } from './ChronicleFolio';
import { RoomDial } from './RoomDial';
import { BackToWorld } from '@/components/worlds/SceneNavigation';
import { useWorldScene } from '@/contexts/worldScene';
import { useHomeJourney, useMemoryReturn, useHomeDeparture, useJournalPages, alignOutlook } from './useHomeJourney';
import { JournalPages } from './JournalPages';
import { MemorySky } from './MemorySky';
import type { SkyBridge } from '@/lib/memorySky';
import { ArrowDown, Compass, Orbit, BookOpen, Sun, MoonStar, Armchair } from 'lucide-react';
import { useRouterState } from '@tanstack/react-router';
import { useAuth } from '@/contexts/auth';
import { documentPhotosQuery } from '@/data/documentPhotos';
import { DeskAlbum } from './DeskAlbum';
import { trackDeskObject } from '@/store/arrivalLens';
import { orbitHref, universeHref, arrivalScene, landscapeHref } from '@/lib/worlds';
import { useQuery } from '@tanstack/react-query';
import { useScenePreview, type Invitation } from '@/components/worlds/useScenePreview';
import { focusKey, type ReadingRoom } from '@/lib/scenicReading';
import { guideTo } from '@/store/landscapeCollection';
import { usePageTransition } from '@/hooks/usePageTransition';
import { after, type Pt } from '@/store/pageTransition';
import './AboutFall.css';

function normalizeGithubUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://github.com/${trimmed.replace(/^@/, '')}`;
}

function centerOf(el: HTMLElement | null): Pt | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function LightStudy({ value }: { value: { current: number } }) {
  const { t } = useTranslation();
  const [hour, setHour] = useState(0);
  const label = t('worlds.voyage.roomLight');
  const time =
    hour < 30
      ? t('worlds.voyage.afternoon')
      : hour < 62
        ? t('worlds.voyage.sunset')
        : hour < 87
          ? t('worlds.voyage.dusk')
          : t('worlds.voyage.roomNight');
  return (
    <label className="desk-horizon">
      <span>{label}</span>
      <Sun size={14} aria-hidden />
      <input
        type="range"
        min="0"
        max="100"
        value={hour}
        aria-label={label}
        aria-valuetext={time}
        onChange={(event) => {
          const n = event.currentTarget.valueAsNumber;
          value.current = n / 100;
          setHour(n);
        }}
      />
      <MoonStar size={14} aria-hidden />
    </label>
  );
}

const objects = {
  painting: { place: 'alpine', look: 'look-ink-flight' },
  shelf: { place: 'valley', look: 'look-forest' },
  player: { place: 'saturn', look: 'look-side-b' },
  sketchbook: { place: 'coast', look: 'look-crosswind' },
} satisfies Record<string, ReadingRoom>;

export default function AboutFall() {
  const { isOwner } = useAuth();
  const edition =
    useRouterState({ select: (s) => new URLSearchParams(s.location.searchStr).get('edition') === 'private' }) && isOwner
      ? 'private'
      : 'public';
  return <AboutView edition={edition} about={useAboutContent()} />;
}

export function AboutView({
  about,
  preview = false,
  edition = 'public',
}: {
  about: About;
  preview?: boolean;
  edition?: 'public' | 'private';
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? defaultLocale();
  const config = useSiteConfig();
  const [greeted, setGreeted] = useState(false);
  const { world, homeJourney } = useWorldScene();
  const inRoom = !preview && (!world || arrivalScene(world) === 'home');
  const journey = useQuery({ ...studyJourneyQuery, enabled: inRoom });
  const story = inRoom && !journey.isError ? journey.data : undefined;
  const personal = !!story?.enabled;
  const [showDates, setShowDates] = useState(false);
  const [seated, setSeated] = useState(false);
  const dedication = pickText(story?.dedication ?? {}, lang).trim();

  const pageRef = useRef<HTMLDivElement>(null);
  const albumRef = useRef<HTMLAnchorElement>(null);
  const paintingRef = useRef<HTMLAnchorElement>(null);
  const shelfRef = useRef<HTMLAnchorElement>(null);
  const playerRef = useRef<HTMLAnchorElement>(null);
  // The physical room stays intact. Only objects that have an
  // accessible destination get an active label, a dial stop and a link.
  const record = useScenePreview(objects.player, edition, personal)?.[0];
  const leaf = useScenePreview(objects.shelf, edition, personal)?.[0];
  const letter = useScenePreview(objects.painting, edition, personal)?.[0];
  const ticket = useScenePreview(objects.sketchbook, edition, personal)?.[0];
  function follow(id: keyof typeof objects, entry: Invitation | undefined) {
    return (event: React.MouseEvent<HTMLAnchorElement>) => {
      if (
        !entry ||
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        event.shiftKey
      )
        return;
      guideTo(focusKey(objects[id], edition), entry.key);
    };
  }
  const music = landscapeHref('saturn', edition, 'look-side-b') + '&via=player';
  const sketchbook = landscapeHref('coast', edition, 'look-crosswind');
  const painting = landscapeHref('alpine', edition, 'look-ink-flight');
  const books = landscapeHref('valley', edition, 'look-forest') + '&via=shelf';
  useEffect(() => {
    if (record && playerRef.current) return trackDeskObject('player', playerRef.current);
  }, [record]);
  useEffect(() => {
    if (leaf && shelfRef.current) return trackDeskObject('shelf', shelfRef.current);
  }, [leaf]);
  useEffect(() => {
    if (letter && paintingRef.current) return trackDeskObject('painting', paintingRef.current);
  }, [letter]);
  useEffect(() => {
    if (ticket && albumRef.current) return trackDeskObject('sketchbook', albumRef.current);
  }, [ticket]);
  const dotRef = useRef<HTMLSpanElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);

  const aboutTitle = sectionTitleIn(config, 'about', lang) ?? t('aboutFall.kick');
  const intro =
    descriptionIn(config, 'about', lang) ??
    (config.description.trim() ? config.description : t('aboutFall.description'));
  const chronicle = sectionTitleIn(config, 'chronicle', lang) ?? t('siteNav.chronicle');
  const englishChronicle = englishSectionTitle('chronicle', config.page_titles);
  const chronicleIntro = descriptionIn(config, 'chronicle', lang);

  const headingText = config.author.trim()
    ? t('aboutFall.title', { author: config.author.trim() })
    : config.name.trim()
      ? config.name.trim()
      : PRODUCT_BRAND.name;

  const githubUrl = normalizeGithubUrl(config.github);
  const emailHref = config.email.trim() ? `mailto:${config.email.trim()}` : null;

  const quote = personal && about.quote?.text.trim() === PRODUCT_BRAND.tagline ? '' : about.quote?.text;
  const chapters = about.chapters.map((c, i) => ({
    key: `${i}-${c.year}`,
    now: c.year === 'NOW',
    year:
      c.year === 'NOW'
        ? t('aboutFall.now')
        : c.year === 'NEXT'
          ? t('worlds.voyage.futurePage')
          : c.year.replace(/^(\d{4})-(\d{4})$/, '$1 – $2'),
    title: pickText(c.title, lang),
    subtitle: pickText(c.subtitle, lang),
    line: pickText(c.line, lang),
  }));
  const now = chapters.find((c) => c.now);
  const timeline = chapters.filter((c) => !c.now);
  const memoryEntries = useMemo(
    () =>
      about.chapters
        .filter((c) => c.year !== 'NOW')
        .map((c) => ({
          year: c.year === 'NEXT' ? t('worlds.voyage.futurePage') : c.year,
          title: pickText(c.title, lang),
          subtitle: pickText(c.subtitle, lang),
          body: pickText(c.line, lang),
        })),
    [about, lang, t],
  );
  const currentTitle = now?.title.trim() ? now.title : headingText;
  const currentBody = now?.line.trim() ? now.line : intro;
  const withAlbum = personal && !!now && !config.disabled_pages.includes('photos');
  // Back during a slow article load can keep this room mounted. Recheck the
  // public index on re-entry even when no new album component is mounted.
  const atHome = useRouterState({ select: (s) => stripLocalePrefix(s.location.pathname) === 'about' });
  const photos = useQuery({ ...documentPhotosQuery(1), enabled: withAlbum && atHome });
  const gallery = withAlbum && !photos.isError ? photos.data : undefined;
  const [print, setPrint] = useState<HTMLImageElement>();
  const bearingRef = useRef(0);
  const deskLightRef = useRef(0);
  const desk = useMemo(
    () => ({
      locale: lang,
      bearing: bearingRef,
      deskLight: deskLightRef,
      seated,
      stand: () => setSeated(false),
      aboutLabel: aboutTitle,
      chronicleLabel: chronicle,
      currentTitle,
      currentBody,
      gallery: gallery?.items.length
        ? {
            label: t('worlds.voyage.visuals'),
            total: gallery.total,
            titles: [...new Set(gallery.items.map((item) => item.document_title))].slice(0, 3),
            // Withdrawal also clears the presentation. Only an already
            // opened, same-origin image from the live public index qualifies.
            print: print && gallery.items.some((item) => item.url === print.getAttribute('src')) ? print : undefined,
          }
        : undefined,
    }),
    [lang, aboutTitle, chronicle, currentTitle, currentBody, gallery, print, t, seated],
  );
  const journal = useJournalPages(memoryEntries.length, personal, atHome && edition === 'public');
  const memory = useMemoryReturn(pageRef, (i) => journal.turn(i, false));
  const [sky] = useState<SkyBridge>(() => ({ marks: [], total: 0, hot: -1 }));
  useHomeJourney(pageRef, homeJourney, config.author, memoryEntries, desk, inRoom, personal, sky, journal.page);
  const nextSky = landscapeHref('comet', edition);
  useHomeDeparture(pageRef, inRoom, nextSky, universeHref(edition));
  const empty = !chapters.length && !about.skills.length && !about.quote?.text;

  usePageTransition(
    preview
      ? {}
      : {
          anchor: () => centerOf(dotRef.current),
          leave: () => {
            const point = centerOf(dotRef.current);
            if (!point) return null;
            pageRef.current?.classList.add('is-leaving');
            return { point, velocity: { x: -0.18, y: -0.26 }, done: after(240) };
          },
        },
  );

  // 随滚动点亮 1px 山径时间轴（无重绘，仅更新 CSS 变量 --trail-p）
  useEffect(() => {
    if (preview || inRoom || !timeline.length) return;
    let raf = 0;
    const syncTrail = () => {
      raf = 0;
      const el = trailRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const raw = (vh * 0.68 - rect.top) / Math.max(rect.height, 1);
      const p = Math.max(0.08, Math.min(1, raw));
      el.style.setProperty('--trail-p', p.toFixed(3));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(syncTrail);
    };
    syncTrail();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [preview, inRoom, timeline.length]);

  const sceneMeta = SCENE_METAS['hearth-ridge'];

  const tucked = personal && !!now;
  const focusSection = about.skills.length > 0 && (
    <section
      className="ev-about-craft"
      id="home-focus"
      data-home-waypoint={tucked ? undefined : personal ? 0.22 : 0.83}
      data-home-station="focus"
    >
      <header className="ev-about-sec-head">
        <span className="ev-about-sec-kicker">02 · CRAFT & FOCUS</span>
        <div className="ev-about-sec-titles">
          <h2>{t('aboutFall.surfaceTitle')}</h2>
        </div>
      </header>
      <ul className="ev-about-skills">
        {about.skills.map((g, gi) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key
          <li id={'focus-' + gi} key={gi}>
            <span className="ev-about-skill-cat">{pickText(g.label, lang)}</span>
            <p className="ev-about-skill-items">
              {g.items.map((item, idx) => (
                <Fragment key={item}>
                  <span>{item}</span>
                  {idx < g.items.length - 1 && <i aria-hidden="true">·</i>}
                </Fragment>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <div
      className="ev-about"
      ref={pageRef}
      data-home-journey={inRoom || undefined}
      data-coastal-home={personal || undefined}
    >
      {personal && (
        <div className="ev-home-stills" aria-hidden>
          {memoryEntries.length > 0 && (
            <div className="ev-home-page">
              <div className="ev-home-inscription">
                <span />
                <strong />
              </div>
            </div>
          )}
          <div className="ev-home-window" />
          <div className="ev-home-evening" />
          <div className="ev-home-sky" />
        </div>
      )}
      {ticket && (
        <LocaleLink
          className="desk-sketch"
          ref={albumRef}
          to={sketchbook}
          onClick={follow('sketchbook', ticket)}
          hidden
        >
          <span>
            {t('worlds.voyage.comic')}
            {ticket.title && <small>{ticket.title}</small>}
          </span>
        </LocaleLink>
      )}
      <header className="ev-about-hero" data-home-waypoint={0} data-home-station="arrival">
        {inRoom && <BackToWorld />}
        {inRoom && (
          <RoomDial bearing={bearingRef} personal={personal} listening={!!record} shelf={!!leaf} painting={!!letter} />
        )}
        {personal && (
          <>
            <span id="home-shelf" aria-hidden />
            <span id="home-painting" aria-hidden />
            {letter && (
              <LocaleLink
                className="desk-sketch shelf-open mural-open"
                ref={paintingRef}
                to={painting}
                hidden
                onClick={follow('painting', letter)}
              >
                <span>
                  {t('worlds.voyage.openPainting')}
                  {letter.title && <small>{letter.title}</small>}
                </span>
              </LocaleLink>
            )}
            {record && (
              <LocaleLink
                className="desk-sketch shelf-open player-open"
                ref={playerRef}
                to={music}
                hidden
                onClick={follow('player', record)}
              >
                <span>
                  {t('worlds.voyage.player')}
                  {record.title && <small>{record.title}</small>}
                </span>
              </LocaleLink>
            )}
            {leaf && (
              <LocaleLink
                className="desk-sketch shelf-open"
                ref={shelfRef}
                to={books}
                hidden
                onClick={follow('shelf', leaf)}
              >
                <span>
                  {t('worlds.voyage.shelf')}
                  {leaf.title && <small>{leaf.title}</small>}
                </span>
              </LocaleLink>
            )}
          </>
        )}
        <div className="ev-about-hero-main">
          {!inRoom && !preview && <BackToWorld />}
          <p className="ev-about-kicker">
            <span className="ev-about-dot" ref={dotRef} aria-hidden="true" />
            <span>{aboutTitle}</span>
          </p>
          <h1 className="ev-about-title">
            {headingText}
            <span className="ev-about-subtitle" lang="en">
              {PRODUCT_BRAND.tagline}
            </span>
          </h1>
          {intro && <p className="ev-about-lead">{intro}</p>}
          {(githubUrl ?? emailHref) && (
            <nav className="ev-about-links" aria-label={aboutTitle}>
              {githubUrl && (
                <a href={githubUrl} target="_blank" rel="noopener noreferrer">
                  GitHub ↗
                </a>
              )}
              {emailHref && <a href={emailHref}>{personal ? t('footer.links.email') + ' ↗' : config.email.trim()}</a>}
            </nav>
          )}
          {inRoom && (
            <div className="home-journey-links">
              {!empty && (
                <a
                  className="memory-scroll-link"
                  href={
                    now
                      ? '#home-present'
                      : personal
                        ? about.skills.length
                          ? '#home-focus'
                          : timeline.length
                            ? '#chronicle'
                            : '#home-passage'
                        : timeline.length
                          ? '#journey'
                          : about.skills.length
                            ? '#home-focus'
                            : '#home-outlook'
                  }
                >
                  <ArrowDown size={16} aria-hidden />{' '}
                  {personal && now?.title ? (
                    <span className="room-current">
                      <span>{t('worlds.voyage.roomNext')}</span>
                      <strong>{now.title}</strong>
                    </span>
                  ) : personal && now ? (
                    t('worlds.voyage.work')
                  ) : (
                    t('worlds.readMemories')
                  )}
                </a>
              )}
              {personal && !!now && !!timeline.length && (
                <a className="memory-scroll-link" href={'#memory-' + journal.index}>
                  <BookOpen size={16} aria-hidden /> {t('worlds.voyage.experience')}
                </a>
              )}
              {leaf && (
                <LocaleLink
                  className="memory-scroll-link room-fallback"
                  to={books}
                  title={leaf.title}
                  onClick={follow('shelf', leaf)}
                >
                  {t('worlds.voyage.shelf')}
                </LocaleLink>
              )}
              {letter && (
                <LocaleLink
                  className="memory-scroll-link room-fallback painting-entry"
                  to={painting}
                  title={letter.title}
                  onClick={follow('painting', letter)}
                >
                  {t('worlds.voyage.painting')}
                </LocaleLink>
              )}
              {record && (
                <LocaleLink
                  className="memory-scroll-link room-fallback music-entry"
                  to={music}
                  title={record.title}
                  onClick={follow('player', record)}
                >
                  {t('worlds.voyage.player')}
                </LocaleLink>
              )}
              <LocaleLink
                className="memory-scroll-link"
                to={world?.id === 'earth' || edition === 'private' ? orbitHref(edition) : '/worlds/earth?place=prairie'}
              >
                <Compass size={16} aria-hidden /> {t('worlds.placesTitle')}
              </LocaleLink>
            </div>
          )}
        </div>

        {!inRoom && (
          <button
            type="button"
            className="ev-about-companion"
            onClick={() => setGreeted((v) => !v)}
            aria-label={PRODUCT_BRAND.description}
          >
            <EvermeCompanion
              pose={greeted ? 'hello' : 'embrace'}
              state="welcome"
              material="mist"
              size={68}
              decorative
            />
          </button>
        )}
      </header>

      {now && (
        <section
          className="ev-about-now"
          id="home-present"
          data-home-waypoint={personal ? 0.15 : 0.28}
          data-home-station="present"
          aria-label={now.year}
        >
          <div className="ev-about-now-head">
            <span className="ev-about-now-tag">
              <i aria-hidden="true" />
              <span>{t('worlds.voyage.work')}</span>
            </span>
            {now.subtitle && <span className="ev-about-now-sub">{now.subtitle}</span>}
          </div>
          {now.title && <h2>{now.title}</h2>}
          {now.line && <p className="ev-about-now-body">{now.line}</p>}
          {tucked && <LightStudy value={deskLightRef} />}
          {inRoom && (
            <nav className="desk-open" aria-label={t('worlds.voyage.work')}>
              {gallery && (
                <DeskAlbum items={gallery.items} onView={setPrint} refreshing={!atHome || photos.isFetching} />
              )}
              <LocaleLink to="/blog">{t('siteNav.notes')} ↗</LocaleLink>
              {!config.disabled_pages.includes('works') && (
                <LocaleLink to="/products">{t('siteNav.works')} ↗</LocaleLink>
              )}
              {ticket && (
                <LocaleLink to={sketchbook} title={ticket.title} onClick={follow('sketchbook', ticket)}>
                  {t('worlds.voyage.sheets')} ↗
                </LocaleLink>
              )}
            </nav>
          )}
          {tucked && focusSection && (
            <details className="desk-interests">
              <summary>{t('worlds.voyage.skill')}</summary>
              {focusSection}
            </details>
          )}
        </section>
      )}

      {personal && !tucked && focusSection}

      {timeline.length > 0 && (
        <section id="journey" className="ev-about-journey">
          <div
            id={personal ? undefined : 'chronicle'}
            className="ev-about-sec-head"
            data-home-waypoint={personal ? 0.43 : undefined}
            data-home-station="book"
          >
            <span id="home-handset" aria-hidden />
            <span className="ev-about-sec-kicker">01 · {englishChronicle}</span>
            <div className="ev-about-sec-titles">
              <h2>{chronicle}</h2>
              {chronicle.toLowerCase() !== englishChronicle.toLowerCase() && (
                <small lang="en">{englishChronicle}</small>
              )}
            </div>
            {chronicleIntro && <p>{chronicleIntro}</p>}
          </div>

          <div className="ev-about-trail" ref={trailRef} data-journal={personal || undefined}>
            <span className="ev-about-trail-line" aria-hidden="true">
              <i />
            </span>
            {timeline.map((c, i) =>
              personal && i !== journal.index ? null : (
                <article
                  key={c.key}
                  className="ev-about-step"
                  data-home-waypoint={personal ? 0.59 : 0.54 + (0.16 * i) / Math.max(1, timeline.length - 1)}
                  data-home-station="memories"
                  data-memory-entry={i}
                  data-leaf={
                    journal.page && journal.page.from !== i ? (journal.page.from < i ? 'next' : 'previous') : undefined
                  }
                  id={'memory-' + i}
                  tabIndex={personal ? -1 : undefined}
                  aria-label={c.year}
                  aria-live={personal ? 'polite' : undefined}
                >
                  <span className="ev-about-step-marker" aria-hidden="true" />
                  <div className="ev-about-step-year" id={personal ? 'chronicle' : undefined}>
                    {c.year}
                    {inRoom && memory.returnIndex !== i && (personal || journal.index === i) && <BackToWorld journal />}
                    {personal && memory.returnIndex === i && (
                      <button type="button" className="memory-rejoin" onClick={memory.sky}>
                        <Orbit size={14} aria-hidden />
                        {t('worlds.returnToStars')}
                      </button>
                    )}
                  </div>
                  <div className="ev-about-step-body">
                    {c.title && <h3>{c.title}</h3>}
                    {c.subtitle && <p className="ev-about-step-sub">{c.subtitle}</p>}
                    {c.line && <p className="ev-about-step-text">{c.line}</p>}
                  </div>
                </article>
              ),
            )}
            {personal && (
              <div className="journal-tools">
                <JournalPages entries={memoryEntries} index={journal.index} turn={journal.select} label={chronicle} />
                <ChronicleFolio entries={memoryEntries} current={journal.index} turn={journal.select} />
              </div>
            )}
          </div>
        </section>
      )}

      {!personal && focusSection}
      {personal && (
        <section className="garden-path" aria-label={t('worlds.voyage.garden')}>
          <div className="garden-door" data-home-waypoint={0.737} data-home-station="threshold" />
          <div className="garden-swing" data-home-waypoint={0.811} data-home-station="passage">
            <span id="home-passage" aria-hidden />
          </div>
          <div className="garden-sunset" data-home-waypoint={0.895} data-home-station="sunset">
            <span id="home-sunset" aria-hidden />
          </div>
          <div className="garden-evening" data-home-waypoint={0.934} data-home-station="dusk" />
          <div className="garden-dial">
            {seated && dedication && (
              <p className="garden-note" aria-live="polite">
                {dedication}
              </p>
            )}
            <button
              type="button"
              className="garden-seat"
              data-note={!!dedication || undefined}
              aria-pressed={seated}
              onClick={() => {
                if (!seated && pageRef.current?.dataset.homeChapter === 'threshold') {
                  document.querySelector('#home-passage')?.scrollIntoView({
                    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                    block: 'center',
                  });
                }
                setSeated(!seated);
              }}
            >
              <Armchair size={15} aria-hidden />
              {t(seated ? 'worlds.voyage.stand' : 'worlds.voyage.pauseHere')}
            </button>
            <Sun size={15} aria-hidden />
            <input
              type="range"
              min="0"
              max="100"
              defaultValue="0"
              aria-label={t('worlds.voyage.sunPath')}
              data-afternoon={t('worlds.voyage.afternoon')}
              data-sunset={t('worlds.voyage.sunset')}
              data-dusk={t('worlds.voyage.dusk')}
            />
            <MoonStar size={14} aria-hidden />
          </div>
        </section>
      )}

      <footer
        className="ev-about-coda"
        id="home-outlook"
        tabIndex={-1}
        data-home-waypoint={1}
        data-home-station="outlook"
      >
        {personal && showDates && (
          <MemorySky
            bridge={sky}
            entries={memoryEntries}
            label={chronicle}
            onRead={memory.book}
            returnIndex={memory.returnIndex}
          />
        )}
        {quote && (!personal || showDates) ? (
          <>
            <blockquote>
              {quote.split('\n').map((line, i, all) => (
                // eslint-disable-next-line @eslint-react/no-array-index-key
                <Fragment key={i}>
                  {line}
                  {i < all.length - 1 && <br />}
                </Fragment>
              ))}
            </blockquote>
            {about.quote?.cite && <cite>— {about.quote.cite}</cite>}
          </>
        ) : (
          !inRoom && (
            <>
              <blockquote>{sceneMeta.poetic}</blockquote>
              <cite>
                — {PRODUCT_BRAND.name} · {PRODUCT_BRAND.description}
              </cite>
            </>
          )
        )}

        {inRoom && (
          <LocaleLink to={nextSky} className="home-follow-star">
            <ArrowDown size={16} aria-hidden />
            {t('worlds.voyage.follow')}
          </LocaleLink>
        )}
        {personal && !showDates && (
          <LocaleLink className="sky-influences" to={landscapeHref('saturn', edition, 'look-stars') + '&via=garden'}>
            <Orbit size={15} aria-hidden />
            {t('worlds.era.influence')}
          </LocaleLink>
        )}
        {personal && !!memoryEntries.length && (
          <button
            type="button"
            className="show-sky-dates"
            aria-expanded={showDates}
            onClick={() => {
              setShowDates(!showDates);
              const root = pageRef.current;
              if (root) requestAnimationFrame(() => alignOutlook(root));
            }}
          >
            <Orbit size={15} aria-hidden />
            {t(showDates ? 'worlds.voyage.hideDates' : 'worlds.voyage.showDates')}
          </button>
        )}
        {!personal && (
          <nav className="ev-about-next" aria-label={t('nav.menu')}>
            <LocaleLink to={universeHref(edition)}>← {inRoom ? t('worlds.universe') : t('siteNav.home')}</LocaleLink>
            <LocaleLink to="/blog">{t('siteNav.notes')} →</LocaleLink>
            {!inRoom && (
              <>
                {!config.disabled_pages.includes('moments') && (
                  <LocaleLink to="/thinking">{t('siteNav.moments')} →</LocaleLink>
                )}
                {!config.disabled_pages.includes('works') && (
                  <LocaleLink to="/products">{t('siteNav.works')} →</LocaleLink>
                )}
                {!config.disabled_pages.includes('setup') && (
                  <LocaleLink to="/library">{t('siteNav.setup')} →</LocaleLink>
                )}
              </>
            )}
          </nav>
        )}
      </footer>
      {inRoom && <div className="home-departure" aria-hidden />}

      {empty && !preview && <OwnerFillHint page="about" />}
    </div>
  );
}
