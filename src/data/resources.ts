import type {
  Action,
  Batch,
  RecordingEdit,
  ResourceDetail,
  ResourceItem,
  ResourcePage,
  Save,
  Version,
} from '@everme/api-types';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import { at } from '@/i18n/admin-i18n';
import type { ConfirmOptions } from '@/hooks/useConfirm';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';

export const resourceUrl = '/api/admin/resources';
export type Confirm = (options: ConfirmOptions) => Promise<boolean>;
export const versionOf = ({ key, revision }: Version): Version => ({ key, revision });
export const mediaViews = ['music', 'photo', 'book', 'game'] as const;
export const resourceTypes = ['document', 'thought', 'resource', 'image', 'recording'] as const;
export type ResourceType = (typeof resourceTypes)[number];

async function read<T>(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { headers: authHeaders(), cache: 'no-store', signal });
  if (!response.ok) throw new Error(at('profile.readError'));
  return response.json() as Promise<T>;
}
export function resourceQuery(params: URLSearchParams) {
  const query = params.toString();
  return queryOptions({
    queryKey: ['admin', 'resources', 'list', query],
    queryFn: ({ signal }) => read<ResourcePage>(resourceUrl + '?' + query, signal),
    gcTime: 0,
    retry: false,
  });
}
export const resourceDetail = (key: string) =>
  queryOptions({
    queryKey: ['admin', 'resources', 'detail', key],
    queryFn: ({ signal }) => read<ResourceDetail>(resourceUrl + '/' + encodeURIComponent(key), signal),
    gcTime: 0,
    retry: false,
  });

export async function publicationRequest(url: string, method: string, body: unknown, confirm: Confirm) {
  const send = (data: unknown) => fetch(url, { method, headers: jsonAuthHeaders(), body: JSON.stringify(data) });
  const response = await send(body);
  if (response.status !== 409) return response;
  const message = (await response
    .clone()
    .json()
    .catch(() => null)) as { code?: string; resources?: (Version & { title: string })[] } | null;
  if (message?.code !== 'resource_confirmation_required' || !message.resources?.length) return response;
  const accepted = await confirm({
    title: at('resources.confirmAssets'),
    description: message.resources
      .map((row) => at('resources.' + row.key.split(':')[0]) + ' · ' + row.title)
      .join('\n'),
    confirmLabel: at('resources.both'),
    cancelLabel: at('thoughts.cancel'),
  });
  if (!accepted) return null;
  return send({ ...(body as object), confirmed_resources: message.resources.map(versionOf) });
}
export async function resourceError(response: Response) {
  const body = (await response.json().catch(() => null)) as { code?: string } | null;
  if (body?.code === 'resource_trashed') return at('resources.blocked');
  if (body?.code === 'resource_schedule_private') return at('resources.schedule');
  return at(response.status === 409 ? 'resources.conflict' : 'resources.saveError');
}
export async function saveResource(body: Save, createId?: string) {
  const response = await fetch(resourceUrl, {
    method: 'POST',
    headers: { ...jsonAuthHeaders(), ...(!body.target && createId ? { 'Idempotency-Key': createId } : {}) },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await resourceError(response));
  return response.json() as Promise<ResourceItem>;
}
export async function saveRecording(id: string, body: RecordingEdit, base: Omit<RecordingEdit, 'revision'>) {
  const send = (revision: number, tags = body.tags) =>
    fetch('/api/admin/recordings/' + encodeURIComponent(id), {
      method: 'PUT',
      headers: jsonAuthHeaders(),
      body: JSON.stringify({ ...body, revision, tags }),
    });
  let response = await send(body.revision);
  if (response.status === 409) {
    const latest = await read<ResourceDetail>(resourceUrl + '/' + encodeURIComponent('recording:' + id));
    // The background task can append tags during typing. Only merge new
    // automatic assignments. Other people's changes still require a review.
    const known = base.tags ?? [];
    const added = latest.item.tags.filter((name) => !known.includes(name));
    const automatic = latest.recording?.analysis?.automatic_tags ?? [];
    if (
      latest.item.status === 'draft' &&
      latest.recording &&
      latest.item.revision > body.revision &&
      (latest.recording.custom_title ?? '') === base.title &&
      latest.recording.notes === base.notes &&
      (body.category === undefined || latest.item.category === base.category) &&
      known.every((name) => latest.item.tags.includes(name)) &&
      added.every((name) => automatic.includes(name))
    ) {
      response = await send(latest.item.revision, body.tags ? [...new Set([...body.tags, ...added])] : null);
    }
  }
  if (!response.ok) throw new Error(await resourceError(response));
  return response.json() as Promise<ResourceItem>;
}
export async function recordingAudio(id: string, signal: AbortSignal) {
  const response = await fetch('/api/admin/recordings/' + encodeURIComponent(id) + '/audio', {
    headers: authHeaders(),
    cache: 'no-store',
    redirect: 'error',
    signal,
  });
  if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/'))
    throw Error(at('resources.audioError'));
  return response.blob();
}
export async function changeResources(
  action: Action,
  items: Version[],
  confirm: Confirm,
  category: string | null = null,
  tags: string[] | null = null,
) {
  const payload: Batch = { action, items: items.map(versionOf), category, tags, confirmed_resources: null };
  const response = await publicationRequest(resourceUrl + '/batch', 'POST', payload, confirm);
  if (!response) return false;
  if (!response.ok) throw new Error(await resourceError(response));
  return true;
}
export function invalidateResources(client: QueryClient) {
  return client.invalidateQueries({
    predicate: ({ queryKey }) =>
      ['admin', 'pages', 'worlds', 'posts', 'thoughts', 'home', 'public', 'categories', 'tags'].includes(
        String(queryKey[0]),
      ),
  });
}
