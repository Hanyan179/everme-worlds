import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import type { ReadingCard } from '@/lib/landscapeCollection';
import type { ThoughtOut } from '@everme/api-types';
import { useTranslation } from 'react-i18next';
import { useLocale } from '@/hooks/useLocale';
import { useSiteConfig } from '@/data/siteConfig';
import { placeQuery, worldsQuery } from '@/data/worlds';
import { libraryQuery } from '@/data/profilePages';
import { documentPages } from '@/data/blogList';
import { thoughtDetailQueryOptions } from '@/data/thoughtData';
import { thoughtsListQueryOptions, thinkingPath } from '@/data/thinkingData';
import { activityHeading, activityRooms, monthWindows, type MonthWindow } from '@/lib/sceneActivities';
import { articleDisplayDate } from '@/lib/serverDate';
import { aboutContentQueryOptions, type About } from '@/data/pageContent';
import { pickText } from '@/lib/i18nText';
import { postPath } from '@/lib/postPath';
import { cardKey, openingLines } from '@/lib/landscapeCollection';
import { isOrbitPlace } from '@/lib/worlds';
import type { ReadingRoom } from '@/lib/scenicReading';

export type VisitorCard = ReadingCard & {
  section?: string;
  month?: MonthWindow;
  label?: string;
  thought?: ThoughtOut;
  chapterRevision?: string;
};
// A chapter number is a location, not a durable content identifier.
// Never substitute a different chapter when a profile changes in transit.
// This key stays in the in-memory reader. The public link keeps its original fragment.
export function visitorKey(entry: VisitorCard) {
  if (entry.section?.startsWith('memory-')) {
    if (entry.chapterRevision) return entry.section + '@' + entry.chapterRevision;
    return JSON.stringify([entry.section, entry.label, entry.title, entry.summary]);
  }
  return entry.section ?? cardKey(entry);
}

// The path from the meadow and the cloud reader must agree on what
// warrants a stop. Keep the original journal positions behind the links.
export function futurePages(chapters: About['chapters'], locale: string) {
  return chapters
    .filter((c) => c.year !== 'NOW')
    .flatMap((c, i) => {
      if (c.year !== 'NEXT') return [];
      const title = pickText(c.title, locale).trim() || pickText(c.subtitle, locale).trim();
      const body = pickText(c.line, locale).trim();
      return title || body ? [{ section: 'memory-' + i, title: title || openingLines(body), body }] : [];
    });
}

// One public detail observer for both the small view and the paper.
// An automatic feed row already carries its published text, images and link.
export function useSceneMoment(card: VisitorCard | undefined) {
  const id = card?.reference.kind === 'thought' ? card.reference.id : null;
  const query = useQuery({
    ...thoughtDetailQueryOptions(String(id)),
    enabled: id !== null && !card?.thought,
    refetchOnMount: 'always',
    staleTime: 0,
    retry: false,
  });
  const loading = !card?.thought && (query.isPending || (!query.isFetchedAfterMount && query.isFetching));
  const item = card?.thought ?? query.data;
  const visible = (card?.thought !== undefined || !query.isError) && item?.status === 'published' && item.id === id;
  return { loading, item: visible ? item : undefined, retry: () => void query.refetch() };
}

/** A place with a published selection owns it. Otherwise the tour offers
 * different views of the already visible site navigation. None of these
 * indexes is built from, or joined to, the owner's curation. */
