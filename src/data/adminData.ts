import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type {
  AnalyticsResponse,
  ReactionLogResponse,
  AdminTagRow,
  AdminThoughtPage,
  PublishThoughtBatch,
  ThoughtPublishResult,
  AdminCategoryRow,
  AdminUserRow,
  AdminUsersResponse,
  BookRow,
  BooksListResponse,
  BlacklistRow,
  BlacklistResponse,
  KeywordFilterRow,
  KeywordFiltersResponse,
  SubscribersResponse,
  SubscriberRow,
  AdminOverview,
  AdminStats,
  DocumentIndexPage,
  AdminCommentsResponse,
  AdminPostDetailResponse,
  AdminFriendsResponse,
  AdminPhotosResponse,
  AdminCollectionResponse,
} from '@everme/api-types';
import { apiUrl } from '@/lib/api';
import { publicationRequest, resourceError, type Confirm } from './resources';
import { authHeaders } from '@/lib/authToken';

// admin 管理頁的 TanStack Query 選項。全 behind auth（ClientOnly）——queryFn 用
// lib/authToken 的 authHeaders 帶 Authorization。列表讀進 query 快取，CRUD mutation
// 由各 manager invalidateQueries 重抓，消掉 useEffect+fetch 混用。全吃 specta 生成型別。
async function adminGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(apiUrl(path), { headers: authHeaders(), signal });
  if (!res.ok) throw new Error(`GET ${path} ${res.status}`);
  return (await res.json()) as T;
}

export const adminThoughtsKey = ['admin', 'thoughts', 'list'] as const;
export type AdminThoughtScope = 'draft' | 'published';

export const adminThoughtsListQueryOptions = (status: AdminThoughtScope, page: number, pageSize: number) =>
  queryOptions({
    queryKey: [...adminThoughtsKey, status, page, pageSize],
    queryFn: ({ signal }) =>
      adminGet<AdminThoughtPage>(
        `/api/admin/thoughts/page?status=${status}&page=${page}&page_size=${pageSize}`,
        signal,
      ),
    // Keep the pager mounted between pages, without carrying records across visibility scopes.
    placeholderData: (data, previous) =>
      previous?.queryKey[adminThoughtsKey.length] === status && data?.page_size === pageSize ? data : undefined,
    gcTime: 0,
  });

export const linkedThoughtRecordsQueryOptions = (keys: string[]) =>
  queryOptions({
    queryKey: [...adminThoughtsKey, 'linked-records', keys],
    queryFn: ({ signal }) =>
      adminGet<string[]>(
        `/api/admin/thoughts/linked-records?${new URLSearchParams({ keys: JSON.stringify(keys) })}`,
        signal,
      ),
    enabled: keys.length > 0,
    gcTime: 0,
  });

export async function publishThoughtSelection(body: PublishThoughtBatch, confirm: Confirm) {
  const res = await publicationRequest(apiUrl('/api/admin/thoughts/batch-publish'), 'POST', body, confirm);
  if (!res) return { kind: 'cancelled' as const };
  if (res.status === 409) {
    const conflict = (await res.clone().json()) as { conflicting_ids: number[] };
    if (!conflict.conflicting_ids) throw new Error(await resourceError(res));
    return { kind: 'changed' as const, ids: conflict.conflicting_ids };
  }
  if (!res.ok) throw new Error(String(res.status));
  return { kind: 'published' as const, result: (await res.json()) as ThoughtPublishResult };
}

/** The visitor filters and the two management lists depend on the same assignments. */
export function invalidateTaxonomyCounts(client: QueryClient) {
  return Promise.all(
    [['categories'], ['tags'], ['admin', 'categories'], ['admin', 'tags']].map((queryKey) =>
      client.invalidateQueries({ queryKey }),
    ),
  );
}

const STALE = 60 * 1000;

export const adminTagsQueryOptions = queryOptions({
  queryKey: ['admin', 'tags'],
  queryFn: () => adminGet<AdminTagRow[]>('/api/admin/tags'),
  staleTime: STALE,
});

export const adminCategoriesQueryOptions = queryOptions({
  queryKey: ['admin', 'categories'],
  queryFn: () => adminGet<AdminCategoryRow[]>('/api/admin/categories'),
  staleTime: STALE,
});

export const adminUsersQueryOptions = queryOptions({
  queryKey: ['admin', 'users'],
  queryFn: async (): Promise<AdminUserRow[]> => (await adminGet<AdminUsersResponse>('/api/admin/users')).users,
  staleTime: STALE,
});

export const adminBooksQueryOptions = queryOptions({
  queryKey: ['admin', 'books'],
  queryFn: async (): Promise<BookRow[]> => (await adminGet<BooksListResponse>('/api/books')).books,
  staleTime: STALE,
});

export const adminBlacklistQueryOptions = queryOptions({
  queryKey: ['admin', 'blacklist'],
  queryFn: async (): Promise<BlacklistRow[]> => (await adminGet<BlacklistResponse>('/api/admin/blacklist')).blacklist,
  staleTime: STALE,
});

