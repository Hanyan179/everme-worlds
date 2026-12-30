import { queryOptions } from '@tanstack/react-query';
import type {
  DailyContent,
  DailyCorrection,
  DailyIndex,
  DailyPreview,
  DailyReview,
  DailySubmission,
} from '@everme/api-types';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';

const base = '/api/admin/daily-reviews';
const key = ['admin', 'daily-reviews'] as const;
export class ReviewFailure extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

async function request<T>(
  path: string,
  signal?: AbortSignal,
  input?: DailySubmission | DailyCorrection,
  method = 'POST',
): Promise<T> {
  const response = await fetch(base + path, {
    method: input ? method : 'GET',
    signal,
    cache: 'no-store',
    redirect: 'error',
    headers: input ? jsonAuthHeaders() : authHeaders(),
    body: input ? JSON.stringify(input) : undefined,
  });
  const result: unknown = await response.json().catch(() => null);
  if (!response.ok || !result || typeof result !== 'object') {
    const code = result && typeof result === 'object' && 'code' in result ? result.code : null;
    throw new ReviewFailure(typeof code === 'string' ? code : 'failed');
  }
  return result as T;
}

export const dailyIndexQuery = queryOptions({
  queryKey: key,
  queryFn: ({ signal }) => request<DailyIndex>('', signal),
  gcTime: 0,
  retry: false,
  // Only refresh the date index while the page is visible. Never fetch
  // external conversations or store an in-progress paste in the query cache.
  refetchInterval: 60_000,
});

export const dailyReviewQuery = (day: string, revision?: number) =>
  queryOptions({
    queryKey: [...key, day, revision ?? 'current'],
    queryFn: ({ signal }) =>
      request<DailyReview>('/' + encodeURIComponent(day) + (revision ? '?revision=' + revision : ''), signal),
    gcTime: 0,
    retry: false,
  });

export const previewReview = (text: string) => request<DailyPreview>('/preview', undefined, { text });
export const importReview = (text: string, plan: DailyPreview, reviewed?: DailyContent) =>
  request<DailyReview>('/import', undefined, { text, expectedRevision: plan.expectedRevision, reviewed });
export const correctReview = (day: string, input: DailyCorrection) =>
  request<DailyReview>('/' + encodeURIComponent(day), undefined, input, 'PUT');

export async function verifyReview(saved: DailyReview) {
  const current = await request<DailyReview>('/' + encodeURIComponent(saved.stamp.day));
  if (
    current.stamp.day !== saved.stamp.day ||
    current.stamp.revision !== saved.stamp.revision ||
    current.stamp.sourceVersion !== saved.stamp.sourceVersion ||
    JSON.stringify(current.content) !== JSON.stringify(saved.content)
  )
    throw new ReviewFailure('stale');
  return current;
}
