import { QueryClient } from '@tanstack/react-query';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import {
  filteredThoughtsQueryOptions,
  thinkingPath,
  thinkingSearch,
  thoughtCount,
  thoughtsListQueryOptions,
} from './thinkingData';

vi.mock('@/lib/api', () => ({ apiUrl: (path: string) => path }));
afterEach(() => vi.unstubAllGlobals());

it('keeps the day boundary in an opaque cursor and retains month, parent category and numeric tag', async () => {
  const client = new QueryClient();
  const cursors: (string | null)[] = [];
  const cursor = (id: number) => '2026-11-30 16:00:00|' + id;
  vi.stubGlobal('fetch', (url: string) => {
    const params = new URL(url, 'https://example.org').searchParams;
    expect(params.get('category')).toBe('山 & 水');
    expect(params.get('tag')).toBe('2026');
    expect(params.get('month')).toBe('2026-12');
    const boundary = params.get('cursor');
    const count = boundary ? Number(boundary.split('|')[1]) - 1 : 58;
    const limit = Number(params.get('limit'));
    expect(params.get('include_months')).toBe(boundary ? null : 'true');
    cursors.push(boundary);
    return Promise.resolve(
      Response.json({
        thoughts: Array.from({ length: Math.min(limit, count) }, (_, i) => ({ id: count - i })),
        next_cursor: count > limit ? cursor(count - limit + 1) : null,
        months: boundary
          ? undefined
          : [
              { month: '2026-12', count: 58 },
              { month: '2026-11', count: 3 },
            ],
      }),
    );
  });
  const { category, tag, month } = thinkingSearch({ category: '山 & 水', tag: 2026, month: '2026-12' });
  const options = filteredThoughtsQueryOptions(category, tag, month);
  const result = await client.fetchInfiniteQuery({ ...options, pages: 10, retry: false });
  expect(cursors).toEqual([null, cursor(39), cursor(19)]);
  expect(thoughtCount(result.pages[0])).toBe(61);
  expect(thoughtCount(result.pages[0], month)).toBe(58);
  expect(thoughtCount(result.pages[0], '2026-07')).toBe(0);
  expect(result.pages.flatMap((p) => p.thoughts).map((item) => item.id)).toEqual(
    Array.from({ length: 58 }, (_, i) => 58 - i),
  );
  expect(client.getQueryData(thoughtsListQueryOptions.queryKey)).toBeUndefined();
  expect(client.getQueryData(filteredThoughtsQueryOptions(category, tag).queryKey)).toBeUndefined();
  await client.invalidateQueries({ queryKey: thoughtsListQueryOptions.queryKey });
  expect(client.getQueryState(options.queryKey)?.isInvalidated).toBe(true);
  client.clear();
});

it('discards an invalid month and preserves a valid calendar link', () => {
  expect(thinkingSearch({ month: '2026-13' }).month).toBeUndefined();
  expect(thinkingPath(null, 'C++', '2026-08')).toBe('/thinking?tag=C%2B%2B&month=2026-08');
});
