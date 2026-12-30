import { queryOptions } from '@tanstack/react-query';
import type { ActivityPage, ContentReport } from '@everme/api-types';
import { authHeaders } from '@/lib/authToken';

export type ReportingDays = 7 | 30 | 90;
export const kinds = ['document', 'thought', 'comment', 'reaction', 'task', 'daily'] as const;
export type ActivityKind = (typeof kinds)[number];
export interface ActivitySearch {
  page?: number;
  days?: ReportingDays;
  kind?: ActivityKind;
  q?: string;
  day?: string;
}

async function get<T>(path: string, signal: AbortSignal) {
  const response = await fetch('/api/admin/reports/' + path, {
    headers: authHeaders(),
    signal,
    cache: 'no-store',
    redirect: 'error',
  });
  if (!response.ok) throw Error('Report unavailable');
  return response.json() as Promise<T>;
}

export const contentReport = (days: ReportingDays, owner: boolean) =>
  queryOptions({
    queryKey: ['admin', 'stats', 'content', owner, days],
    queryFn: ({ signal }) => get<ContentReport>('content?days=' + days, signal),
    gcTime: 0,
    retry: false,
    refetchInterval: 120_000,
  });
export function activityReport(filter: ActivitySearch, owner: boolean) {
  const params = new URLSearchParams();
  for (const [k, value] of Object.entries(filter)) {
    if (value != null && value !== '') params.set(k, String(value));
  }
  return queryOptions({
    queryKey: ['admin', 'stats', 'activity', owner, filter],
    queryFn: ({ signal }) => get<ActivityPage>('activity?' + params.toString(), signal),
    gcTime: 0,
    retry: false,
  });
}
