import { infiniteQueryOptions } from '@tanstack/react-query';
import type { ThoughtFeed } from '@everme/api-types';
import { apiUrl } from '@/lib/api';

// 首屏、导航和地球共享同一份月索引。后续翻页按时间和编号定位，新增一条不会挤掉上一页的末项。
export const filteredThoughtsQueryOptions = (category = '', tag = '', month = '') =>
  infiniteQueryOptions({
    queryKey: category || tag || month ? ['thoughts', 'list', category, tag, month] : ['thoughts', 'list'],
    initialPageParam: '',
    queryFn: async ({ pageParam, signal }): Promise<ThoughtFeed> => {
      const params = new URLSearchParams({ limit: '20' });
      if (pageParam) params.set('cursor', pageParam);
      else params.set('include_months', 'true');
      if (category) params.set('category', category);
      if (tag) params.set('tag', tag);
      if (month) params.set('month', month);
      const res = await fetch(apiUrl(`/api/thoughts/feed?${params}`), { signal });
      if (!res.ok) throw new Error(`GET /api/thoughts/feed ${res.status}`);
      return (await res.json()) as ThoughtFeed;
    },
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    staleTime: 5 * 60 * 1000,
  });

export const thoughtsListQueryOptions = filteredThoughtsQueryOptions();

export function thoughtCount(first: ThoughtFeed | undefined, month = '') {
  return first?.months?.reduce((sum, entry) => sum + (!month || month === entry.month ? entry.count : 0), 0);
}

export function thinkingSearch(raw: Record<string, unknown>): { category?: string; tag?: string; month?: string } {
  const text = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : undefined);
  const month = typeof raw.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.month) ? raw.month : undefined;
  return { category: text(raw.category), tag: text(raw.tag), month };
}

export function thinkingPath(category?: string | null, tag?: string, month?: string) {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (tag) params.set('tag', tag);
  if (month) params.set('month', month);
  return params.size ? `/thinking?${params}` : '/thinking';
}
