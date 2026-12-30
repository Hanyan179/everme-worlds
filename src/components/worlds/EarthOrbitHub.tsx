import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BookOpen, Crosshair, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSiteConfig } from '@/data/siteConfig';
import { useReadingAtlas } from '@/data/readingPlan';
import { worldsQuery } from '@/data/worlds';
import { documentPages } from '@/data/blogList';
import { thoughtCount, thoughtsListQueryOptions } from '@/data/thinkingData';
import { productsQuery } from '@/data/profilePages';
import { useAuth } from '@/contexts/auth';
import { useLocale } from '@/hooks/useLocale';
import { LocaleLink } from '@/i18n/locale-link';
import { currentTheme, onTheme } from '@/lib/theme';
import { postPath } from '@/lib/postPath';
import { guideTo } from '@/store/landscapeCollection';
import { referenceId } from '@/lib/landscapeCollection';
import {
  ORBIT_PLACES,
  isLandscapePlace,
  isBoundWorld,
  earthLandingHref,
  landscapeHref,
  orbitHref,
  universeHref,
  type CollectionEdition,
  type EarthPlace,
} from '@/lib/worlds';
import {
  EARTH_CORRIDOR_SPECS,
  EARTH_PLACE_SPECS,
  opticalGlassAccentForTheme,
  resolvePlaceLatLon,
  type EarthPlaceSpec,
} from '@/lib/evermeEnvironments/earthPlaces';
import { opticalGlassManager } from '@/lib/evermeEnvironments/opticalGlassManager';
import {
  addEarthOrbitZoom,
  requestEarthOrbitFlyTo,
  requestEarthOrbitReset,
  setEarthHomeCoords,
  setEarthOrbitFocus,
  setEarthOrbitHover,
} from '@/store/evermeStage';
import { OpticalGlassSurface, type OpticalGlassSurfaceHandle } from './OpticalGlassSurface';
import { useEarthBeacons } from './useEarthBeacons';
import { RollingOdometer } from './RollingOdometer';
import './EarthOrbitHub.css';

