import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { LocaleLink } from '@/i18n/locale-link';
import { useBareSky } from '@/hooks/useBareSky';
import { usePageTransition } from '@/hooks/usePageTransition';
import { useEnabledSections, useSiteConfig } from '@/data/siteConfig';
import { MAIN_SECTIONS } from '@/data/siteSections';
import { homeDigestQueryOptions, siteStatsQueryOptions } from '@/data/homeData';
import { recentPostsFullQueryOptions } from '@/data/blogList';
import { libraryQuery, productsQuery } from '@/data/profilePages';
import { useAboutContent } from '@/data/pageContent';
import { pickText } from '@/lib/i18nText';
import { descriptionIn, sectionTitleIn } from '@/lib/siteIdentity';
import { PRODUCT_BRAND } from '@/lib/productBrand';
import { dotDate, parseServerDate } from '@/lib/serverDate';
import { postPath } from '@/lib/postPath';
import { after } from '@/store/pageTransition';
import {
  LANDMARK_SPECS,
  SCENE_METAS,
  cleanMarkdownPreview,
  sceneForPath,
  sceneNameIn,
  type EvermeLandmarkKey,
  type EvermeSceneId,
} from '@/lib/evermeWorld';
import {
  clearStageDive,
  getEffectiveScene,
  getIsDiving,
  getLandmarkScreenPos,
  getStageFocus,
  isLandmarkKey,
  markEvermeHomeMounted,
  setStageFocus,
  startStageDive,
  stepWorldScene,
  subscribeEvermeStage,
  subscribeLandmarkProjections,
} from '@/store/evermeStage';
import EvermeCompanion, { type CompanionPose, type CompanionState } from '@/components/common/EvermeCompanion';
import './EvermeHome.css';

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
function clipText(text: string, max: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(graphemes.segment(normalized), (g) => g.segment);
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('');
}

function nonEmpty(value?: string | null): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed;
}

function shortDate(raw?: string | null): string {
  if (!raw) return '';
  const d = parseServerDate(raw);
  return Number.isNaN(d.getTime()) ? '' : dotDate(d, true);
}

function resolveLandmarkFromRoute(source: string | null, to: string): EvermeLandmarkKey {
  if (isLandmarkKey(source)) return source;
  if (to.startsWith('blog')) return 'notes';
  if (to.startsWith('thinking')) return 'moments';
  if (to.startsWith('products')) return 'works';
  if (to.startsWith('library')) return 'setup';
  if (to.startsWith('about')) return 'about';
  return 'notes';
}

const DIVE_MS = 420;

const readServerFocusKey = (): EvermeLandmarkKey | null => null;
const readServerIsDiving = () => false;
const readServerEffectiveScene = (): EvermeSceneId => 'orbital-cosmos';

interface WaypointItem {
  key: EvermeLandmarkKey;
  code: string;
  coord: string;
  title: string;
  to: string;
  badge?: string;
  align: 'right' | 'left';
  fallbackX: number;
  fallbackY: number;
}