export const adminKeywordFiltersQueryOptions = queryOptions({
  queryKey: ['admin', 'keyword-filters'],
  queryFn: async (): Promise<KeywordFilterRow[]> =>
    (await adminGet<KeywordFiltersResponse>('/api/admin/keyword-filters')).filters,
  staleTime: STALE,
});

// 分頁/篩選的用 factory（queryKey 帶參數 → 換頁自動 refetch）
export const adminSubscribersByStatusQueryOptions = (status: string) =>
  queryOptions({
    queryKey: ['admin', 'subscribers', status],
    queryFn: async (): Promise<SubscriberRow[]> =>
      (await adminGet<SubscribersResponse>(`/api/newsletter/subscribers?status=${status}&limit=100`)).subscribers,
    staleTime: STALE,
  });

export const adminOverviewQuery = (owner: boolean) =>
  queryOptions({
    queryKey: ['admin', 'stats', 'overview', owner],
    queryFn: ({ signal }) => adminGet<AdminOverview>('/api/admin/dashboard', signal),
    refetchInterval: owner ? 30_000 : false,
    gcTime: 0,
    retry: false,
  });

export const adminDocumentIndexQuery = (query: string) =>
  queryOptions({
    queryKey: ['admin', 'posts', 'index', query],
    queryFn: ({ signal }) => adminGet<DocumentIndexPage>(`/api/admin/post-index?${query}`, signal),
    gcTime: 0,
    retry: false,
  });

export const adminCommentsQueryOptions = (query: string) =>
  queryOptions({
    queryKey: ['admin', 'comments', query],
    queryFn: () => adminGet<AdminCommentsResponse>(`/api/admin/comments${query ? `?${query}` : ''}`),
    staleTime: 30 * 1000,
  });

/** 收藏：在看（含不公開的）、在聽、不公開清單 */
export const adminCollectionQueryOptions = queryOptions({
  queryKey: ['admin', 'collection'],
  queryFn: () => adminGet<AdminCollectionResponse>('/api/admin/collection'),
  staleTime: 30 * 1000,
});

/** 照片：manifest 疊上後台設定，含藏起來的（後台照片頁） */
export const adminPhotosQueryOptions = queryOptions({
  queryKey: ['admin', 'photos'],
  queryFn: () => adminGet<AdminPhotosResponse>('/api/admin/gallery/photos'),
  staleTime: 60 * 1000,
});

/** 友鏈：申請與朋友都在同一張表，前端照 status 分頁 */
export const adminFriendsQueryOptions = queryOptions({
  queryKey: ['admin', 'friends'],
  queryFn: () => adminGet<AdminFriendsResponse>('/api/admin/friends'),
  staleTime: 30 * 1000,
});

export type AnalyticsPeriod = 'today' | '3d' | '7d' | '30d' | '6mo';

/**
 * 流量（後端代理自架 Plausible）。Plausible 拒絕時後端回 502 帶 `error`（key 錯、site_id 錯），
 * 那句話要原樣顯示給站長看，所以不走 adminGet 那個只報狀態碼的錯誤。
 */
export const adminAnalyticsQueryOptions = (period: AnalyticsPeriod) =>
  queryOptions({
    queryKey: ['admin', 'analytics', period],
    queryFn: async () => {
      const res = await fetch(apiUrl(`/api/admin/analytics?period=${period}`), { headers: authHeaders() });
      const body = (await res.json().catch(() => ({}))) as AnalyticsResponse & { error?: string };
      if (!res.ok) throw new Error(body.error ?? `${res.status}`);
      return body;
    },
    staleTime: STALE,
    // 上游是別的服務，壞了重試也多半一樣壞；讓錯誤訊息早點出來
    retry: false,
  });

/** 最近收到的愛心與反應（後端 handlers/reaction_log.rs），與開始記錄之前的總數 */
export const adminReactionsQueryOptions = queryOptions({
  queryKey: ['admin', 'reactions'],
  queryFn: () => adminGet<ReactionLogResponse>('/api/admin/reactions?limit=50'),
  staleTime: STALE,
});

export const adminStatsQueryOptions = queryOptions({
  queryKey: ['admin', 'stats'],
  queryFn: () => adminGet<AdminStats>('/api/admin/stats'),
  staleTime: STALE,
});

// 巴哈姆特動畫瘋的 cookie／JWT 狀態（收藏頁「在看」的來源）。非 specta 端點 → 型別手寫。
export interface BahamutStatus {
  ok: boolean;
  missing: string[];
  jwtExpiresAt: string | null;
  daysLeft: number | null;
}
export const adminBahamutStatusQueryOptions = queryOptions({
  queryKey: ['admin', 'bahamut-status'],
  queryFn: () => adminGet<BahamutStatus>('/api/admin/bahamut/status'),
  staleTime: STALE,
});

export const adminPostDetailQueryOptions = (id: string | number) =>
  queryOptions({
    queryKey: ['admin', 'post-detail', String(id)],
    queryFn: () => adminGet<AdminPostDetailResponse>(`/api/admin/posts/${id}`),
    staleTime: 30 * 1000,
  });
