// SPDX-License-Identifier: AGPL-3.0-only
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRouterState } from '@tanstack/react-router';
import { ArrowUpRight, ChevronLeft, ChevronRight, ChevronDown, Orbit, Clock3, Search, X } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { useLocale } from '@/hooks/useLocale';
import { LocaleLink } from '@/i18n/locale-link';
import { aboutContentQueryOptions } from '@/data/pageContent';
import { documentPages, olderDocumentsInMonth } from '@/data/blogList';
import { thoughtsListQueryOptions, filteredThoughtsQueryOptions } from '@/data/thinkingData';
import { useSiteConfig } from '@/data/siteConfig';
import { dailyIndexQuery } from '@/data/dailyReviews';
import { DailyLeaf } from './DailyLeaf';
import { useReadingPlan } from '@/data/readingPlan';
import { personalProjectQuery } from '@/data/projectRegister';
import { pickText } from '@/lib/i18nText';
import { journalDate } from '@/lib/homeJourney';
import { thoughtCard, thoughtLine } from '@/lib/thoughtRef';
import { openingLines } from '@/lib/landscapeCollection';
import { postPath } from '@/lib/postPath';
import { groupPeriods, monthPositions, type DatedMoment, type MemoryKind } from '@/lib/chronology';
import {
  reviewKey,
  periodFor,
  rememberPeriod,
  bindClock,
  readClock,
  frameRecollection,
  rememberMoment,
  momentFor,
} from '@/store/timeLens';
import { landscapeHref, roomHref, type CollectionEdition } from '@/lib/worlds';
import { rememberVisit, visitId } from '@/store/landscapeWalk';
import { guideTo } from '@/store/landscapeCollection';
import { focusKey } from '@/lib/scenicReading';
import type { ThoughtOut } from '@everme/api-types';
import './TimeLens.css';

