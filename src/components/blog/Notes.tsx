import { BackToWorld } from '@/components/worlds/SceneNavigation';
// Everme 文档目录 —— 书房案头册目（悬浮于夜色书房左侧，悬停条目录台灯微亮）
import ContentOriginBadge from '@/components/common/ContentOriginBadge';
import { AlignLeft, List } from 'lucide-react';
import { useSectionCopy, useSiteConfig } from '@/data/siteConfig';
import { openingLines } from '@/lib/landscapeCollection';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { PostListItem } from '@everme/api-types';
import { blogCategoriesQueryOptions, documentFilters, documentPages } from '@/data/blogList';
import { useLocale } from '@/hooks/useLocale';
import { LocaleLink } from '@/i18n/locale-link';
import { groupPostsByYear } from '@/lib/blogFilter';
import { splitTitle } from '@/lib/blogReading';
import { categoryTree } from '@/lib/categoryTree';
import { useCategoryLabel, useTagLabel } from '@/lib/categoryLabel';
import { postPath } from '@/lib/postPath';
import { articleDisplayDate } from '@/lib/serverDate';
import { pulseStudyLamp, setStudyBook, setStudyHover } from '@/store/evermeStage';
import { rememberVisit, visitId } from '@/store/landscapeWalk';
import { ArchiveTurn } from './ArchiveTurn';
import './Notes.css';

