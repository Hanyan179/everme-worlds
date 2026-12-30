import { queryOptions } from '@tanstack/react-query';
import type {
  PairTaskSource,
  TaskInbox,
  TaskMessage,
  TaskReadState,
  TaskSource,
  UpdateTaskSource,
} from '@everme/api-types';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';

export type InboxFilter = 'all' | 'unread' | 'receipts';
export const inboxKey = ['admin', 'inbox'] as const;
const sources = '/api/admin/task-sources';
const inbox = '/api/admin/inbox';

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { headers: authHeaders(), signal, cache: 'no-store' });
  if (!response.ok) throw Error('Task read failed');
  return response.json() as Promise<T>;
}

export const taskSourcesQuery = queryOptions({
  queryKey: ['admin', 'task-sources'],
  queryFn: ({ signal }) => get<TaskSource[]>(sources, signal),
  retry: false,
  gcTime: 0,
});

export const inboxCounts = queryOptions({
  queryKey: [...inboxKey, 'counts'],
  queryFn: async ({ signal }) => (await get<TaskInbox>(inbox + '?counts_only=true&receipts=true', signal)).unread,
  staleTime: 15_000,
  refetchOnWindowFocus: false,
  refetchInterval: 30_000,
  retry: false,
  gcTime: 0,
});

export const inboxQuery = (filter: InboxFilter, page: number, receipt?: number) =>
  queryOptions({
    queryKey: [...inboxKey, filter, page, receipt],
    queryFn: ({ signal }) =>
      get<TaskInbox>(
        inbox +
          '?' +
          new URLSearchParams({
            page: String(page),
            ...(receipt ? { receipt_id: String(receipt) } : {}),
            unread: String(filter === 'unread'),
            receipts: String(filter === 'receipts'),
          }).toString(),
        signal,
      ),
    retry: false,
    gcTime: 0,
    refetchInterval: page === 1 ? 30_000 : false,
  });

export class TaskWriteError extends Error {
  constructor(readonly code: 'invalid' | 'conflict' | 'duplicate' | 'writeError') {
    super(code);
  }
}

async function write(path: string, method: 'POST' | 'PUT', body: PairTaskSource | TaskReadState | UpdateTaskSource) {
  const response = await fetch(path, {
    method,
    headers: jsonAuthHeaders(),
    body: JSON.stringify(body),
    redirect: 'error',
  });
  if (!response.ok) {
    if (response.status === 409) throw new TaskWriteError(method === 'POST' ? 'duplicate' : 'conflict');
    throw new TaskWriteError(response.status === 400 ? 'invalid' : 'writeError');
  }
  return response;
}

export async function pairSource(input: PairTaskSource) {
  return (await write(sources, 'POST', input)).json() as Promise<TaskSource>;
}
export async function changeSource(source: TaskSource, revoke: boolean) {
  await write(sources + '/' + encodeURIComponent(source.id), 'PUT', {
    revision: source.revision,
    revoke,
    includeSuccess: revoke ? source.includeSuccess : !source.includeSuccess,
  });
}
export async function changeReadState(item: TaskMessage) {
  await write(inbox + '/' + item.id, 'PUT', { revision: item.revision, read: !item.read });
}
