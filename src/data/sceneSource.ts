import type { SceneSource } from '@everme/api-types';
import { queryOptions } from '@tanstack/react-query';
import type { CollectionPlace, CollectionEdition } from '@/lib/worlds';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { at } from '@/i18n/admin-i18n';

function url(place: CollectionPlace, edition: CollectionEdition) {
  return '/api/admin/pages/places/' + place + '/source/' + edition;
}
export function sourceQuery(place: CollectionPlace, edition: CollectionEdition) {
  return queryOptions({
    queryKey: ['admin', 'scene-source', place, edition],
    queryFn: async ({ signal }) => {
      const response = await fetch(url(place, edition), { headers: authHeaders(), cache: 'no-store', signal });
      if (!response.ok) throw new Error(at('profile.readError'));
      return response.json() as Promise<SceneSource>;
    },
    gcTime: 0,
    retry: false,
  });
}
export async function saveSource(place: CollectionPlace, edition: CollectionEdition, source: SceneSource) {
  const response = await fetch(url(place, edition), {
    method: 'PUT',
    headers: jsonAuthHeaders(),
    body: JSON.stringify(source),
  });
  if (!response.ok) throw new Error(at(response.status === 409 ? 'resources.sourceConflict' : 'resources.saveError'));
  return response.json() as Promise<SceneSource>;
}