function fromFeed(row: ThoughtOut): DatedMoment {
  const item = thoughtCard(row);
  const kind: MemoryKind =
    row.verb === 'listened' || item?.kind === 'track' || item?.kind === 'playlist'
      ? 'music'
      : row.verb === 'played' || row.verb === 'watched'
        ? 'play'
        : row.verb === 'read' || item?.kind === 'book'
          ? 'study'
          : 'thought';
  const text = row.content.trim();
  const candidate = item?.title.trim() ?? '';
  const placeholder = /^(?:图片|圖片|image|photo|画像|이미지)\s*\d+$/i;
  const line = openingLines(thoughtLine(row));
  const title = candidate && !placeholder.test(candidate) ? candidate : placeholder.test(line) ? '' : line;
  return {
    key: 'postcard/' + row.id,
    date: row.created_at,
    kind,
    title,
    text: text === title ? '' : text,
    href: '/thinking/' + row.id,
  };
}
function useDatedSources(edition: CollectionEdition, period: string, origin: 'saturn' | 'blackhole') {
  const locale = useLocale();
  const { disabled_pages } = useSiteConfig();
  const disabled = new Set<string>(disabled_pages);
  const { isOwner, loading: checking } = useAuth();
  const owner = edition === 'private' && isOwner && !checking;
  const daily = useQuery({ ...dailyIndexQuery, enabled: owner, select: (data) => data.days });
  const profile = useQuery({ ...aboutContentQueryOptions, enabled: !disabled.has('about'), staleTime: 0 });
  const documents = useInfiniteQuery({ ...documentPages(locale), enabled: !disabled.has('notes'), staleTime: 0 });
  const older = useQuery(
    olderDocumentsInMonth(
      locale,
      period,
      documents.isEnabled && documents.isSuccess ? documents.data.pages.at(-1) : undefined,
    ),
  );
  const feed = useInfiniteQuery({ ...thoughtsListQueryOptions, enabled: !disabled.has('moments'), staleTime: 0 });
  const month = useInfiniteQuery({
    ...filteredThoughtsQueryOptions('', '', period),
    enabled: !disabled.has('moments') && period.length === 7,
    staleTime: 0,
  });
  const plan = useReadingPlan(owner);
  const ids = owner
    ? (plan.data
        ?.items({ place: 'comet' })
        .flatMap(({ entry }) => (entry.reference.kind === 'product' ? [entry.reference.id] : [])) ?? [])
    : [];
  const projects = useQueries({ queries: ids.map((id) => personalProjectQuery(id)) });
  const index = useMemo(() => {
    const rows: DatedMoment[] = [];
    if (profile.isEnabled && profile.isSuccess) {
      profile.data.chapters
        .filter((row) => row.year !== 'NOW')
        .forEach((row, i) => {
          rows.push({
            date: row.year,
            kind: 'life',
            key: 'memory/' + i,
            title: pickText(row.title, locale) || pickText(row.subtitle, locale),
            text: pickText(row.line, locale),
            href: roomHref('/about?space=earth&via=' + origin + '#memory-' + i, edition),
          });
        });
    }
    if (documents.isEnabled && documents.isSuccess) {
      const posts = documents.data.pages.flatMap((page) => page.posts);
      if (older.isEnabled && older.isSuccess) posts.push(...older.data);
      for (const post of posts)
        rows.push({
          key: 'document/' + post.id,
          date: post.created_at,
          kind: 'writing',
          title: post.title,
          text: post.excerpt || openingLines(post.content_preview),
          href: postPath(post),
        });
    }
    if (feed.isEnabled && feed.isSuccess) for (const page of feed.data.pages) rows.push(...page.thoughts.map(fromFeed));
    if (month.isEnabled && month.isSuccess)
      for (const page of month.data.pages) rows.push(...page.thoughts.map(fromFeed));
    return rows;
  }, [
    profile.isEnabled,
    profile.data,
    profile.isSuccess,
    documents.isEnabled,
    documents.data,
    documents.isSuccess,
    older.isEnabled,
    older.data,
    older.isSuccess,
    feed.isEnabled,
    feed.data,
    feed.isSuccess,
    month.data,
    month.isEnabled,
    month.isSuccess,
    locale,
    edition,
    origin,
  ]);
  const moments = [...index];
  if (owner && daily.isSuccess)
    for (const stamp of daily.data) {
      moments.push({
        date: stamp.day,
        key: reviewKey(stamp.day),
        kind: 'review',
        title: '',
        text: '',
        reviewRevision: stamp.revision,
      });
    }
  if (owner)
    for (const q of projects) {
      if (!q.isSuccess) continue;
      const story = q.data;
      story.facts.events.forEach((event, i) => {
        if (!event.occurred.trim() || !event.fact.trim()) return;
        moments.push({
          key: 'work/' + story.id + '/' + i,
          kind: 'work',
          title: story.name,
          text: event.fact,
          date: event.occurred,
          work: story.id,
          href: landscapeHref('comet', 'private'),
        });
      });
    }
  const periods = groupPeriods(moments, feed.isEnabled && feed.isSuccess ? (feed.data.pages[0]?.months ?? []) : []);
  const available = [profile, documents, older, feed, month, daily].filter((q) => q.isEnabled);
  const failure =
    available.find((q) => q.isError) ?? projects.find((q) => q.isError) ?? (owner && plan.isError ? plan : null);
  const loading = available.some((q) => q.isPending) || projects.some((q) => q.isPending) || (owner && plan.isPending);
  return { periods, owner, failure, loading, documents, month };
}

// A visit can outlive another trip to the clock. Keep its public selection
// in this tab only. Private identifiers stay in the clearable owner clock.
const openSheets = new Map<
  string,
  {
    filter: MemoryKind | 'all';
    limit: number;
    top: number;
    search?: string;
    date?: string;
    entry?: string;
  }
