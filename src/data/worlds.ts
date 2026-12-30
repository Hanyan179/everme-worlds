import { notFound, redirect } from '@tanstack/react-router';
import { localePathname, type Locale } from '@/lib/locales';
import {
  earthLandingHref,
  atSea,
  hasPlace,
  isBoundWorld,
  isLandscapePlace,
  isWorldId,
  legacyWorld,
  worldDestination,
  type CollectionPlace,
  isOrbitPlace,
  collectionScene,
  type CollectionEdition,
} from '@/lib/worlds';
import { sceneNameIn } from '@/lib/evermeWorld';
import type { LookId } from '@/scenes/catalog';
import { libraryQuery } from './profilePages';
import { queryOptions, type QueryClient } from '@tanstack/react-query';
import type {
  StudyJourney,
  PersonalAtlas,
  WorldLinkEditor,
  WorldLink,
  AdminWorld,
  PublicWorld,
  WorldId,
  WorldConfig,
  WorldCard,
} from '@everme/api-types';
import { apiUrl } from '@/lib/api';
import { authHeaders } from '@/lib/authToken';

async function read<T>(path: string, signal?: AbortSignal, admin = false): Promise<T> {
  const response = await fetch(apiUrl(path), { signal, cache: 'no-store', headers: admin ? authHeaders() : undefined });
  if (!response.ok) throw new Error(`World request: ${response.status}`);
  return response.json() as Promise<T>;
}
export const worldsQuery = queryOptions({
  queryKey: ['worlds'],
  queryFn: ({ signal }) => read<PublicWorld[]>('/api/pages/worlds', signal),
  staleTime: 0,
  refetchOnWindowFocus: 'always',
});
export const worldQuery = (id: WorldId, page = 1) =>
  queryOptions({
    queryKey: ['worlds', id, page],
    queryFn: ({ signal }) => read<PublicWorld>(`/api/pages/worlds/${id}?page=${page}`, signal),
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  });
export type WorldDraft = WorldConfig & { resolved: WorldCard[] };
export const worldDraftQuery = (id: WorldId) =>
  queryOptions({
    queryKey: ['admin', 'world-edit', id],
    queryFn: async ({ signal }): Promise<WorldDraft> => {
      const value = await read<AdminWorld>(`/api/admin/pages/worlds/${id}`, signal, true);
      return { ...value.config, resolved: value.resolved };
    },
    gcTime: 0,
  });

// Each landscape holds references. Visibility and display order come from the server on every visit.
export const placeQuery = (place: CollectionPlace) =>
  queryOptions({
    queryKey: ['worlds', 'places', place],
    queryFn: ({ signal }) => read<WorldCard[]>('/api/pages/places/' + place, signal),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: 'always',
    retry: false,
  });
export const placeEditUrl = (place: CollectionPlace, edition: CollectionEdition) =>
  '/api/admin/pages/places/' + place + (edition === 'private' ? '/draft' : '');
export const placeDraftQuery = (place: CollectionPlace, edition: CollectionEdition = 'public') =>
  queryOptions({
    queryKey: ['admin', 'pages', 'places', place, edition],
    queryFn: ({ signal }) => read<AdminWorld>(placeEditUrl(place, edition), signal, true),
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: 'always',
  });

export const studyEditUrl = '/api/admin/pages/study-journey';
export const studyEditQuery = queryOptions({
  queryKey: ['admin', 'pages', 'study-journey'],
  queryFn: ({ signal }) => read<StudyJourney>(studyEditUrl, signal, true),
  gcTime: 0,
  staleTime: 0,
  refetchOnWindowFocus: 'always',
  retry: false,
});

export const personalAtlasQuery = queryOptions({
  queryKey: ['admin', 'world-atlas'],
  queryFn: ({ signal }) => read<PersonalAtlas>('/api/admin/pages/world-atlas', signal, true),
  gcTime: 0,
  staleTime: 0,
  retry: false,
  refetchOnWindowFocus: 'always',
});

export const linksEditUrl = (edition: CollectionEdition) =>
  '/api/admin/pages/world-links' + (edition === 'private' ? '/draft' : '');
export const linksDraftQuery = (edition: CollectionEdition) =>
  queryOptions({
    queryKey: ['admin', 'pages', 'world-links', edition],
    queryFn: ({ signal }) => read<WorldLinkEditor>('/api/admin/pages/world-links/editor/' + edition, signal, true),
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    retry: false,
  });