export default function EvermeHome() {
  useBareSky();

  const { t, i18n } = useTranslation();
  const config = useSiteConfig();
  const locale = i18n.resolvedLanguage ?? config.default_locale;

  const enabledMain = useEnabledSections(MAIN_SECTIONS);
  const hasSection = (key: string) => enabledMain.some((s) => s.key === key);

  const { data: digest } = useQuery(homeDigestQueryOptions(locale));
  const { data: recentFull } = useQuery(recentPostsFullQueryOptions(5, locale));
  const { data: stats } = useQuery(siteStatsQueryOptions);
  const { data: products } = useQuery({ ...productsQuery, enabled: hasSection('works') });
  const { data: resources } = useQuery({ ...libraryQuery, enabled: hasSection('setup') });
  const about = useAboutContent();

  const titleRef = useRef<HTMLHeadingElement>(null);
  const clearFocusTimerRef = useRef(0);
  const wpMapRef = useRef<Partial<Record<EvermeLandmarkKey, HTMLAnchorElement | null>>>({});

  const focusKey = useSyncExternalStore(subscribeEvermeStage, getStageFocus, readServerFocusKey);
  const isDiving = useSyncExternalStore(subscribeEvermeStage, getIsDiving, readServerIsDiving);
  const activeScene = useSyncExternalStore(subscribeEvermeStage, getEffectiveScene, readServerEffectiveScene);

  const [companionWave, setCompanionWave] = useState(false);

  useEffect(() => {
    const unmount = markEvermeHomeMounted();
    return () => {
      window.clearTimeout(clearFocusTimerRef.current);
      clearStageDive();
      unmount();
    };
  }, []);

  // 每帧直接将三维地球旋转后的真实投影坐标写入信标 DOM（零 React 重渲染，60fps 丝滑锁死球面）
  useEffect(() => {
    return subscribeLandmarkProjections((projections) => {
      for (const p of projections) {
        const el = wpMapRef.current[p.key];
        if (!el) continue;
        el.style.left = `${p.x.toFixed(1)}px`;
        el.style.top = `${p.y.toFixed(1)}px`;
        el.classList.toggle('is-occluded', p.occluded);
      }
    });
  }, []);

  usePageTransition({
    anchor: () => {
      const r = titleRef.current?.getBoundingClientRect();
      if (r && r.width > 0) {
        return { x: Math.max(24, r.left), y: r.top + r.height * 0.5 };
      }
      return { x: window.innerWidth * 0.14, y: window.innerHeight * 0.84 };
    },
    leave: ({ from, source, to }) => {
      const targetKey = resolveLandmarkFromRoute(source, to);
      startStageDive(targetKey, to ? sceneForPath(to) : undefined);
      const livePos = () => {
        const p = getLandmarkScreenPos(targetKey);
        return { x: p.x, y: p.y };
      };
      const startPt = livePos();
      return {
        point: from && source === null && !to ? from : startPt,
        follow: livePos,
        followMs: DIVE_MS,
        velocity: { x: 0, y: 0 },
        done: after(DIVE_MS),
      };
    },
  });

  const enterFocus = (key: EvermeLandmarkKey) => {
    window.clearTimeout(clearFocusTimerRef.current);
    setStageFocus(key);
  };

  const scheduleClearFocus = () => {
    window.clearTimeout(clearFocusTimerRef.current);
    clearFocusTimerRef.current = window.setTimeout(() => {
      setStageFocus(null);
    }, 260);
  };

  const holdFocus = () => {
    window.clearTimeout(clearFocusTimerRef.current);
  };

  const mergedPosts = useMemo(() => {
    if (recentFull && recentFull.length > 0) {
      return recentFull.map((p) => {
        const curated = cleanMarkdownPreview(p.excerpt);
        const fallback = cleanMarkdownPreview(p.content_preview);
        return {
          id: p.id,
          slug: p.slug ?? null,
          title: p.title,
          created_at: p.created_at,
          hasCuratedExcerpt: Boolean(curated),
          summary: curated ?? fallback ?? '',
        };
      });
    }
    return (digest?.posts ?? []).map((p) => ({
      id: p.id,
      slug: p.slug,
      title: p.title,
      created_at: p.created_at,
      hasCuratedExcerpt: false,
      summary: '',
    }));
  }, [recentFull, digest?.posts]);

  const featuredPost = useMemo(() => {
    if (!mergedPosts.length) return null;
    return (
      mergedPosts.find((p) => p.hasCuratedExcerpt) ??
      mergedPosts.find((p) => p.summary.length > 0) ??
      mergedPosts[0]
    );
  }, [mergedPosts]);

  const thoughts = (digest?.thoughts ?? []).slice(0, 1);
  const featuredProduct = products?.[0] ?? null;

  const nowChapter = useMemo(() => {
    if (about.chapters.length === 0) return null;
    const raw = about.chapters.find((c) => c.year.toUpperCase() === 'NOW') ?? about.chapters[0];
    return {
      title: nonEmpty(pickText(raw.title, locale)),
      line: nonEmpty(pickText(raw.line, locale).split('\n')[0]),
    };
  }, [about.chapters, locale]);

  const displayAuthor = nonEmpty(config.author) ?? nonEmpty(config.name) ?? PRODUCT_BRAND.name;
  const notesTitle = sectionTitleIn(config, 'notes', locale) ?? t('siteNav.notes');
  const momentsTitle = sectionTitleIn(config, 'moments', locale) ?? t('siteNav.moments');
  const worksTitle = sectionTitleIn(config, 'works', locale) ?? t('siteNav.works');
  const libraryTitle = sectionTitleIn(config, 'setup', locale) ?? t('siteNav.setup');
  const aboutTitle = sectionTitleIn(config, 'about', locale) ?? t('siteNav.about');
  const totalPosts = stats?.total_posts ?? mergedPosts.length;

  const specMap = useMemo(
    () =>
      Object.fromEntries(LANDMARK_SPECS.map((s) => [s.key, s])) as Record<
        EvermeLandmarkKey,
        (typeof LANDMARK_SPECS)[number]
      >,
    [],
  );

  const waypoints = useMemo<WaypointItem[]>(() => {
    const enabledKeys = new Set(enabledMain.map((s) => s.key));
    const list: WaypointItem[] = [
      {
        key: 'notes',
        code: specMap.notes.code,
        coord: specMap.notes.coord,
        title: notesTitle,
        to: '/blog',
        badge: totalPosts > 0 ? String(totalPosts) : undefined,
        align: 'left',
        fallbackX: specMap.notes.fallbackX,
        fallbackY: specMap.notes.fallbackY,
      },
    ];
    if (enabledKeys.has('moments')) {
      list.push({
        key: 'moments',
        code: specMap.moments.code,
        coord: specMap.moments.coord,
        title: momentsTitle,
        to: '/thinking',
        align: 'right',
        fallbackX: specMap.moments.fallbackX,
        fallbackY: specMap.moments.fallbackY,
      });
    }
    if (enabledKeys.has('works')) {
      list.push({
        key: 'works',
        code: specMap.works.code,
        coord: specMap.works.coord,
        title: worksTitle,
        to: '/products',
        badge: products?.length ? String(products.length) : undefined,
        align: 'right',
        fallbackX: specMap.works.fallbackX,
        fallbackY: specMap.works.fallbackY,
      });
    }
    if (enabledKeys.has('setup')) {
      list.push({
        key: 'setup',
        code: specMap.setup.code,
        coord: specMap.setup.coord,
        title: libraryTitle,
        to: '/library',
        badge: resources?.length ? String(resources.length) : undefined,
        align: 'left',
        fallbackX: specMap.setup.fallbackX,
        fallbackY: specMap.setup.fallbackY,
      });
    }
    list.push({
      key: 'about',
      code: specMap.about.code,
      coord: specMap.about.coord,
      title: aboutTitle,
      to: '/about',
      align: 'right',
      fallbackX: specMap.about.fallbackX,
      fallbackY: specMap.about.fallbackY,
    });
    return list;
  }, [
    notesTitle,
    momentsTitle,
    worksTitle,
    libraryTitle,
    aboutTitle,
    totalPosts,
    products?.length,
    resources?.length,
    enabledMain,
    specMap,
  ]);

  const companionPose: CompanionPose | undefined = companionWave
    ? 'hello'
    : focusKey === 'about'
      ? 'embrace'
      : focusKey
        ? 'curious'
        : undefined;
  const companionState: CompanionState = focusKey !== null ? 'attentive' : 'idle';
  const currentMeta = SCENE_METAS[activeScene];
  const currentSceneLabel = sceneNameIn(activeScene, locale);
  const showOrbitBeacons = activeScene === 'orbital-cosmos';

  return (
    <div className={`everme-home${isDiving ? ' is-diving' : ''}`}>
      {/* ── 实时锁死三维旋转地球的 5 颗精密准星信标（静止仅见微光准星与编号，靠近渐进拉出经纬与栏目） ── */}
      <nav
        className={`everme-waypoints${showOrbitBeacons ? '' : ' is-roaming'}`}
        aria-label="地球坐标信标"
      >
        {waypoints.map((wp) => {
          const active = focusKey === wp.key;
          const dimmed = focusKey !== null && !active;
          return (
            <LocaleLink
              key={wp.key}
              ref={(el) => {
                wpMapRef.current[wp.key] = el;
              }}
              to={wp.to}
              data-pt-source={wp.key}
              aria-label={wp.title}
              style={{ left: `${wp.fallbackX}%`, top: `${wp.fallbackY}%` }}
              className={`everme-wp everme-wp--${wp.key} everme-wp--${wp.align}${active ? ' is-active' : ''}${dimmed ? ' is-dim' : ''}`}
              onPointerEnter={() => enterFocus(wp.key)}
              onPointerLeave={scheduleClearFocus}
              onFocus={() => enterFocus(wp.key)}
              onBlur={scheduleClearFocus}
            >
              <span className="everme-wp-node" aria-hidden="true">
                <i className="everme-wp-ring" />
                <i className="everme-wp-core" />
              </span>
              <span className="everme-wp-code" aria-hidden="true">
                {wp.code}
              </span>
              <span className="everme-wp-stem" aria-hidden="true" />
              <span className="everme-wp-meta">
                <span className="everme-wp-label">
                  {wp.title}
                  {wp.badge && <em className="everme-wp-badge">{wp.badge}</em>}
                </span>
                <span className="everme-wp-coord">{wp.coord}</span>
              </span>
            </LocaleLink>
          );
        })}
      </nav>

      {/* ── 左下极简身份与渐进内容前瞻：静止仅留站名与标语，悬停信标／顶栏才拉出 1px 流光细线与最新动态 ── */}
      <section
        className={`everme-whisper${focusKey ? ' is-focused' : ''}`}
        aria-labelledby="everme-home-heading"
        onPointerEnter={holdFocus}
        onPointerLeave={scheduleClearFocus}
      >
        <div className="everme-identity-row">
          <button
            type="button"
            className="everme-companion-btn"
            onClick={() => setCompanionWave((v) => !v)}
            aria-label={PRODUCT_BRAND.description}
          >
            <EvermeCompanion
              pose={companionPose}
              state={companionState}
              material="mist"
              size={34}
              decorative
            />
          </button>
          <div className="everme-identity">
            <h1 id="everme-home-heading" ref={titleRef} className="everme-whisper-title">
              {displayAuthor}
            </h1>
            <p className="everme-whisper-tagline" lang="en">
              {nonEmpty(about.quote?.text) ?? PRODUCT_BRAND.tagline}
            </p>
          </div>
        </div>

        {focusKey === 'notes' && featuredPost && (
          <div className="everme-readout" key="notes">
            <LocaleLink to={postPath(featuredPost)} data-pt-source="notes" className="everme-readout-primary">
              <span className="everme-readout-stamp">{specMap.notes.coord}</span>
              <span className="everme-readout-title">{featuredPost.title}</span>
              {featuredPost.summary && (
                <span className="everme-readout-desc">{clipText(featuredPost.summary, 64)}</span>
              )}
            </LocaleLink>
          </div>
        )}

        {focusKey === 'moments' && (
          <div className="everme-readout" key="moments">
            {thoughts[0] ? (
              <LocaleLink
                to={`/thinking/${thoughts[0].id}`}
                data-pt-source="moments"
                className="everme-readout-primary"
              >
                <span className="everme-readout-stamp">
                  {specMap.moments.coord} · {shortDate(thoughts[0].created_at)}
                </span>
                <span className="everme-readout-quote">“{clipText(thoughts[0].content, 62)}”</span>
              </LocaleLink>
            ) : (
              <p className="everme-readout-desc">
                {descriptionIn(config, 'moments', locale) ?? '沿晨昏平流层记下的片刻观察与回响。'}
              </p>
            )}
          </div>
        )}

        {focusKey === 'works' && (
          <div className="everme-readout" key="works">
            {featuredProduct ? (
              <LocaleLink
                to={`/products/${featuredProduct.id}`}
                data-pt-source="works"
                className="everme-readout-primary"
              >
                <span className="everme-readout-stamp">{specMap.works.coord}</span>
                <span className="everme-readout-title">{featuredProduct.name}</span>
                {featuredProduct.summary && (
                  <span className="everme-readout-desc">{clipText(featuredProduct.summary, 64)}</span>
                )}
              </LocaleLink>
            ) : (
              <p className="everme-readout-desc">
                {descriptionIn(config, 'works', locale) ?? '绕行地球双弧星环的产品与交互创作。'}
              </p>
            )}
          </div>
        )}

        {focusKey === 'setup' && (
          <div className="everme-readout" key="setup">
            <span className="everme-readout-stamp">{specMap.setup.coord}</span>
            <p className="everme-readout-desc">
              {descriptionIn(config, 'setup', locale) ?? '在读的书、文章与值得留存的外部资源。'}
            </p>
          </div>
        )}

        {focusKey === 'about' && (
          <div className="everme-readout" key="about">
            <LocaleLink to="/about" data-pt-source="about" className="everme-readout-primary">
              <span className="everme-readout-stamp">{specMap.about.coord}</span>
              <span className="everme-readout-title">{nowChapter?.title ?? aboutTitle}</span>
              {nowChapter?.line && (
                <span className="everme-readout-desc">{clipText(nowChapter.line, 64)}</span>
              )}
            </LocaleLink>
          </div>
        )}

        <ul className="everme-mobile-index" aria-label="站点入口">
          {waypoints.map((wp) => (
            <li key={wp.key}>
              <LocaleLink to={wp.to} data-pt-source={wp.key}>
                <span className="everme-mobile-idx">{wp.code}</span>
                <span className="everme-mobile-name">{wp.title}</span>
                <span className="everme-mobile-realm">{wp.badge ?? wp.coord.split('·')[0]?.trim()}</span>
              </LocaleLink>
            </li>
          ))}
        </ul>
      </section>

      {/* ── 右下极简遥测坐标与连续镜头巡航入口：静止仅显坐标海拔，悬停才浮现「巡航 ↻」 ── */}
      <aside className="everme-horizon-dial" aria-label="镜头巡航">
        <button
          type="button"
          className="everme-world-whisper"
          onClick={(e) => stepWorldScene({ x: e.clientX, y: e.clientY })}
          title="沿地球连续巡航下一处观测视角"
        >
          <span className="everme-world-dot" aria-hidden="true" />
          <span className="everme-world-telemetry">{currentMeta.altitude}</span>
          <span className="everme-world-name">{currentSceneLabel}</span>
          <span className="everme-world-hint" aria-hidden="true">
            巡航 ↻
          </span>
        </button>
      </aside>
    </div>
  );
}
