import { WalkControl } from '@/components/worlds/WalkControl';
import { BackToWorld } from '@/components/worlds/SceneNavigation';
import { CometFormationNav, ShuttleTargets } from '@/components/worlds/CometFormation';
import { useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { LibraryItem, PublicProduct } from '@everme/api-types';
import { useQuery } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ExternalLink, Focus, MoveDiagonal, Orbit, Sprout } from 'lucide-react';
import { useWorldScene } from '@/contexts/worldScene';
import { libraryQuery, productsQuery } from '@/data/profilePages';
import { useSiteConfig } from '@/data/siteConfig';
import { englishSectionTitle } from '@/data/siteSections';
import { arrivalScene, EARTH_PLACES, landscapeHref, spaceHref } from '@/lib/worlds';
import { sceneNameIn } from '@/lib/evermeWorld';
import { descriptionIn, sectionTitleIn } from '@/lib/siteIdentity';
import { useLocale } from '@/hooks/useLocale';
import { usePageTransition } from '@/hooks/usePageTransition';
import { LocaleLink } from '@/i18n/locale-link';
import EvermeCompanion from '@/components/common/EvermeCompanion';
import OwnerFillHint from '@/components/common/OwnerFillHint';
import { after, type Pt } from '@/store/pageTransition';
import './ShowcasePages.css';

function centerOf(el: HTMLElement | null): Pt | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

function useRealmTransition(
  pageRef: RefObject<HTMLElement | null>,
  dotRef: RefObject<HTMLElement | null>,
  enabled: boolean,
) {
  usePageTransition(
    enabled
      ? {
          anchor: () => centerOf(dotRef.current),
          leave: () => {
            const point = centerOf(dotRef.current);
            if (!point) return null;
            pageRef.current?.classList.add('is-leaving');
            return { point, velocity: { x: -0.2, y: -0.26 }, done: after(240) };
          },
        }
      : {},
  );
}

function Heading({
  section,
  dotRef,
  children,
}: {
  section: 'works' | 'setup';
  dotRef?: RefObject<HTMLSpanElement | null>;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const site = useSiteConfig();
  const lang = useLocale();
  const title = sectionTitleIn(site, section, lang) ?? t(`siteNav.${section}`);
  const english = englishSectionTitle(section, site.page_titles);

  return (
    <header className="profile-page-head">
      <BackToWorld />
      <div className="profile-page-titles">
        <span className="ev-realm-dot" ref={dotRef} aria-hidden="true" />
        <h1>{title}</h1>
        {title.toLowerCase() !== english.toLowerCase() && (
          <span className="profile-page-latin" lang="en">
            {english}
          </span>
        )}
      </div>
      <p>{descriptionIn(site, section, lang) ?? t(`profile.${section}`)}</p>
      {children}
    </header>
  );
}

function ProductSceneLinks() {
  const { t } = useTranslation();
  const locale = useLocale();
  const orbit = useRouterState({
    select: (state) => (state.location.search as Record<string, unknown>).space !== 'earth',
  });
  return (
    <nav className="scene-links" aria-label={t('worlds.productViews')}>
      <LocaleLink to={spaceHref('/products', 'earth')} resetScroll={false} aria-current={orbit ? undefined : 'page'}>
        <Sprout size={15} aria-hidden /> {sceneNameIn(EARTH_PLACES.prairie.scene, locale)}
      </LocaleLink>
      <LocaleLink to={spaceHref('/products', 'comet')} resetScroll={false} aria-current={orbit ? 'page' : undefined}>
        <Orbit size={15} aria-hidden /> {t('worlds.cometOrbit')}
      </LocaleLink>
    </nav>
  );
}

type ProductCard = Pick<PublicProduct, 'id' | 'name' | 'kind' | 'summary'> & { published?: boolean };

export function ProductsView({
  items,
  onSelect,
  empty,
}: {
  items: ProductCard[];
  onSelect?: (id: string) => void;
  empty?: ReactNode;
}) {
  const { t } = useTranslation();
  const { fleet } = useWorldScene();
  const [kindFilter, setKindFilter] = useState<string>('');
  const pageRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  useRealmTransition(pageRef, dotRef, !onSelect);

  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
    return [...counts.entries()];
  }, [items]);

  const currentKind = kinds.some(([kind]) => kind === kindFilter) ? kindFilter : '';
  const shown = currentKind ? items.filter((p) => p.kind === currentKind) : items;
  return (
    <div className="profile-public profile-products" ref={pageRef}>
      {!onSelect && fleet && <ShuttleTargets fleet={fleet} />}
      <Heading section="works" dotRef={dotRef}>
        {!onSelect && <ProductSceneLinks />}
      </Heading>

      {kinds.length > 1 && (
        <nav className="ev-showcase-filters" aria-label={t('siteNav.works')}>
          <button type="button" className={currentKind ? undefined : 'is-on'} onClick={() => setKindFilter('')}>
            {t('common.all')} <em>{items.length}</em>
          </button>
          {kinds.map(([k, count]) => (
            <button
              key={k}
              type="button"
              className={currentKind === k ? 'is-on' : undefined}
              onClick={() => setKindFilter(currentKind === k ? '' : k)}
            >
              {t(`profile.kinds.${k}`)} <em>{count}</em>
            </button>
          ))}
        </nav>
      )}

      {shown.length > 0 && (
        <div className="profile-public-list">
          {shown.map((p, idx) => (
            <article id={`product-${p.id}`} key={p.id}>
              <span className="ev-item-num" aria-hidden="true">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <div className="ev-item-main">
                <small>
                  {t(`profile.kinds.${p.kind}`)}
                  {p.published === false && ` · ${t('profile.draftOnly')}`}
                </small>
                <h2>
                  {onSelect ? (
                    <button type="button" onClick={() => onSelect(p.id)}>
                      <span>{p.name}</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  ) : (
                    <LocaleLink to={`/products/${p.id}`}>
                      <span>{p.name}</span>
                      <span aria-hidden="true">→</span>
                    </LocaleLink>
                  )}
                </h2>
                {p.summary && <p>{p.summary}</p>}
              </div>
            </article>
          ))}
        </div>
      )}

      {!items.length && empty}
    </div>
  );
}