function formatCoord(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(1)}°${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(1)}°${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr} · ${lonStr}`;
}

function connectedPlaces(id: EarthPlace) {
  return EARTH_CORRIDOR_SPECS.filter((c) => c.from === id || c.to === id).map((c) => (c.from === id ? c.to : c.from));
}

function placeCaptionKey(spec: EarthPlaceSpec): string {
  return spec.id === 'home' ? 'home' : spec.season;
}

/** Crisp 13x13 thin-stroke geometric destination icon matching Atlas visual language. */
function PlaceGlyph({ id }: { id: EarthPlace }) {
  switch (id) {
    case 'home':
      return (
        <svg
          width="13"
          height="13"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          aria-hidden="true"
        >
          <path d="M2.2 6.6L7 2.4l4.8 4.2v4.9a.7.7 0 0 1-.7.7H2.9a.7.7 0 0 1-.7-.7V6.6z" strokeLinejoin="round" />
        </svg>
      );
    case 'prairie':
      return (
        <svg
          width="13"
          height="13"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          aria-hidden="true"
        >
          <path d="M1.8 10.2C4.2 7.2 6.8 6.4 12.2 8.4" strokeLinecap="round" />
          <path d="M5.2 9.4C5.5 6.4 6.7 4.2 8.2 2.8" strokeLinecap="round" />
          <path d="M8.5 10.6C8.8 8.0 9.8 6.2 11.4 4.8" strokeLinecap="round" />
        </svg>
      );
    case 'valley':
      return (
        <svg
          width="13"
          height="13"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          aria-hidden="true"
        >
          <path d="M2 10.5L5.2 4.2L8.2 8.6L12 3.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7.2 7.2v4.5M9.2 7.4v4.3" strokeLinecap="round" />
        </svg>
      );
    case 'alpine':
      return (
        <svg
          width="13"
          height="13"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          aria-hidden="true"
        >
          <path d="M1.6 11.2L5.6 3.2L8.4 7.8L10.4 4.8L12.6 11.2Z" strokeLinejoin="round" />
        </svg>
      );
    case 'coast':
      return (
        <svg
          width="13"
          height="13"
          viewBox="0 0 14 14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          aria-hidden="true"
        >
          <path d="M1.8 8.6Q4.4 6.6 7 8.6T12.2 8.6" strokeLinecap="round" />
          <path d="M2.6 11Q5 9.2 7.4 11T11.8 11" strokeLinecap="round" />
        </svg>
      );
  }
}

const ROW_HEIGHT = 40;
const TRUNK_X = 7;
const BRANCH_END_X = 19;

export function EarthOrbitHub({ edition = 'public' }: { edition?: CollectionEdition }) {
  const { isOwner } = useAuth();
  const { t } = useTranslation();
  const locale = useLocale();
  const siteConfig = useSiteConfig();

  const { data: worlds } = useQuery(worldsQuery);
  const personal = edition === 'private' && isOwner;
  const overview = useReadingAtlas(personal);
  const atlas = personal && !overview.isError ? overview.data : undefined;
  const firstStop = atlas?.places.find((p) => isLandscapePlace(p.scene) && p.first);
  const counts = useMemo(() => new Map(atlas?.places.map((place) => [place.scene, place.count])), [atlas]);
  const showMoments = !siteConfig.disabled_pages.includes('moments');
  const showWorks = !siteConfig.disabled_pages.includes('works');
  const postsQuery = useInfiniteQuery({ ...documentPages(locale), enabled: !personal });
  const thoughtsQuery = useInfiniteQuery({ ...thoughtsListQueryOptions, enabled: !personal && showMoments });
  const productsRes = useQuery({ ...productsQuery, enabled: !personal && showWorks });

  const [hoveredId, setHoveredId] = useState<EarthPlace | null>(null);
  const [selectedId, setSelectedId] = useState<EarthPlace | null>(null);
  const [hoveredRowIdx, setHoveredRowIdx] = useState<number | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [viewport, setViewport] = useState({ w: 1360, h: 810 });

  const inspectorGlassRef = useRef<OpticalGlassSurfaceHandle | null>(null);
  const returnTargetRef = useRef<HTMLButtonElement | null>(null);
  const focusInspectorRef = useRef(false);
  const flashTimerRef = useRef<number | null>(null);

  const earthWorld = useMemo(() => worlds?.find((item) => item.id === 'earth' && isBoundWorld(item)) ?? null, [worlds]);

  // Sync WebGL2 Optical Glass accent colors directly with backend / live theme switches
  useEffect(() => {
    const syncTheme = (theme: ReturnType<typeof currentTheme>) => {
      const acc = opticalGlassAccentForTheme(theme);
      opticalGlassManager.setAccentColors(acc.primary, acc.sheen, acc.hot);
    };
    syncTheme(currentTheme());
    return onTheme(syncTheme);
  }, []);

  const launchCoords = useMemo(() => {
    const lp = siteConfig.launch_pad;
    if (
      typeof lp.lat === 'number' &&
      typeof lp.lon === 'number' &&
      Number.isFinite(lp.lat) &&
      Number.isFinite(lp.lon)
    ) {
      return { lat: lp.lat, lon: lp.lon };
    }
    return null;
  }, [siteConfig.launch_pad]);

  useEffect(() => {
    setEarthHomeCoords(launchCoords);
  }, [launchCoords]);

  useEffect(() => {
    const updateSize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    const frame = window.requestAnimationFrame(updateSize);
    window.addEventListener('resize', updateSize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  const closeInspector = useCallback(() => {
    setSelectedId(null);
    setHoveredId(null);
    const origin = returnTargetRef.current;
    returnTargetRef.current = null;
    if (!origin) return;
    requestAnimationFrame(() => {
      if (origin.isConnected && !origin.closest('[inert]') && origin.getClientRects().length) {
        origin.focus({ preventScroll: true });
      } else {
        const fallback = document.querySelector<HTMLButtonElement>('.earth-orbit-stage .drawer-header-btn');
        fallback?.focus({ preventScroll: true });
      }
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) closeInspector();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeInspector]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setEarthOrbitHover(hoveredId);
    return () => setEarthOrbitHover(null);
  }, [hoveredId]);

  useEffect(() => {
    setEarthOrbitFocus(selectedId);
    return () => setEarthOrbitFocus(null);
  }, [selectedId]);

  const triggerRowFlash = (key: string) => {
    setFlashKey(null);
    requestAnimationFrame(() => setFlashKey(key));
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => {
      setFlashKey(null);
      flashTimerRef.current = null;
    }, 580);
  };

  const selectDestination = (event: MouseEvent<HTMLButtonElement>, id: EarthPlace, keyForFlash?: string) => {
    if (!event.currentTarget.closest('.inspector-card-shell')) returnTargetRef.current = event.currentTarget;
    focusInspectorRef.current = event.detail === 0;
    if (keyForFlash) triggerRowFlash(keyForFlash);
    if (id === selectedId && focusInspectorRef.current) {
      inspectorGlassRef.current?.getRootElement()?.querySelector<HTMLElement>('.cta-primary-pill')?.focus();
      focusInspectorRef.current = false;
    }
    setSelectedId(id);
    requestEarthOrbitFlyTo(id);
    opticalGlassManager.triggerSympatheticWave('coral', {
      excludeKeys: ['inspector'],
      delayMs: 30,
      intensity: 0.85,
    });
  };

  useEffect(() => {
    const root = inspectorGlassRef.current?.getRootElement();
    if (!selectedId || !root) return;
    const body = root.querySelector('.inspector-card-scroll');
    if (body) body.scrollTop = 0;
    if (focusInspectorRef.current) root.querySelector<HTMLElement>('.cta-primary-pill')?.focus();
    focusInspectorRef.current = false;
  }, [selectedId]);

  const documentsCount = personal ? atlas?.documents : postsQuery.data?.pages.at(-1)?.pagination.total;
  const thoughtsCount = personal
    ? atlas?.thoughts
    : showMoments
      ? thoughtCount(thoughtsQuery.data?.pages[0])
      : undefined;
  const productsCount = personal ? atlas?.projects : showWorks ? productsRes.data?.length : undefined;
  const publicSections = [
    {
      to: '/blog',
      value: documentsCount,
      label: t('worlds.earthOrbit.statDocs'),
      detail: t('worlds.earthOrbit.docCount', { count: documentsCount }),
    },
    {
      to: '/thinking',
      value: thoughtsCount,
      label: t('worlds.earthOrbit.statThoughts'),
      detail: t('worlds.earthOrbit.momentCount', { count: thoughtsCount }),
    },
    {
      to: '/products',
      value: productsCount,
      label: t('worlds.earthOrbit.statProducts'),
      detail: t('worlds.earthOrbit.workCount', { count: productsCount }),
    },
  ].filter(({ to }) => to === '/blog' || (to === '/thinking' ? showMoments : showWorks));
  const ready = publicSections.every(({ value }) => value !== undefined);
  const total = personal
    ? atlas?.distinct
    : ready
      ? publicSections.reduce((n, section) => n + (section.value ?? 0), 0)
      : undefined;
  const failed =
    !personal &&
    [postsQuery, ...(showMoments ? [thoughtsQuery] : []), ...(showWorks ? [productsRes] : [])].filter(
      (query) => query.isError && !query.data,
    );
  const retry = failed && failed.length > 0 && (
    <button type="button" className="earth-tally-retry" onClick={() => failed.forEach((query) => void query.refetch())}>
      {t('worlds.retry')}
    </button>
  );
  const recentPosts = postsQuery.data?.pages[0]?.posts.slice(0, 4) ?? [];

  const selectedSpec = selectedId ? (EARTH_PLACE_SPECS.find((s) => s.id === selectedId) ?? null) : null;
  const selectedCoords = selectedSpec ? resolvePlaceLatLon(selectedSpec, launchCoords) : null;

  const homeHref = earthLandingHref(earthWorld, edition);
  const destinationHref = (place: EarthPlace) => (place === 'home' ? homeHref : landscapeHref(place, edition));
  const ownerName = siteConfig.author || siteConfig.name || 'Everme';

  // Right-hand branched destination tree geometry
  const activeIdx = selectedId ? EARTH_PLACE_SPECS.findIndex((s) => s.id === selectedId) : -1;
  const maxLitIdx = Math.max(activeIdx, hoveredRowIdx ?? -1);
  const totalTreeHeight = EARTH_PLACE_SPECS.length * ROW_HEIGHT;
  const lastRowCenterY = (EARTH_PLACE_SPECS.length - 1) * ROW_HEIGHT + ROW_HEIGHT / 2;
  const maxLitBottomY = maxLitIdx >= 0 ? maxLitIdx * ROW_HEIGHT + ROW_HEIGHT / 2 - 6 : 4;
  const makeElbowPath = (idx: number) => {
    const cy = idx * ROW_HEIGHT + ROW_HEIGHT / 2;
    const r = 6;
    return `M ${TRUNK_X} ${cy - r} Q ${TRUNK_X} ${cy} ${TRUNK_X + r} ${cy} L ${BRANCH_END_X} ${cy}`;
  };

  const compactStats = selectedId !== null && viewport.h < 920;

  const { layerRef, labels } = useEarthBeacons(viewport, selectedId, compactStats);
  const beaconPressRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  return (
    <div className="earth-orbit-stage" data-edition={edition} data-selected={selectedId ?? undefined}>
      {/* Subtle theme atmospheric glow wash + quiet corner legibility masks */}
      <div className="earth-ambient-wash" aria-hidden="true" />

      {/* Top-left Zero-Chrome Brand Header */}
      <header className="earth-brand-header">
        <LocaleLink className="earth-orbit-back" to={universeHref(edition)}>
          <ArrowLeft size={14} aria-hidden />
          <span>{t('worlds.universe')}</span>
        </LocaleLink>
        <h1 className="earth-brand-title">
          {t('worlds.celestial.earth')} · {t('worlds.names.earth')}
        </h1>
        <p className="earth-brand-subtitle">{t('worlds.summaries.earth')}</p>
        {isOwner && (
          <LocaleLink className="edition-toggle" to={orbitHref(edition === 'private' ? 'public' : 'private')}>
            {t('worlds.studio.' + edition)}{' '}
            <span>→ {t('worlds.studio.' + (edition === 'private' ? 'public' : 'private'))}</span>
          </LocaleLink>
        )}
      </header>

      {/* Spatial 3D -> 2D Beacon Dots + Elbow Leader Optical-Glass Callout Cards */}
      <div ref={layerRef} className="spatial-callout-layer">
        {EARTH_PLACE_SPECS.map((spec) => {
          const showCard = labels.includes(spec.id);
          const isActive = selectedId === spec.id || hoveredId === spec.id;
          const coords = resolvePlaceLatLon(spec, launchCoords);
          const sKey = placeCaptionKey(spec);
          return (
            <div key={spec.id} className="spatial-pin-wrapper" data-place={spec.id} data-active={isActive}>
              <button
                type="button"
                className="earth-beacon"
                tabIndex={showCard ? -1 : 0}
                aria-label={t(`worlds.earthOrbit.places.${spec.id}.short`)}
                aria-pressed={selectedId === spec.id}
                onMouseEnter={() => setHoveredId(spec.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === spec.id ? null : cur))}
                onPointerDown={(event) => {
                  beaconPressRef.current = { x: event.clientX, y: event.clientY, moved: false };
                }}
                onPointerMove={(event) => {
                  const press = beaconPressRef.current;
                  if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6) press.moved = true;
                }}
                onPointerCancel={() => {
                  beaconPressRef.current = null;
                }}
                onClick={(event) => {
                  const press = beaconPressRef.current;
                  beaconPressRef.current = null;
                  if (
                    event.detail &&
                    press &&
                    (press.moved || Math.hypot(event.clientX - press.x, event.clientY - press.y) > 6)
                  )
                    return;
                  selectDestination(event, spec.id, 'row-' + spec.id);
                }}
              >
                <span className={`ui-signal-dot ${isActive ? 'ui-signal-dot--active' : ''}`} aria-hidden />
              </button>
              {showCard && (
                <>
                  <svg className="node-callout-leader" viewBox="0 0 48 32" aria-hidden="true">
                    <path d="M 3 29 L 24 8 L 48 8" pathLength={1} />
                  </svg>
                  <div className="node-callout-card-wrap">
                    <OpticalGlassSurface radius={20} tone="coral" surfaceKey={`callout-${spec.id}`} enterWave>
                      <button
                        type="button"
                        className="callout-trigger-btn--card"
                        onMouseEnter={() => setHoveredId(spec.id)}
                        onMouseLeave={() => setHoveredId((cur) => (cur === spec.id ? null : cur))}
                        onClick={(event) => selectDestination(event, spec.id, `row-${spec.id}`)}
                      >
                        <div className="callout-card-head">
                          <span className="callout-card-title">{t(`worlds.earthOrbit.places.${spec.id}.short`)}</span>
                          <span className="callout-card-badge">{t(`worlds.earthOrbit.seasons.${sKey}`)}</span>
                        </div>
                        <div className="callout-card-sub">
                          {spec.id === 'home'
                            ? t('worlds.personalHome', { author: ownerName })
                            : t(`worlds.walk.${spec.id}`)}
                        </div>
                        <div className="callout-card-foot">
                          <span className="callout-card-metric">
                            <strong>
                              {spec.id === 'home'
                                ? (total ?? '–')
                                : formatCoord(coords.lat, coords.lon).split(' · ')[0]}
                            </strong>
                            <span>
                              {spec.id === 'home'
                                ? t(personal ? 'worlds.studio.objects' : 'worlds.earthOrbit.metricDocs')
                                : formatCoord(coords.lat, coords.lon).split(' · ')[1]}
                            </span>
                          </span>
                          <span className="callout-card-corridors">
                            {t('worlds.earthOrbit.corridorsCount', {
                              count: connectedPlaces(spec.id).length,
                            })}
                          </span>
                        </div>
                      </button>
                    </OpticalGlassSurface>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Top-Right Optical-Glass Scene Inspector Card (Real 3D Capture) */}
      {selectedSpec && selectedCoords && (
        <aside
          className="inspector-card-shell"
          data-place={selectedSpec.id}
          aria-label={t(`worlds.earthOrbit.places.${selectedSpec.id}.title`, { author: ownerName })}
        >
          <OpticalGlassSurface
            ref={inspectorGlassRef}
            radius={24}
            tone="coral"
            surfaceKey="inspector"
            enterWave
            clickRefract
          >
            <div className="inspector-card-scroll">
              <div className="earth-inspector-media">
                <button
                  type="button"
                  className="minimap-close-btn"
                  aria-label={t('common.close', { defaultValue: 'Close' })}
                  onClick={closeInspector}
                >
                  <X size={14} aria-hidden />
                </button>
                <LocaleLink
                  to={destinationHref(selectedSpec.id)}
                  className="earth-photo-link"
                  tabIndex={-1}
                  aria-label={t(`worlds.earthOrbit.places.${selectedSpec.id}.title`, { author: ownerName })}
                >
                  <img
                    key={selectedSpec.id}
                    src={
                      selectedSpec.id === 'home'
                        ? '/worlds/low-power/arrival-port.webp'
                        : `/worlds/previews/${selectedSpec.id}.jpg`
                    }
                    alt=""
                    className="earth-inspector-photo"
                  />
                </LocaleLink>
                <div className="earth-inspector-scrim">
                  <span className="minimap-tile">
                    {personal && selectedSpec.id !== 'home' && counts.has(selectedSpec.id)
                      ? `${counts.get(selectedSpec.id)} ${t('worlds.studio.objects')}`
                      : t(`worlds.earthOrbit.seasons.${placeCaptionKey(selectedSpec)}`)}
                  </span>
                  <span className="minimap-tile minimap-tile--muted">
                    {formatCoord(selectedCoords.lat, selectedCoords.lon)}
                  </span>
                </div>
              </div>

              <div className="maritime-popup-content">
                <h2 className="inspector-title">
                  {t(`worlds.earthOrbit.places.${selectedSpec.id}.title`, { author: ownerName })}
                </h2>
                <p key={selectedSpec.id} className="inspector-summary">
                  {t(`worlds.earthOrbit.places.${selectedSpec.id}.desc`, { author: ownerName, count: total })}
                </p>

                {selectedSpec.id === 'home' ? (
                  <div className="inspector-metric-strip">
                    {personal
                      ? [
                          { label: t('siteNav.notes'), value: documentsCount },
                          { label: t('siteNav.moments'), value: thoughtsCount },
                          { label: t('siteNav.works'), value: productsCount },
                        ].map(({ label, value }) => (
                          <div key={label} className="inspector-metric-cell">
                            <span className="inspector-metric-val">{value ?? '–'}</span>
                            <span className="inspector-metric-label">{label}</span>
                          </div>
                        ))
                      : publicSections.map(({ to, label, value }) => (
                          <LocaleLink key={to} to={to} className="inspector-metric-cell">
                            <span className="inspector-metric-val">{value ?? '–'}</span>
                            <span className="inspector-metric-label">{label}</span>
                          </LocaleLink>
                        ))}
                  </div>
                ) : (
                  <div className="inspector-corridors">
                    <span>{t('worlds.studio.links')}</span>
                    {connectedPlaces(selectedSpec.id).map((nearby) => (
                      <button
                        key={nearby}
                        type="button"
                        onClick={(event) => selectDestination(event, nearby, 'row-' + nearby)}
                      >
                        <PlaceGlyph id={nearby} />
                        {t(`worlds.earthOrbit.places.${nearby}.short`)}
                      </button>
                    ))}
                  </div>
                )}

                <div className="inspector-cta-row">
                  <LocaleLink className="cta-primary-pill" to={destinationHref(selectedSpec.id)}>
                    <span>
                      {selectedSpec.id === 'home'
                        ? t('worlds.earthOrbit.enterHome')
                        : t('worlds.earthOrbit.enterPlace')}
                    </span>
                    <ArrowRight size={14} aria-hidden />
                  </LocaleLink>
                  {selectedSpec.id === 'home' ? (
                    <LocaleLink className="cta-obsidian-pill" to={landscapeHref('valley', edition, 'look-forest')}>
                      <BookOpen size={14} aria-hidden />
                      <span>{t('worlds.earthOrbit.openShelf')}</span>
                    </LocaleLink>
                  ) : (
                    <button
                      type="button"
                      className="cta-icon-pill"
                      title={t('worlds.earthOrbit.focusCenter')}
                      aria-label={t('worlds.earthOrbit.focusCenter')}
                      onClick={() => requestEarthOrbitFlyTo(selectedSpec.id)}
                    >
                      <Crosshair size={16} aria-hidden />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </OpticalGlassSurface>
        </aside>
      )}

      {personal ? (
        <section className="earth-telemetry-dock" aria-label={t('worlds.studio.private')}>
          {overview.isError ? (
            <button type="button" className="network-stat-btn" onClick={() => void overview.refetch()}>
              {t('worlds.retry')}
            </button>
          ) : (
            atlas && (
              <>
                <div className="hero-metric-row">
                  <RollingOdometer value={String(atlas.distinct)} />
                  <span className="hero-unit">{t('worlds.studio.objects')}</span>
                </div>
                <div className="telemetry-subtitle">
                  {t('worlds.studio.tally', {
                    places: atlas.places.filter((p) => p.count > 0).length,
                    links: atlas.links,
                  })}
                </div>
                <div className="earth-recent-list">
                  <div className="earth-recent-head">
                    <span>{t('worlds.studio.fourWays')}</span>
                    <a className="earth-recent-link" href="/admin/pages?tab=worlds#private-links">
                      {t('worlds.studio.paths')}
                    </a>
                  </div>
                  {atlas.places.map(
                    ({ scene, first }) =>
                      isLandscapePlace(scene) &&
                      first && (
                        <LocaleLink
                          className="earth-recent-row"
                          data-first={scene}
                          key={scene}
                          to={landscapeHref(scene, edition)}
                          onClick={(event) => {
                            if (!event.button && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey)
                              guideTo(scene + edition, referenceId(first.reference));
                          }}
                        >
                          <span className="earth-recent-row-title">{first.title}</span>
                          <span className="atlas-source">{t('worlds.carrier.' + scene)}</span>
                        </LocaleLink>
                      ),
                  )}
                </div>
              </>
            )
          )}
        </section>
      ) : (
        <section className="earth-telemetry-dock" aria-label={t('worlds.earthOrbit.recentPosts')}>
          <div className="hero-metric-row" aria-busy={!ready && !retry}>
            <RollingOdometer value={String(total ?? '–')} />
            <span className="hero-unit">{t('worlds.earthOrbit.totalLabel')}</span>
          </div>
          <div className="telemetry-subtitle">
            {ready ? publicSections.map(({ detail }) => detail).join(' · ') : retry || t('common.loading')}
          </div>
          {recentPosts.length > 0 && (
            <div className="earth-recent-list">
              <div className="earth-recent-head">
                <span>{t('worlds.earthOrbit.recentPosts')}</span>
                <LocaleLink className="earth-recent-link" to="/blog">
                  {t('worlds.earthOrbit.openShelf')}
                </LocaleLink>
              </div>
              {recentPosts.map((post) => (
                <LocaleLink key={post.id} to={postPath(post)} className="earth-recent-row">
                  <span className="earth-recent-row-title">{post.title}</span>
                </LocaleLink>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Bottom-Right Real Site Stats + Branched Destination Tree */}
      <aside className="right-control-column" aria-label={t('worlds.placesTitle')}>
        <div
          className={`network-stats-collapse ${compactStats ? 'network-stats-collapse--hidden' : ''}`}
          aria-hidden={compactStats}
          inert={compactStats}
        >
          <div className="network-stats-collapse-inner">
            <div className="network-stats">
              <button
                type="button"
                className="network-stat-btn"
                onClick={(event) => selectDestination(event, 'home', 'stat-places')}
              >
                <span className="network-stat-top">
                  <span className="network-stat-num">{EARTH_PLACE_SPECS.length}</span>
                </span>
                <span className="network-stat-label">{t('worlds.earthOrbit.statPlaces')}</span>
              </button>
              {personal
                ? ORBIT_PLACES.map((place) => (
                    <LocaleLink key={place} to={landscapeHref(place, edition)} className="network-stat-btn">
                      <span className="network-stat-top">
                        <span className="network-stat-num">{counts.get(place) ?? '–'}</span>
                      </span>
                      <span className="network-stat-label">{t('worlds.celestial.' + place)}</span>
                    </LocaleLink>
                  ))
                : publicSections.map(({ to, value, label }) => (
                    <LocaleLink key={to} to={to} className="network-stat-btn">
                      <span className="network-stat-top">
                        <span className="network-stat-num">{value ?? '–'}</span>
                      </span>
                      <span className="network-stat-label">{label}</span>
                    </LocaleLink>
                  ))}
            </div>
          </div>
        </div>

        <div className="scenarios-section">
          <button
            type="button"
            className="drawer-header-btn"
            aria-label={t('worlds.earthOrbit.destinationsTitle')}
            onClick={() => setDrawerOpen((v) => !v)}
            aria-expanded={drawerOpen}
          >
            <span className="drawer-header-left">
              <span>{t('worlds.earthOrbit.destinationsTitle')}</span>
              <span className={`count-pill ${selectedId ? 'count-pill--active' : ''}`}>{EARTH_PLACE_SPECS.length}</span>
            </span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 14 14"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              className={`chevron-icon ${drawerOpen ? '' : 'chevron-icon--collapsed'}`}
              aria-hidden="true"
            >
              <path d="M3.5 8.5L7 5l3.5 3.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>

          <div inert={!drawerOpen} className={`drawer-collapse ${drawerOpen ? 'drawer-collapse--open' : ''}`}>
            <div className="drawer-collapse-inner">
              <div className="branched-menu">
                <svg
                  className="branched-menu__lines"
                  height={totalTreeHeight}
                  viewBox={`0 0 24 ${totalTreeHeight}`}
                  aria-hidden="true"
                >
                  <line
                    x1={TRUNK_X}
                    y1={4}
                    x2={TRUNK_X}
                    y2={lastRowCenterY - 6}
                    stroke="var(--world-line-strong)"
                    strokeWidth="1"
                  />
                  {maxLitIdx >= 0 && (
                    <line
                      x1={TRUNK_X}
                      y1={4}
                      x2={TRUNK_X}
                      y2={maxLitBottomY}
                      stroke="var(--world-warm)"
                      strokeOpacity="0.65"
                      strokeWidth="1.2"
                    />
                  )}
                  {EARTH_PLACE_SPECS.map((spec, idx) => {
                    const isLit = selectedId === spec.id || hoveredRowIdx === idx;
                    return (
                      <g key={spec.id}>
                        <path d={makeElbowPath(idx)} fill="none" stroke="var(--world-line-strong)" strokeWidth="1" />
                        {isLit && (
                          <path
                            d={makeElbowPath(idx)}
                            fill="none"
                            stroke="var(--world-warm)"
                            strokeOpacity="0.88"
                            strokeWidth="1.25"
                            pathLength={1}
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>

                {EARTH_PLACE_SPECS.map((spec, idx) => {
                  const rowId = `row-${spec.id}`;
                  const isActive = selectedId === spec.id;
                  const sKey = placeCaptionKey(spec);
                  return (
                    <button
                      key={spec.id}
                      type="button"
                      aria-pressed={isActive}
                      className={`branched-menu__row ${isActive ? 'branched-menu__row--active' : ''} ${
                        flashKey === rowId ? 'row-click-flash' : ''
                      }`}
                      data-place={spec.id}
                      onMouseEnter={() => {
                        setHoveredRowIdx(idx);
                        setHoveredId(spec.id);
                      }}
                      onMouseLeave={() => {
                        setHoveredRowIdx(null);
                        setHoveredId((cur) => (cur === spec.id ? null : cur));
                      }}
                      onClick={(event) => selectDestination(event, spec.id, rowId)}
                    >
                      <span className="tree-item-left">
                        <PlaceGlyph id={spec.id} />
                        <span className="tree-item-title">{t(`worlds.earthOrbit.places.${spec.id}.short`)}</span>
                      </span>
                      <span className="tree-item-meta">
                        {t(`worlds.earthOrbit.seasons.${sKey}`)}
                        {personal && counts.has(spec.id) ? ' · ' + counts.get(spec.id) : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </aside>

      {/* Bottom Center Optical-Glass Camera Capsule */}
      <div className="camera-dock" aria-label={t('worlds.earthOrbit.zoomLabel')}>
        <OpticalGlassSurface radius={9999} tone="neutral" surfaceKey="camera-capsule" className="camera-capsule">
          <button
            type="button"
            className="camera-btn"
            aria-label={t('worlds.earthOrbit.zoomOut')}
            onClick={() => addEarthOrbitZoom(1.2)}
          >
            <Minus size={14} aria-hidden />
          </button>
          <button
            type="button"
            className="camera-btn"
            aria-label={t('worlds.earthOrbit.zoomIn')}
            onClick={() => addEarthOrbitZoom(-1.2)}
          >
            <Plus size={14} aria-hidden />
          </button>
          <button
            type="button"
            className="camera-btn"
            aria-label={t('worlds.earthOrbit.resetView')}
            title={t('worlds.earthOrbit.resetView')}
            onClick={() => {
              requestEarthOrbitReset();
              returnTargetRef.current = null;
              setSelectedId(null);
            }}
          >
            <RotateCcw size={14} aria-hidden />
          </button>
        </OpticalGlassSurface>

        {selectedId && (
          <OpticalGlassSurface
            radius={9999}
            tone="neutral"
            surfaceKey="reset-capsule"
            enterWave
            className="reset-capsule-shell"
          >
            <button
              type="button"
              className="reset-capsule"
              onClick={() => {
                closeInspector();
                requestEarthOrbitReset();
                opticalGlassManager.triggerSympatheticWave('neutral', {
                  excludeKeys: ['reset-capsule'],
                  delayMs: 35,
                  intensity: 0.82,
                });
              }}
            >
              <span>{t('worlds.earthOrbit.resetSelection')}</span>
              <span className="reset-count-badge">1</span>
            </button>
          </OpticalGlassSurface>
        )}
      </div>

      {!personal && !selectedId && (
        <nav className="atlas-public" aria-label={t('worlds.earthOrbit.totalLabel')}>
          {retry ||
            publicSections.map(({ to, label, value }) => (
              <LocaleLink key={to} to={to}>
                <strong>{value ?? '–'}</strong>
                <span>{label}</span>
              </LocaleLink>
            ))}
        </nav>
      )}

      {atlas && !selectedId && (
        <div className="atlas-compact">
          <span>{t('worlds.studio.mobileCount', { total: atlas.distinct, links: atlas.links })}</span>
          {firstStop?.first && isLandscapePlace(firstStop.scene) && (
            <LocaleLink
              className="atlas-quickstart"
              to={landscapeHref(firstStop.scene, edition)}
              onClick={(event) => {
                if (
                  !event.button &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !event.shiftKey &&
                  firstStop.first
                )
                  guideTo(firstStop.scene + edition, referenceId(firstStop.first.reference));
              }}
            >
              {t('worlds.studio.fourWays')}
              <ArrowRight size={14} aria-hidden />
            </LocaleLink>
          )}
        </div>
      )}
      {/* Mobile Compact Optical-Glass Place Switcher Strip */}
      <OpticalGlassSurface radius={9999} tone="neutral" surfaceKey="mobile-dock" className="earth-mobile-dock">
        {EARTH_PLACE_SPECS.map((spec) => (
          <button
            key={spec.id}
            type="button"
            className="earth-mobile-pill"
            data-place={spec.id}
            data-active={selectedId === spec.id}
            aria-label={t(`worlds.earthOrbit.places.${spec.id}.short`)}
            aria-pressed={selectedId === spec.id}
            onClick={(event) => selectDestination(event, spec.id)}
          >
            <span className="earth-mobile-full">{t(`worlds.earthOrbit.places.${spec.id}.short`)}</span>
            <span className="earth-mobile-brief">{t(`worlds.earthOrbit.places.${spec.id}.brief`)}</span>
          </button>
        ))}
      </OpticalGlassSurface>
    </div>
  );
}