export function usePublicScenery({ place, look }: ReadingRoom, enabled = true) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { disabled_pages } = useSiteConfig();
  const forest = look === 'look-forest';
  const observer = look === 'look-stars';
  // A saved coast selection takes precedence at sea. Without one the
  // player and the dive share the same published listening entries.
  const dive = look === 'look-night-drift';
  const source = forest ? 'blackhole' : look === 'look-side-b' ? 'coast' : place;
  const live = useQuery({ ...placeQuery(source), enabled });
  const map = useQuery({ ...worldsQuery, enabled });
  const open =
    enabled && !map.isError && map.data?.some((w) => w.id === 'earth' && w.resource?.reference.kind === 'page');
  const index = open && live.isSuccess && (live.data.length === 0 || (!!look && !dive));
  const books = useQuery({
    ...libraryQuery,
    enabled: forest && !!index && !disabled_pages.includes('setup'),
    staleTime: 0,
  });
  const news = useInfiniteQuery({
    ...documentPages(locale),
    enabled: !!index && !disabled_pages.includes('notes') && (place === 'valley' || place === 'blackhole'),
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const browse =
    !!index &&
    !disabled_pages.includes('moments') &&
    ((place === 'prairie' && !look) || look === 'look-ink-flight' || place === 'coast' || look === 'look-side-b');
  const feed = useInfiniteQuery({
    ...thoughtsListQueryOptions,
    enabled: browse,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
  const profile = useQuery({
    ...aboutContentQueryOptions,
    enabled:
      !!index &&
      !disabled_pages.includes('about') &&
      ((place === 'alpine' && !look) || place === 'saturn' || look === 'look-daybreak'),
    staleTime: 0,
  });
  const more = place === 'blackhole' || forest ? news : browse ? feed : undefined;
  const next = more?.fetchNextPage;
  const count =
    more?.data?.pages.reduce((n, page) => n + ('posts' in page ? page.posts.length : page.thoughts.length), 0) ?? 0;
  useEffect(() => {
    if (index && next && more.isEnabled && more.hasNextPage && count < 100 && !more.isFetching && !more.isError)
      void next({ cancelRefetch: false });
  }, [next, more?.hasNextPage, more?.isEnabled, more?.isFetching, more?.isError, count, index]);
  const queries = [live, map, news, feed, profile, books];
  const failed = queries.find((q) => q.isEnabled && q.isError);
  // A title selected in another scene must be checked against this
  // visit's visible list before the title or the record can be shown.
  const confirming = queries.some((q) => q.isEnabled && !q.isFetchedAfterMount && !q.isError);
  const cards = useMemo<VisitorCard[]>(() => {
    if (!enabled || confirming || live.isError || !live.data) return [];
    const explicit = live.data;
    const lead =
      !map.isError && isOrbitPlace(place) && !look ? map.data?.find((w) => w.id === place)?.resource : undefined;
    if ((!look || observer || forest || dive) && (lead || explicit.length)) {
      if (lead && !explicit.some((x) => cardKey(x) === cardKey(lead))) return [lead, ...explicit];
      return dive ? [...new Map(explicit.map((row) => [cardKey(row), row])).values()] : explicit;
    }
    if (!index) return [];
    if (place === 'valley' || place === 'blackhole') {
      const rows = news.isEnabled && !news.isError ? (news.data?.pages.flatMap((p) => p.posts) ?? []) : [];
      const shelf = forest || place === 'blackhole';
      // The stream opens on the newest writing. The shelf holds the
      // rest of the public catalogue, without asserting a reading history.
      const docs = rows.slice(shelf ? 1 : 0, shelf ? 101 : 1).map((post): VisitorCard => ({
        reference: { kind: 'document', id: post.id },
        title: post.title,
        summary: post.excerpt || post.content_preview,
        url: postPath(post),
      }));
      if (!forest || !books.isEnabled || !books.isSuccess) return docs;
      return [
        ...books.data
          .filter((book) => book.published)
          .map((book): VisitorCard => ({
            reference: { kind: 'resource', id: book.id },
            title: book.title,
            summary: [book.author, book.note].filter(Boolean).join(' · '),
            url: book.url,
          })),
        ...docs,
      ];
    }
    if (browse && !feed.isError && feed.isEnabled) {
      const authored = new Set(explicit.map(cardKey));
      const activities = activityRooms(
        feed.data?.pages.flatMap((p) => p.thoughts.filter((row) => row.status === 'published')) ?? [],
      );
      function note(thought: ThoughtOut): VisitorCard {
        const date = articleDisplayDate(thought.created_at);
        return {
          reference: { kind: 'thought', id: thought.id },
          ...activityHeading(thought, date, t('worlds.voyage.contactEmail')),
          thought,
          url: '/thinking/' + thought.id,
        };
      }
      if (look === 'look-sea-rail') {
        const windows = monthWindows(feed.data?.pages[0]?.months ?? [], activities.all);
        const format = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' });
        return windows.map((month) => ({
          reference: { kind: 'thought' as const, id: month.rows[0].id },
          section: 'month/' + month.month,
          month,
          title: format.format(new Date(month.month + '-01T00:00:00Z')),
          label: t('worlds.voyage.months'),
          summary: t('worlds.voyage.dateDetail', { amount: month.count }),
          url: thinkingPath(undefined, undefined, month.month),
        }));
      }
      if (look === 'look-crosswind') return activities.leisure.map(note).filter((row) => !authored.has(cardKey(row)));
      if (look === 'look-night-drift' || look === 'look-side-b') {
        return activities.listening
          .map((entry) => {
            const row = note(entry);
            const media = entry.ref_type === 'media' ? entry.ref : undefined;
            const track = media?.kind === 'track' || media?.kind === 'playlist' ? media.title?.trim() : '';
            if (!track) return row;
            const artist = media?.creator?.trim();
            return { ...row, title: artist ? track + ' · ' + artist : track };
          })
          .filter((row) => !authored.has(cardKey(row)));
      }
      if (look === 'look-ink-flight') return activities.pages.map(note).filter((row) => !authored.has(cardKey(row)));
      if (place === 'coast')
        return activities.published
          .filter((row) => !!row.content.trim() || !!row.images?.length || row.verb === 'shared')
          .map(note);
      return activities.notes.map(note);
    }
    if (!profile.data || !profile.isEnabled || profile.isError) return [];
    const data = profile.data;
    const chapter = (section: string, label: string, title: string, summary: string): VisitorCard => ({
      chapterRevision: data.revision,
      section,
      label,
      title,
      summary,
      reference: { kind: 'page', id: 'about' },
      url: '/about?space=earth#' + section,
    });
    if (place === 'saturn' && (!look || observer))
      return data.skills.map((area, i) =>
        chapter('focus-' + i, t('worlds.voyage.interests'), pickText(area.label, locale), area.items.join(' · ')),
      );
    if (look === 'look-daybreak')
      return futurePages(data.chapters, locale).map(({ section, title, body }) =>
        chapter(section, t('worlds.voyage.futurePage'), title, body),
      );
    if (place === 'alpine' && !look) {
      const journal = data.chapters.filter((c) => c.year !== 'NOW');
      return journal.flatMap((c, i) => {
        if (c.year === 'NEXT') return [];
        const title = pickText(c.title, locale).trim() || pickText(c.subtitle, locale).trim();
        const line = pickText(c.line, locale).trim();
        return title || line ? [chapter('memory-' + i, c.year, title || c.year, line)] : [];
      });
    }
    return [];
  }, [
    forest,
    observer,
    books.isEnabled,
    books.isSuccess,
    books.data,
    live.data,
    dive,
    live.isError,
    map.data,
    map.isError,
    index,
    place,
    look,
    news.data,
    news.isError,
    news.isEnabled,
    feed.isEnabled,
    enabled,
    confirming,
    feed.data,
    feed.isError,
    profile.data,
    profile.isEnabled,
    profile.isError,
    browse,
    t,
    locale,
  ]);
  const indexName =
    dive && live.data?.length
      ? t('worlds.voyage.seaNotes')
      : browse && look === 'look-sea-rail'
        ? t('worlds.voyage.months')
        : browse && place === 'coast' && !look
          ? t('worlds.voyage.shares')
          : index && look === 'look-daybreak'
            ? t('worlds.voyage.futurePage')
            : undefined;
  const older =
    more?.hasNextPage && count >= 100 ? (place === 'blackhole' || forest ? '/blog' : '/thinking') : undefined;
  const pending =
    enabled &&
    !failed &&
    (confirming ||
      (!cards.length && !!index && !!more?.isEnabled && !!more.hasNextPage && count < 100 && !more.isError));
  // Hovering a route revalidates the shared world map. Removing the link
  // for that request would put a new link under the same pointer and
  // repeatedly preload it. The first map response still gates the visit,
  // and a changed binding takes effect as soon as that response arrives.
  const refreshing = [live, news, feed, profile, books].some((q) => q.isEnabled && q.isFetching);
  return { cards, failed, indexName, older, pending, refreshing };
}
