import type {
  FilmBoard,
  FilmCut,
  FilmPlan,
  FilmReview,
  ResourceInventory,
  SceneDetail,
  SceneFilterUse,
  SceneIndex,
  SceneSave,
  SceneSpec,
  UploadHistory,
} from '@everme/api-types';
import { queryOptions } from '@tanstack/react-query';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { at } from '@/i18n/admin-i18n';
import { resourceUrl, versionOf } from './resources';

const address = '/api/admin/scenes';
export const sceneId = (id: unknown): id is string => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
export const newSceneId = () => crypto.randomUUID().replaceAll('-', '');

function ownerQuery<T>(key: string[], url: string, arrays: (keyof T)[]) {
  return queryOptions({
    queryKey: ['admin', ...key],
    queryFn: async ({ signal }) => {
      const reply = await fetch(url, { cache: 'no-store', headers: authHeaders(), redirect: 'error', signal });
      if (!reply.ok) throw new Error(at(reply.status === 404 ? 'studio.unavailable' : 'profile.readError'));
      const result = (await reply.json()) as T;
      if (!arrays.every((name) => Array.isArray(result[name]))) throw new Error(at('profile.readError'));
      return result;
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
  });
}
export const inventoryQuery = ownerQuery<ResourceInventory>(['resources', 'inventory'], resourceUrl + '/inventory', [
  'kinds',
  'categories',
  'tags',
  'scene_filters',
]);
export const sceneIndexQuery = ownerQuery<SceneIndex>(['studio', 'index'], address, ['places', 'scenes']);
const films = '/api/admin/scene-films';
export const filmBoardQuery = ownerQuery<FilmBoard>(['studio', 'films'], films, ['films', 'scenes']);
const filmUrl = (id: string) => films + '/' + encodeURIComponent(id);
export const filmQuery = (id: string) =>
  ownerQuery<FilmReview>(['studio', 'film', id], filmUrl(id), ['changed', 'missing']);
export const previewFilm = (draft: FilmPlan) => change<FilmReview>(films + '/preview', 'POST', draft);
export const saveFilm = (plan: FilmPlan) => change<FilmReview>(filmUrl(plan.id), 'PUT', plan);
export const filmCutsQuery = (id: string) =>
  queryOptions({
    queryKey: ['admin', 'studio', 'cuts', id],
    queryFn: async ({ signal }) => {
      const reply = await fetch(filmUrl(id) + '/cuts', {
        signal,
        cache: 'no-store',
        redirect: 'error',
        headers: authHeaders(),
      });
      if (!reply.ok) throw Error(at('film.cutError'));
      const cuts = (await reply.json()) as FilmCut[];
      if (!Array.isArray(cuts)) throw Error(at('film.cutError'));
      return cuts;
    },
    gcTime: 0,
    staleTime: 0,
    retry: false,
  });
const cutUrl = (id: string, track: string, revision: number) =>
  filmUrl(id) + '/cuts/' + encodeURIComponent(track) + '/' + revision;
export async function filmVideo(id: string, cut: FilmCut, signal: AbortSignal) {
  const reply = await fetch(cutUrl(id, cut.track, cut.revision), {
    signal,
    cache: 'no-store',
    redirect: 'error',
    headers: authHeaders(),
  });
  if (!reply.ok || reply.headers.get('content-type') !== 'video/mp4') throw Error(at('film.cutError'));
  const file = await reply.blob();
  if (file.size !== cut.bytes) throw Error(at('film.cutError'));
  return file;
}
export async function attachFilmCut(plan: FilmPlan, track: string, revision: number, file: File) {
  if (!file.size || file.size > 48 * 1024 * 1024) throw Error(at('film.cutFormat'));
  const result = await fetch(cutUrl(plan.id, track, revision) + '?plan_revision=' + plan.revision, {
    method: 'PUT',
    body: file,
    headers: { ...authHeaders(), 'Content-Type': 'video/mp4' },
    cache: 'no-store',
    redirect: 'error',
  });
  if (!result.ok)
    throw Error(
      at(
        result.status === 409
          ? 'film.conflict'
          : [400, 413].includes(result.status)
            ? 'film.cutFormat'
            : 'film.cutError',
      ),
    );
  return result.json() as Promise<FilmCut>;
}
export const uploadHistoryQuery = (page: number, state: string, q: string) => {
  const params = new URLSearchParams({ page: String(page) });
  if (state) params.set('state', state);
  if (q) params.set('q', q);
  return ownerQuery<UploadHistory>(
    ['resources', 'uploads', params.toString()],
    resourceUrl + '/uploads?' + params.toString(),
    ['items'],
  );
};
export const personalSceneQuery = (id: string) =>
  ownerQuery<SceneDetail>(['studio', 'scene', id], address + '/' + encodeURIComponent(id), ['items', 'missing']);

async function change<T>(url: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown, signal?: AbortSignal) {
  const reply = await fetch(url, {
    method,
    signal,
    headers: jsonAuthHeaders(),
    redirect: 'error',
    cache: 'no-store',
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!reply.ok) {
    const detail = (await reply.json().catch(() => null)) as { code?: string } | null;
    const code = detail?.code;
    if (code === 'film_changed' || code === 'film_invalid')
      throw Error(at(code === 'film_changed' ? 'film.conflict' : 'film.invalid'));
    const message =
      code === 'scene_source_missing'
        ? 'sourceMissing'
        : code === 'scene_invalid'
          ? 'invalid'
          : code === 'category_exists'
            ? 'categoryConflict'
            : code === 'category_parent_missing'
              ? 'categoryMissing'
              : reply.status === 409
                ? 'conflict'
                : reply.status === 404
                  ? 'unavailable'
                  : 'failed';
    throw Error(at('studio.' + message));
  }
  return reply.json() as Promise<T>;
}
export const createCategory = (name: string, parent_id: number | null) =>
  change<{ id: number; name: string }>('/api/admin/categories', 'POST', { name, parent_id });
export const previewScene = (scene: SceneSpec, signal?: AbortSignal) =>
  change<SceneDetail>(address + '/preview', 'POST', scene, signal);
export const saveScene = (preview: SceneDetail) => {
  const body: SceneSave = { scene: preview.scene, selection: preview.items.map(versionOf) };
  return change<SceneDetail>(address + '/' + body.scene.id, 'PUT', body);
};
export const removeScene = (scene: SceneSpec) =>
  change<{ removed: true }>(address + '/' + scene.id + '?revision=' + scene.revision, 'DELETE');

// An explicit rule is a dependency even when no resources match it yet.
export function sceneDependencies(rows: SceneFilterUse[] | undefined, field: 'category' | 'tag') {
  const index = new Map<number, SceneFilterUse[]>();
  for (const row of rows ?? []) {
    const ids = field === 'tag' ? row.tag_ids : row.category_id ? [row.category_id] : [];
    for (const id of ids) {
      const group = index.get(id) ?? [];
      group.push(row);
      index.set(id, group);
    }
  }
  return index;
}