>();
export function TimeLens({ edition, past }: { edition: CollectionEdition; past: boolean }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const query = useRouterState({
    select: (s) => {
      const value = (s.location.search as Record<string, unknown>).period;
      return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
    },
  });
  const replaying = useRouterState({
    select: (s) =>
      (past || edition === 'private') && new URLSearchParams(s.location.searchStr).get('replay') === 'moment',
  });
  const visit = visitId('sheet/' + edition + '/' + (past ? 'archive' : 'ring'));
  const [returning] = useState(() => openSheets.get(visit));
  const [choice, setChoice] = useState(
    () =>
      returning?.date ??
      (edition === 'public' && query && /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(query) ? query : (periodFor(edition) ?? '')),
  );
  const origin = past ? 'blackhole' : 'saturn';
  const { periods, owner, loading, failure, documents, month } = useDatedSources(edition, choice, origin);
  const selected = choice ? periods.findIndex((p) => p.date === choice) : 0;
  // Array.at(-1) would silently select the oldest remaining period.
  const current = selected < 0 ? undefined : periods.at(selected);
  const pinRef = useRef<HTMLButtonElement>(null);
  const readerRef = useRef<HTMLDialogElement>(null);
  const [replayingNow, setReplayingNow] = useState(false);
  const [openedReview, setOpenedReview] = useState('');
  const [pageKey, setPageKey] = useState(returning?.entry ?? '');
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const autoOpenedRef = useRef(false);
  const [filter, setFilter] = useState<MemoryKind | 'all'>(returning?.filter ?? 'all');
  const [limit, setLimit] = useState(returning?.limit ?? 12);
  const [search, setSearch] = useState(returning?.search ?? '');
  const date = current?.date;
  const caption = date ? journalDate(date, locale) : '';
  const rows = current?.rows ?? [];
  const phrase = search.trim().toLowerCase();
  // Search the whole loaded month before slicing it into reading pages.
  const filtered = rows.filter(
    (row) =>
      (filter === 'all' || row.kind === filter) &&
      (!phrase ||
        [row.date, journalDate(row.date, locale), row.title, row.text, t('worlds.era.' + row.kind)].some((part) =>
          part.toLowerCase().includes(phrase),
        )),
  );
  const searchable = !past && (rows.length > 12 || !!search);
  const available = Array.from(new Set(rows.map((row) => row.kind)));
  const bookmark = pageKey || momentFor(edition, date ?? '');
  const reel = past ? [...filtered].reverse() : filtered;
  const number = Math.max(
    0,
    reel.findIndex((row) => row.key === bookmark),
  );
  const page = reel.at(number);
  const length = reel.length;
  // Don't pull a private note out of its reader. A guest can see the
  // chosen event or the first authored title in the current period.
  const line =
    edition === 'public' && page && (bookmark === page.key || ['life', 'writing', 'work'].includes(page.kind))
      ? openingLines(page.title).replace(/\s+/g, ' ')
      : '';
  function turn(index: number) {
    const item = reel.at(index);
    if (!item || index < 0 || !date) return;
    setPageKey(item.key);
    setOpenedReview('');
    rememberMoment(edition, date, item.key);
    if (readerRef.current) readerRef.current.scrollTop = 0;
  }
  useEffect(() => {
    if (!replayingNow || !past || !length) return;
    return frameRecollection(number, length);
  }, [number, length, replayingNow, past]);
  // A ring event can hand one particular moment to the lens, keeping
  // its identity only in the tab. Wait until the visual crossing settles.
  useEffect(() => {
    if (
      (!replaying && !returning) ||
      autoOpenedRef.current ||
      !date ||
      !page ||
      loading ||
      !bookmark ||
      page.key !== bookmark
    )
      return;
    const root = document.documentElement;
    const openWhenLanded = () => {
      if (root.dataset.passage || !readerRef.current || autoOpenedRef.current) return;
      autoOpenedRef.current = true;
      readerRef.current.showModal();
      if (replaying && page.kind === 'review') {
        setOpenedReview(page.key);
        if (!past) {
          setFilter('review');
          setLimit(Math.max(12, number + 1));
        }
      }
      if (returning) {
        rememberMoment(edition, date, page.key);
        rememberVisit(openSheets, visit, null);
        readerRef.current.scrollTop = returning.top;
        readerRef.current
          .querySelector<HTMLAnchorElement>('article[data-marked] .era-actions a')
          ?.focus({ preventScroll: true });
      }
      setReplayingNow(past);
    };
    const observer = new MutationObserver(openWhenLanded);
    observer.observe(root, { attributes: true, attributeFilter: ['data-passage'] });
    const frame = requestAnimationFrame(openWhenLanded);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [replaying, date, page, number, loading, bookmark, returning, visit, past, edition]);
  // Follow the selected day if the month is taller than the dialog.
  // Never move the terrain or the page underneath the dialog.
  useEffect(() => {
    if (!openedReview || past) return;
    const book = readerRef.current;
    const item = book?.querySelector<HTMLElement>('article[data-marked]');
    if (!book?.open || !item) return;
    const top = item.getBoundingClientRect().top - book.getBoundingClientRect().top;
    if (top < 0 || top > book.clientHeight * 0.6) book.scrollTop += top - 24;
  }, [openedReview, past]);
  const choose = useCallback(
    (i: number) => {
      const entry = periods.at(i);
      if (!entry) return;
      rememberPeriod(edition, entry.date);
      setChoice(entry.date);
      setOpenedReview('');
      setSearch('');
      setPageKey('');
      setFilter('all');
      setLimit(12);
      if (readerRef.current) readerRef.current.scrollTop = 0;
    },
    [periods, edition],
  );
  // Only an unaddressed visit may default to the newest visible period.
  useEffect(() => {
    if (!date || loading || choice) return;
    const frame = requestAnimationFrame(() => {
      setChoice(date);
      rememberPeriod(edition, date);
    });
    return () => cancelAnimationFrame(frame);
  }, [date, choice, loading, edition]);
  // AuthProvider clears private bookmarks when the session changes. During
  // a transition to the desk the outgoing route can already see its public
  // search params, so edition changes must not erase the selected day.
  useLayoutEffect(() => {
    if (past || !periods.length || selected < 0) return;
    return bindClock(monthPositions(periods, selected), choose, (x, y, opacity) => {
      const pin = pinRef.current;
      if (!pin) return;
      const visible = opacity > 0.196 && x > 0.094 && x < 0.906 && y > 0.224 && y < 0.744;
      pin.hidden = !visible;
      if (!visible) return;
      pin.style.transform =
        'translate3d(' +
        (innerWidth * x).toFixed(1) +
        'px,' +
        (innerHeight * y).toFixed(1) +
        'px,0) translate(-50%,-50%)';
      pin.style.opacity = String(opacity);
    });
  }, [past, periods, selected, choose]);
  const link = (to: 'saturn' | 'blackhole') =>
    landscapeHref(to, edition) + (date && edition === 'public' ? '&period=' + date : '');
  const span = periods.length;
  const open = () => {
    if (!current) return;
    choose(selected);
    readerRef.current?.showModal();
    setReplayingNow(past);
  };
  const source = documents.isEnabled && documents.hasNextPage;
  const step = (n: number) => choose((selected + n + span) % span);
  const title = t('worlds.era.' + (past ? 'lookBack' : 'orbit'));
  if (!current)
    return (
      <div className="era-none" aria-live="polite">
        {failure ? (
          <button type="button" onClick={() => void failure.refetch()}>
            {t('worlds.retry')}
          </button>
        ) : loading ? (
          t('worlds.loading')
        ) : choice ? (
          <>
            <span>{t('worlds.era.missing', { date: journalDate(choice, locale) })}</span>
            {periods.length > 0 && (
              <button type="button" onClick={() => choose(0)}>
                {t('worlds.era.latest')}
              </button>
            )}
          </>
        ) : source ? (
          <button type="button" onClick={() => void documents.fetchNextPage()}>
            {t('worlds.voyage.older')}
          </button>
        ) : (
          t('worlds.era.empty')
        )}
      </div>
    );
  return (
    <>
      {!past && (
        <button
          type="button"
          className="era-pin"
          ref={pinRef}
          hidden
          aria-label={caption}
          aria-haspopup="dialog"
          onClick={(event) => {
            // The 44px touch target overlaps neighbours in a busy year.
            // Keyboard activation always belongs to the selected mark.
            const hit = event.detail ? readClock()?.hit?.(event.clientX, event.clientY) : undefined;
            if (hit !== undefined && hit !== selected && periods[hit]) choose(hit);
            else open();
          }}
        >
          <span>{caption}</span>
        </button>
      )}
      <div className="era-compass">
        {line && (
          <button type="button" key={page?.key} aria-haspopup="dialog" className="era-page-title" onClick={open}>
            {line}
          </button>
        )}
        <div className="era-turn">
          {span > 1 && (
            <button type="button" aria-label={t('worlds.era.past')} onClick={() => step(1)}>
              <ChevronLeft size={17} />
            </button>
          )}
          <label>
            <span>
              {caption}
              {span > 1 && <ChevronDown size={12} />}
            </span>
            <select value={selected} aria-label={title} onChange={(e) => choose(Number(e.target.value))}>
              {periods.map((p, i) => (
                <option key={p.date} value={i}>
                  {journalDate(p.date, locale)}　·　{p.total}
                </option>
              ))}
            </select>
          </label>
          {span > 1 && (
            <button type="button" aria-label={t('worlds.era.recent')} onClick={() => step(-1)}>
              <ChevronRight size={17} />
            </button>
          )}
        </div>
        <button type="button" className="era-glimpse" onClick={open} aria-haspopup="dialog">
          {past ? <Clock3 size={15} /> : <Orbit size={15} />}
          {t(past ? 'worlds.era.replay' : 'worlds.era.events', { count: current.total })}
        </button>
        <LocaleLink
          className="era-continue"
          to={link(past ? 'saturn' : 'blackhole')}
          onClick={() =>
            line && page ? rememberMoment(edition, current.date, page.key) : rememberPeriod(edition, current.date)
          }
        >
          {t(past ? 'worlds.era.back' : 'worlds.era.enter')}
          <ArrowUpRight size={14} />
        </LocaleLink>
      </div>
      <dialog
        className="era-book"
        ref={readerRef}
        aria-labelledby="era-date"
        data-replay={past || undefined}
        onClose={() => {
          setReplayingNow(false);
          setOpenedReview('');
          setSearch('');
          setFilter('all');
        }}
        onKeyDown={(e) => {
          if (!past || e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLInputElement) return;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            turn(number + (e.key === 'ArrowRight' ? 1 : -1));
          }
        }}
        onTouchStart={(e) => {
          const a = e.touches[0];
          touchRef.current =
            e.touches.length === 1 && e.target instanceof Element && !e.target.closest('a,input,button,.era-top')
              ? { x: a.clientX, y: a.clientY }
              : null;
        }}
        onTouchEnd={(e) => {
          if (!past || !touchRef.current || e.changedTouches.length !== 1) return;
          const dx = e.changedTouches[0].clientX - touchRef.current.x;
          const dy = e.changedTouches[0].clientY - touchRef.current.y;
          touchRef.current = null;
          if (Math.abs(dx) > 48 && Math.abs(dx) > 1.61 * Math.abs(dy)) turn(number + (dx < 0 ? 1 : -1));
        }}
        onPointerDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const b = event.currentTarget.getBoundingClientRect();
          if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom)
            readerRef.current?.close();
        }}
      >
        <header>
          <div>
            <small>{title}</small>
            <h2 id="era-date">{caption}</h2>
          </div>
          <button type="button" aria-label={t('worlds.walk.close')} onClick={() => readerRef.current?.close()}>
            <X size={18} />
          </button>
        </header>
        <div className="era-top">
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setLimit(12);
            }}
            aria-pressed={filter === 'all'}
          >
            {t('worlds.era.all')}
          </button>
          {available.map((kind) => (
            <button
              type="button"
              key={kind}
              aria-pressed={filter === kind}
              onClick={() => {
                setFilter(kind);
                setLimit(12);
              }}
            >
              {t('worlds.era.' + kind)}
            </button>
          ))}
        </div>
        {past && length > 1 && (
          <div className="era-strip">
            <button
              type="button"
              aria-label={t('worlds.era.before')}
              disabled={number === 0}
              onClick={() => turn(number - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <input
              type="range"
              aria-label={t('worlds.era.position')}
              min={1}
              max={length}
              value={number + 1}
              onChange={(e) => turn(e.currentTarget.valueAsNumber - 1)}
            />
            <span>
              {String(number + 1).padStart(2, '0')} / {length}
            </span>
            <button
              type="button"
              aria-label={t('worlds.era.after')}
              disabled={number + 1 === length}
              onClick={() => turn(number + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        )}
        {searchable && (
          <label className="era-search">
            <Search size={15} aria-hidden />
            <input
              type="search"
              value={search}
              autoComplete="off"
              spellCheck={false}
              aria-label={t('worlds.voyage.findMonth')}
              placeholder={t('worlds.voyage.findMonth')}
              onChange={(event) => {
                setSearch(event.currentTarget.value);
                setLimit(12);
              }}
            />
            <output aria-live="polite">{phrase ? filtered.length + ' / ' + rows.length : rows.length}</output>
          </label>
        )}
        {phrase && !filtered.length && <p className="era-no-match">{t('worlds.studio.none')}</p>}
        <div className="era-leaves" aria-live={past ? 'polite' : undefined}>
          {(past ? reel.slice(number, number + 1) : filtered.slice(0, limit)).map((entry) => (
            <article key={entry.key} data-marked={entry.key === bookmark || undefined}>
              <small>
                {journalDate(entry.date, locale)}
                <i />
                {t('worlds.era.' + entry.kind)}
              </small>
              {entry.title && <h3>{entry.title}</h3>}
              {entry.text && <p>{entry.text}</p>}
              {owner && entry.reviewRevision && entry.key === openedReview && (
                <DailyLeaf day={entry.date} revision={entry.reviewRevision} />
              )}
              <div className="era-actions">
                {owner && entry.reviewRevision && (
                  <button
                    type="button"
                    aria-expanded={entry.key === openedReview}
                    onClick={() => {
                      rememberMoment('private', current.date, entry.key);
                      setPageKey(entry.key);
                      setOpenedReview(entry.key === openedReview ? '' : entry.key);
                    }}
                  >
                    {t(entry.key === openedReview ? 'worlds.era.foldReview' : 'worlds.era.readReview')}
                  </button>
                )}
                {entry.href && (
                  <LocaleLink
                    state={{ fromScenery: true }}
                    to={
                      entry.work || entry.kind === 'life'
                        ? entry.href
                        : entry.href +
                          (entry.href.includes('?') ? '&' : '?') +
                          'via=' +
                          origin +
                          (owner ? '&edition=private' : '')
                    }
                    onClick={(event) => {
                      if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                      if (!entry.work && readerRef.current) {
                        rememberVisit(openSheets, visit, {
                          filter,
                          limit,
                          top: readerRef.current.scrollTop,
                          ...(owner ? {} : { search, date: current.date, entry: entry.key }),
                        });
                      }
                      rememberMoment(edition, current.date, entry.key);
                      if (owner && entry.work)
                        guideTo(focusKey({ place: 'comet' }, 'private'), 'product:' + entry.work);
                      readerRef.current?.close();
                    }}
                  >
                    {t(entry.work ? 'worlds.voyage.visitProject' : 'worlds.studio.read')}
                    <ArrowUpRight size={13} />
                  </LocaleLink>
                )}
                {!past && (
                  <LocaleLink
                    className="era-revisit"
                    to={link('blackhole') + '&replay=moment'}
                    onClick={() => {
                      rememberMoment(edition, current.date, entry.key);
                      readerRef.current?.close();
                    }}
                  >
                    <Clock3 size={14} aria-hidden />
                    {t('worlds.era.fromHere')}
                  </LocaleLink>
                )}
              </div>
            </article>
          ))}
        </div>
        {loading && <output>{t('worlds.loading')}</output>}
        {failure && (
          <button type="button" onClick={() => void failure.refetch()}>
            {t('worlds.retry')}
          </button>
        )}
        {!past && filtered.length > limit && (
          <button type="button" onClick={() => setLimit(limit + 12)}>
            {t('worlds.voyage.older')}
          </button>
        )}
        {month.isEnabled && month.hasNextPage && (
          <button type="button" disabled={month.isFetching} onClick={() => void month.fetchNextPage()}>
            {t('worlds.era.more')}
          </button>
        )}
        {source && (
          <button type="button" disabled={documents.isFetching} onClick={() => void documents.fetchNextPage()}>
            {t('worlds.era.earlier')}
          </button>
        )}
        <footer>
          {span > 1 && (
            <button type="button" onClick={() => step(1)}>
              <ChevronLeft size={16} />
              {t('worlds.era.past')}
            </button>
          )}
          <LocaleLink
            to={link(past ? 'saturn' : 'blackhole')}
            onClick={() => {
              rememberPeriod(edition, current.date);
              readerRef.current?.close();
            }}
          >
            {t(past ? 'worlds.era.back' : 'worlds.era.enter')}
            <ArrowUpRight size={15} />
          </LocaleLink>
        </footer>
      </dialog>
    </>
  );
}