export const visibleLinkKeys = (edition: CollectionEdition) =>
  edition === 'private' ? ['admin', 'world-links', 'private'] : ['worlds', 'links'];
export const visibleLinksQuery = (edition: CollectionEdition, place: CollectionPlace) =>
  queryOptions({
    queryKey: [...visibleLinkKeys(edition), place],
    queryFn: ({ signal }) => {
      const url = edition === 'private' ? placeEditUrl(place, edition) : '/api/pages/places/' + place;
      return read<WorldLink[]>(url + '/links', signal, edition === 'private');
    },
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: 'always',
    retry: false,
  });

// A space can gain a binding or lose its public source between any two visits.
export const worldPageHeaders = () => ({ 'Cache-Control': 'private, no-store' });

/** Old landscape bookmarks started in the profile. A profile chapter still belongs to the room. */
export function canonicalProfileLocation(location: { pathname: string; searchStr: string; hash: string }) {
  const search = new URLSearchParams(location.searchStr);
  if (!search.has('place')) return;
  let pathname = location.pathname;
  if (isLandscapePlace(search.get('place')) && !location.hash) {
    pathname = pathname.replace(/\/about\/?$/, '/worlds/earth');
    search.delete('space');
  } else {
    search.delete('place');
  }
  const query = search.toString();
  throw redirect({
    href: pathname + (query ? '?' + query : '') + (location.hash ? '#' + location.hash : ''),
    replace: true,
    statusCode: 302,
    headers: worldPageHeaders(),
  });
}

/** Old theme links predate the distinction between a space binding and
 * a scene. Prefer a live binding. An unbound planet still has its public
 * landscape. Plain, retired resource URLs keep their normal 404. */
export async function legacyEntry(client: QueryClient, search: string) {
  const world = legacyWorld(new URLSearchParams(search).get('theme'));
  if (!world) return;
  if (isOrbitPlace(world)) {
    const visible = await client.fetchQuery(worldsQuery);
    if (!visible.some((row) => row.id === world && isBoundWorld(row)))
      return { world, search: { page: 1, place: world } };
  }
  return { world, search: { page: 1 } };
}

/** Previously shared space URLs resolve to the same public resource or Earth orbital hub as a click in the star map. */
export async function loadWorldDestination(
  client: QueryClient,
  rawId: string,
  locale: Locale,
  place?: unknown,
  edition: CollectionEdition = 'public',
  look?: LookId,
  via?: 'boat',
): Promise<{ title: string; landscape?: CollectionPlace; earthOrbit?: boolean }> {
  if (!isWorldId(rawId)) throw notFound();
  // Collection routes identify a landscape, never a private source. Owner data is requested after authentication.
  if (isOrbitPlace(place) && rawId === place) {
    return { landscape: place, title: sceneNameIn(collectionScene(place, look), locale) };
  }
  if (rawId === 'earth' && edition === 'private' && (!place || place === 'orbit')) {
    return { earthOrbit: true, title: sceneNameIn('earth-orbit', locale) };
  }
  const world = await client.fetchQuery(worldQuery(rawId));
  if (rawId === 'earth' && atSea(place, look, via))
    return { landscape: 'coast', title: sceneNameIn('tidal-inlet', locale) };
  if (rawId === 'earth' && isLandscapePlace(place) && !(isBoundWorld(world) && hasPlace(world, place))) {
    return { landscape: place, title: sceneNameIn(collectionScene(place, look), locale) };
  }
  if (!isBoundWorld(world)) throw notFound();
  if (!hasPlace(world, place)) throw notFound();
  if (rawId === 'earth') {
    if (isLandscapePlace(place)) {
      return { landscape: place, title: sceneNameIn(collectionScene(place, look), locale) };
    }
    if (place === 'home') {
      throw redirect({
        href: localePathname(locale, earthLandingHref(world, edition)),
        headers: worldPageHeaders(),
        statusCode: 302,
        replace: true,
      });
    }
    return { earthOrbit: true, title: sceneNameIn('earth-orbit', locale) };
  }
  if (world.resource.reference.kind !== 'resource') {
    throw redirect({
      href: localePathname(locale, worldDestination(world)),
      headers: worldPageHeaders(),
      statusCode: 302,
      replace: true,
    });
  }
  await client.fetchQuery(libraryQuery);
  return { title: world.resource.title };
}