export function ProductsPage() {
  const { t } = useTranslation();
  const { data, error } = useQuery(productsQuery);
  return error ? (
    <div className="profile-public">
      <p role="alert">{t('profile.loadError')}</p>
    </div>
  ) : (
    <ProductsView items={data ?? []} empty={data && <OwnerFillHint page="products" />} />
  );
}

export function ProductPresentation({
  product,
  children,
  back,
}: {
  product: PublicProduct;
  children?: ReactNode;
  back?: ReactNode;
}) {
  const { t } = useTranslation();
  const { world, fleet, closeUp, setCloseUp } = useWorldScene();
  const flight = !back && fleet?.current.id === product.id ? fleet : undefined;
  const inScene =
    !back && world?.resource.reference.kind === 'product' && (world.resource.reference.id === product.id || !!flight);
  const pageRef = useRef<HTMLElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  useRealmTransition(pageRef, dotRef, !back);

  return (
    <article
      className={`profile-public product-detail${inScene ? ' scene-product' : ''}`}
      data-close-up={(inScene && closeUp) || undefined}
      ref={pageRef}
    >
      {flight && <ShuttleTargets fleet={flight} detailId={product.id} />}
      {inScene ? (
        <BackToWorld />
      ) : (
        (back ?? (
          <LocaleLink className="ev-back-link" to="/products">
            ← {t('profile.allProducts')}
          </LocaleLink>
        ))
      )}
      <header className="profile-page-head">
        {!inScene && <BackToWorld />}
        <p className="ev-realm-kicker">
          <span className="ev-realm-dot" ref={dotRef} aria-hidden="true" />
          <span>
            {inScene && `${t(`worlds.celestial.${world.id}`)} · `}
            {t(`profile.kinds.${product.kind}`)}
          </span>
        </p>
        <div className="profile-page-titles">
          <h1>{product.name}</h1>
        </div>
        {product.summary && <p>{product.summary}</p>}
        {flight && inScene && arrivalScene(world) === 'comet' && (
          <button type="button" className="scene-focus" aria-pressed={closeUp} onClick={() => setCloseUp(!closeUp)}>
            {closeUp ? <MoveDiagonal size={16} aria-hidden /> : <Focus size={16} aria-hidden />}
            {t(closeUp ? 'worlds.wideView' : 'worlds.approach')}
          </button>
        )}
        {flight && <CometFormationNav fleet={flight} />}
      </header>

      {children}

      {product.links.length > 0 && (
        <ul className="profile-links">
          {product.links.map((link, i) => (
            // eslint-disable-next-line @eslint-react/no-array-index-key -- links are ordered and have no separate ID
            <li key={i}>
              <a href={link.url} target="_blank" rel="noopener noreferrer">
                <span>{link.label}</span>
                <ExternalLink size={13} aria-hidden />
              </a>
            </li>
          ))}
        </ul>
      )}

      {product.related.length > 0 && (
        <section className="ev-related-docs">
          <h2>{t('profile.relatedDocuments')}</h2>
          <ul>
            {product.related.map((doc) => (
              <li key={doc.id}>
                <LocaleLink to={`/blog/${doc.id}`}>{doc.title} →</LocaleLink>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

export function LibraryView({
  items,
  empty,
  preview = false,
}: {
  items: LibraryItem[];
  empty?: ReactNode;
  preview?: boolean;
}) {
  const { t } = useTranslation();
  const [kindFilter, setKindFilter] = useState<string>('');
  const pageRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  useRealmTransition(pageRef, dotRef, !preview);

  const kinds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);
    return [...counts.entries()];
  }, [items]);

  // A withdrawn last item can also retire the active kind between visits.
  const currentKind = kinds.some(([kind]) => kind === kindFilter) ? kindFilter : '';
  const shown = currentKind ? items.filter((item) => item.kind === currentKind) : items;

  return (
    <div className="profile-public profile-library" ref={pageRef}>
      <Heading section="setup" dotRef={dotRef} />
      {!preview && <WalkControl scene="saturn-orbit" place="saturn" />}

      {kinds.length > 1 && (
        <nav className="ev-showcase-filters" aria-label={t('siteNav.setup')}>
          <button type="button" className={currentKind ? undefined : 'is-on'} onClick={() => setKindFilter('')}>
            {t('common.all')} <em>{items.length}</em>
          </button>
          {kinds.map(([k, count]) => (
            <button
              key={k}
              type="button"
              className={currentKind === k ? 'is-on' : undefined}
              onClick={() => setKindFilter(currentKind === k ? '' : k)}
            >
              {t(`profile.kinds.${k}`)} <em>{count}</em>
            </button>
          ))}
        </nav>
      )}

      {shown.length > 0 && (
        <div className="profile-public-list">
          {shown.map((item, idx) => (
            <article key={item.id} id={`resource-${item.id}`}>
              <span className="ev-item-num" aria-hidden="true">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <div className="ev-item-main">
                <small>
                  {[
                    t(`profile.kinds.${item.kind}`),
                    item.author,
                    preview && !item.published ? t('profile.draftOnly') : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                <h2>
                  {/^https?:\/\//i.test(item.url) ? (
                    <a href={item.url} target="_blank" rel="noopener noreferrer">
                      <span>{item.title}</span>
                      <ExternalLink size={15} aria-hidden />
                    </a>
                  ) : (
                    item.title
                  )}
                </h2>
                {item.note && <p>{item.note}</p>}
              </div>
            </article>
          ))}
        </div>
      )}

      {!items.length && (
        <>
          <div className="ev-showcase-empty">
            <EvermeCompanion pose="gather" state="idle" material="mist" size={56} decorative />
            <div className="ev-showcase-empty-copy">
              <b>{t('worlds.libraryTitle')}</b>
              <p>{t('worlds.libraryEmpty')}</p>
              {!preview && (
                <nav className="shelf-links" aria-label={t('worlds.voyage.along')}>
                  <LocaleLink to={landscapeHref('blackhole')}>
                    {t('worlds.places.blackhole')} <ArrowUpRight size={14} aria-hidden />
                  </LocaleLink>
                  <LocaleLink to={landscapeHref('saturn')}>
                    {t('worlds.places.saturn')} <ArrowUpRight size={14} aria-hidden />
                  </LocaleLink>
                </nav>
              )}
            </div>
          </div>
          {empty}
        </>
      )}
    </div>
  );
}

export function LibraryPage() {
  const { t } = useTranslation();
  const { data, error } = useQuery(libraryQuery);
  return error ? (
    <div className="profile-public">
      <p role="alert">{t('profile.loadError')}</p>
    </div>
  ) : (
    <LibraryView items={data ?? []} empty={data && <OwnerFillHint page="library" />} />
  );
}
