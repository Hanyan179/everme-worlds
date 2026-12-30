import { BackToWorld } from '@/components/worlds/SceneNavigation';
import { useSectionCopy } from '@/data/siteConfig';
import { useMemo, useRef } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useRouterState } from '@tanstack/react-router';
import { blogCategoriesQueryOptions, blogTagsQueryOptions } from '@/data/blogList';
import { useLocale, useLocaleNavigate } from '@/hooks/useLocale';
import { useCategoryLabel, useTagLabel } from '@/lib/categoryLabel';
import { categoryTree } from '@/lib/categoryTree';
import { filteredThoughtsQueryOptions, thinkingPath, thinkingSearch, thoughtCount } from '@/data/thinkingData';
import { articleDisplayDate } from '@/lib/serverDate';
import { thoughtLine } from '@/lib/thoughtRef';
import { LocaleLink } from '@/i18n/locale-link';
import type { Thought } from '@/types/thought';
import { MomentPool } from './MomentPool';
import { ArchiveTurn } from './ArchiveTurn';
import MomentPost from './MomentPost';
import './Moments.css';

const FULL = 16;

function Thinking() {
  const sectionCopy = useSectionCopy('moments');
  const { t } = useTranslation();
  const locale = useLocale();
  const navigate = useLocaleNavigate();
  const categoryLabel = useCategoryLabel();
  const tagLabel = useTagLabel();
  const { data: categories = [] } = useQuery(blogCategoriesQueryOptions(locale));
  const { data: tags = [] } = useQuery(blogTagsQueryOptions(locale));
  const search = useRouterState({ select: (s) => s.location.search });
  const { category = '', tag = '', month = '' } = thinkingSearch(search);
  const feed = useInfiniteQuery(filteredThoughtsQueryOptions(category, tag, month));
  const thoughts = useMemo(() => {
    const items = new Map<number, Thought>();
    for (const page of feed.data?.pages ?? []) for (const thought of page.thoughts) items.set(thought.id, thought);
    return Array.from(items.values());
  }, [feed.data]);
  const first = feed.data?.pages[0];
  const months = first?.months?.filter((item) => item.month) ?? [];
  const total = thoughtCount(first, month) ?? thoughts.length;
  const otherMonths = months.length > 5 || (!!month && !months.some((item) => item.month === month));
  const recentMonths = months.slice(0, otherMonths ? 4 : 5);
  const remaining = Math.max(0, total - thoughts.length);
  const branches = categoryTree(categories).filter(({ node }) => node.thought_count > 0);
  const usedTags = tags.filter((item) => item.thought_count > 0);
  const full = thoughts.slice(0, FULL);
  const older = thoughts.slice(FULL);

  const olderRef = useRef<HTMLOListElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  return (
    <div className="mo">
      <div className="mo-in mo-journal">
        <header className="mo-head">
          <BackToWorld />
          <div className="mo-title">
            <h1>{sectionCopy.title}</h1>
            {t('thinking.label') && <span className="mo-label">{t('thinking.label')}</span>}
            <a className="mo-rss" href="/api/thoughts/rss" target="_blank" rel="noopener noreferrer">
              RSS
            </a>
          </div>
          <p>{sectionCopy.summary ?? t('thinking.subtitle')}</p>
          {(months.length > 1 || month) && (
            <nav
              className="mo-months"
              data-many={months.length >= 4 || undefined}
              aria-label={t('thinking.byMonth')}
            >
              <LocaleLink to={thinkingPath(category, tag)} aria-current={!month ? 'page' : undefined}>
                {t('blog.all')} <small>{thoughtCount(first)}</small>
              </LocaleLink>
              {recentMonths.map(({ month: date, count }) => (
                <LocaleLink
                  key={date}
                  to={thinkingPath(category, tag, date)}
                  aria-current={date === month ? 'page' : undefined}
                >
                  {date.replace('-', '.')} <small>{count}</small>
                </LocaleLink>
              ))}
              {otherMonths && (
                <select
                  aria-label={t('thinking.byMonth')}
                  value={month}
                  onChange={(event) => void navigate(thinkingPath(category, tag, event.target.value))}
                >
                  <option value="">{t('thinking.byMonth')}</option>
                  {month && !months.some((item) => item.month === month) && <option value={month}>{month} · 0</option>}
                  {months.map(({ month: date, count }) => (
                    <option key={date} value={date}>
                      {date.replace('-', '.')} · {count}
                    </option>
                  ))}
                </select>
              )}
            </nav>
          )}
          {(branches.length > 0 || category) && (
            <nav className="mo-filters" aria-label={t('blog.sideCategories')}>
              <LocaleLink to={thinkingPath(null, tag, month)} aria-current={!category ? 'true' : undefined}>
                {t('blog.all')}
              </LocaleLink>
              {branches.map(({ node, path }) => (
                <LocaleLink
                  key={node.id}
                  to={thinkingPath(node.name, tag, month)}
                  aria-current={category === node.name ? 'true' : undefined}
                >
                  {path.map((part) => categoryLabel(part.name)).join(' / ')}
                </LocaleLink>
              ))}
            </nav>
          )}
          {(usedTags.length > 0 || tag) && (
            <nav className="mo-filters" aria-label={t('blog.sideTags')}>
              {tag && <LocaleLink to={thinkingPath(category, undefined, month)}>{t('blog.all')}</LocaleLink>}
              {usedTags.map((item) => (
                <LocaleLink
                  key={item.id}
                  to={thinkingPath(category, tag === item.name ? undefined : item.name, month)}
                  aria-current={tag === item.name ? 'true' : undefined}
                >
                  #{tagLabel(item.name)}
                </LocaleLink>
              ))}
            </nav>
          )}
        </header>

        <MomentPool thoughts={thoughts} total={total} list={listRef} />
        <div className="mo-entries" ref={listRef}>
          {feed.isPending && <output className="mo-end">{t('common.loading')}</output>}
          {full.length > 0 && (
            <ol className="mo-list">
              {full.map((th, i) => (
                <li key={th.id} data-moment={th.id} className={i === 0 ? 'mo-post is-first' : 'mo-post'}>
                  <MomentPost th={th} />
                </li>
              ))}
            </ol>
          )}

          {older.length > 0 && (
            <ol ref={olderRef} className="mo-ghosts" aria-label={t('thinking.older')}>
              {older.map((th) => (
                <li key={th.id} data-moment={th.id} className="mo-ghost">
                  <LocaleLink to={`/thinking/${th.id}`} state={{ fromMoments: true }}>
                    <span className="mo-ghost-card">
                      <time dateTime={th.created_at} suppressHydrationWarning>
                        {articleDisplayDate(th.created_at)}
                      </time>
                      <span>{th.content.trim() || thoughtLine(th) || t('thinking.noteType')}</span>
                    </span>
                  </LocaleLink>
                </li>
              ))}
            </ol>
          )}

          <ArchiveTurn
            feed={feed}
            className="mo-more"
            label={t('thinking.more', { count: remaining })}
            focusNext={() => {
              if (!thoughts.length) listRef.current?.querySelector<HTMLAnchorElement>('a')?.focus();
              else olderRef.current?.querySelectorAll<HTMLAnchorElement>('a')[older.length]?.focus();
            }}
          />
          {feed.isSuccess && !feed.hasNextPage && (
            <p className="mo-end">{thoughts.length ? t('thinking.ending') : t('thinking.empty')}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default Thinking;