// Use only the public listing. No full document fetches, AI requests or
// rendered markup when a reader scans the catalogue.
function previewText(post: PostListItem) {
  const text = (post.excerpt || post.content_preview || '').trim();
  if (!text || /^(?:<|```|~~~|import |export |---\s*$)/m.test(text.split('\n\n', 1)[0])) return '';
  const line = openingLines(text).replaceAll('`', '').replace(/\s+/g, ' ');
  return line === post.title.trim() ? '' : line;
}

// Scroll restoration needs the same row heights on Back. Keep only the
// display mode in memory, scoped to the catalogue's history entry.
const expandedLists = new Map<string, boolean>();

function Notes() {
  const sectionCopy = useSectionCopy('notes');
  const site = useSiteConfig();
  const byline = site.author.trim() || site.name;
  const [expanded, setExpanded] = useState(() => expandedLists.has(visitId('documents')));
  const { t } = useTranslation();
  const locale = useLocale();
  const categoryLabel = useCategoryLabel();
  const tagLabel = useTagLabel();
  const { data: categories = [] } = useQuery(blogCategoriesQueryOptions(locale));
  const search = useRouterState({ select: (s) => s.location.search });
  const { category, tag } = documentFilters(search);
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const setFilter = (key: 'category' | 'tag', value: string) => {
    void navigate({
      to: '.',
      replace: true,
      resetScroll: false,
      search: (old) => {
        const next: Record<string, unknown> = { ...old };
        if (value) next[key] = value;
        else delete next[key];
        return next;
      },
    });
  };
  const all = useInfiniteQuery(documentPages(locale));
  const filtered = useInfiniteQuery({ ...documentPages(locale, category, tag), enabled: !!(category || tag) });
  const feed = category || tag ? filtered : all;
  const total = all.data?.pages.at(-1)?.pagination.total;
  const year = all.data?.pages[0]?.posts[0]?.created_at?.slice(0, 4) ?? '';

  const tree = useMemo(() => categoryTree(categories), [categories]);
  const posts = useMemo(() => {
    const merged = new Map<number, PostListItem>();
    for (const page of feed.data?.pages ?? []) for (const post of page.posts) merged.set(post.id, post);
    return Array.from(merged.values());
  }, [feed.data]);
  const summaries = useMemo(() => new Map(posts.map((post) => [post.id, previewText(post)])), [posts]);
  const remaining = Math.max(0, (feed.data?.pages.at(-1)?.pagination.total ?? 0) - posts.length);
  const groups = useMemo(() => groupPostsByYear(posts), [posts]);
  const label = sectionCopy.title;
  const latin = 'Documents';
  const minutes = (p: PostListItem) => {
    const n = (p as Partial<PostListItem>).read_minutes;
    return n ? t('blog.minutes', { count: n }) : '';
  };

  const catalogBook = useMemo(
    () => ({
      mode: 'catalog' as const,
      author: byline,
      coverTitle: label,
      coverDate: year,
      spreads: [
        {
          title: label,
          subtitle: latin,
          meta: total === undefined ? '' : String(total),
          body: sectionCopy.summary ?? t('blog.subtitle'),
          pageLabel: '01',
        },
      ],
      pageIndex: 0,
      cornerPeek: 0,
    }),
    [label, latin, byline, total, year, sectionCopy.summary, t],
  );

  useEffect(() => {
    rememberVisit(expandedLists, visitId('documents'), expanded ? true : null);
  }, [expanded, category, tag]);

  useEffect(() => {
    setStudyHover(null);
    setStudyBook(catalogBook);
  }, [catalogBook, category, tag]);

  useEffect(
    () => () => {
      setStudyHover(null);
      setStudyBook(null);
    },
    [],
  );

  return (
    <div className="nt is-in" ref={rootRef}>
      <div className="nt-in">
        <header className="nt-head nt-shadow">
          <BackToWorld />
          <div className="nt-title">
            <h1>{label}</h1>
            {label.toLowerCase() !== latin.toLowerCase() && <span className="nt-latin">{latin}</span>}
          </div>
          <p>{sectionCopy.summary ?? t('blog.subtitle')}</p>
        </header>

        <div className="nt-filters nt-shadow">
          <ul className="nt-cats" aria-label={t('blog.sideCategories')}>
            <li>
              <button
                type="button"
                className={category ? undefined : 'is-on'}
                aria-pressed={!category}
                onClick={() => setFilter('category', '')}
              >
                {t('blog.all')} <em>{total}</em>
              </button>
            </li>
            {tree
              .filter(({ node }) => node.post_count > 0)
              .map(({ node: c, path }) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className={category === c.name ? 'is-on' : undefined}
                    aria-pressed={category === c.name}
                    onClick={() => setFilter('category', category === c.name ? '' : c.name)}
                  >
                    {path.map((part) => categoryLabel(part.name)).join(' / ')} <em>{c.post_count}</em>
                  </button>
                </li>
              ))}
          </ul>
          {tag && (
            <button type="button" className="nt-tag" onClick={() => setFilter('tag', '')}>
              # {tagLabel(tag)} <span aria-hidden="true">✕</span>
              <span className="sr-only">{t('blog.clearFilters')}</span>
            </button>
          )}
          {posts.some((p) => summaries.get(p.id)) && (
            <button
              type="button"
              className="nt-summaries"
              aria-pressed={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <List size={15} aria-hidden /> : <AlignLeft size={15} aria-hidden />}
              {t(expanded ? 'blog.hideSummaries' : 'blog.showSummaries')}
            </button>
          )}
        </div>

        {feed.isPending && <output className="nt-empty">{t('blog.loading')}</output>}
        {feed.isSuccess && !posts.length && (
          <p className="nt-empty">{category || tag ? t('blog.emptyFiltered') : t('blog.emptyNone')}</p>
        )}

        {groups.map((g, gi) => (
          <section key={g.year} className="nt-year" aria-label={String(g.year)}>
            <span className="nt-y nt-shadow" aria-hidden="true">
              {g.year}
            </span>
            <ul
              className="nt-list"
              onPointerLeave={(event) => {
                if (event.currentTarget.querySelector(':focus-visible')) return;
                setStudyHover(null);
                setStudyBook(catalogBook);
              }}
            >
              {g.posts.map((p, row) => {
                const title = splitTitle(p.title);
                const openSpread = (y: number) => {
                  setStudyHover(y / Math.max(1, window.innerHeight));
                  setStudyBook({
                    mode: 'catalog',
                    author: p.author?.trim() ? p.author.trim() : byline,
                    coverTitle: title.main,
                    coverDate: articleDisplayDate(p.created_at, true),
                    spreads: [
                      {
                        title: title.main,
                        subtitle: title.sub ?? '',
                        meta: [p.category ? categoryLabel(p.category) : '', minutes(p)].filter(Boolean).join(' · '),
                        body: summaries.get(p.id) ?? '',
                        pageLabel: articleDisplayDate(p.created_at, true),
                      },
                    ],
                    pageIndex: 0,
                    cornerPeek: 0.45,
                  });
                };
                return (
                  <li
                    key={p.id}
                    style={{ '--i': Math.min(row + gi, 7) } as React.CSSProperties}
                    onPointerEnter={(event) => openSpread(event.clientY)}
                  >
                    <time dateTime={p.created_at} className="nt-shadow" suppressHydrationWarning>
                      {articleDisplayDate(p.created_at, true)}
                    </time>
                    <LocaleLink
                      to={postPath(p)}
                      className="nt-shadow"
                      data-pt-source={`post:${p.id}`}
                      preload="intent"
                      onFocus={(event) => {
                        if (!event.currentTarget.matches(':focus-visible')) return;
                        const rect = event.currentTarget.getBoundingClientRect();
                        openSpread(rect.top + rect.height / 2);
                      }}
                      onBlur={() => {
                        setStudyHover(null);
                        setStudyBook(catalogBook);
                      }}
                      onClick={() => pulseStudyLamp(0.35)}
                    >
                      <b>{title.main}</b>
                      {title.sub && <span className="nt-sub">{title.sub}</span>}
                    </LocaleLink>
                    <span className="nt-meta nt-shadow">
                      {p.content_origin && (
                        <ContentOriginBadge
                          origin={p.content_origin}
                          label={t(`contentOrigin.${p.content_origin.platform}`)}
                        />
                      )}
                      {[p.category ? categoryLabel(p.category) : '', minutes(p)].filter(Boolean).join(' · ')}
                    </span>
                    {expanded && summaries.get(p.id) && <p className="nt-preview nt-shadow">{summaries.get(p.id)}</p>}
                  </li>
                );
              })}
            </ul>
          </section>
        ))}

        <ArchiveTurn
          feed={feed}
          className="nt-more"
          label={t('blog.more', { count: remaining })}
          focusNext={() =>
            rootRef.current?.querySelectorAll<HTMLAnchorElement>('.nt-list a[data-pt-source]')[posts.length]?.focus()
          }
        />
      </div>
    </div>
  );
}

export default Notes;
