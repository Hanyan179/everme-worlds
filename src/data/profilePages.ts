import { queryOptions } from '@tanstack/react-query';
import type { Library, LibraryItem, Perspectives, PublicProduct } from '@everme/api-types';
import { apiUrl } from '@/lib/api';
import { authHeaders } from '@/lib/authToken';

async function page<T>(path: string, admin = false): Promise<T> {
  const response = await fetch(apiUrl(path), { cache: 'no-store', headers: admin ? authHeaders() : undefined });
  if (!response.ok) throw new Error(`GET ${path}: ${response.status}`);
  return response.json() as Promise<T>;
}

export const productsQuery = queryOptions({
  queryKey: ['pages', 'products'],
  queryFn: () => page<PublicProduct[]>('/api/pages/products'),
  staleTime: 30_000,
  refetchOnWindowFocus: 'always',
});
export const libraryQuery = queryOptions({
  queryKey: ['pages', 'library'],
  queryFn: () => page<LibraryItem[]>('/api/pages/library'),
  staleTime: 30_000,
  refetchOnWindowFocus: 'always',
});
export const libraryAdminQuery = queryOptions({
  queryKey: ['admin', 'pages', 'library'],
  queryFn: () => page<Library>('/api/admin/pages/library', true),
  gcTime: 0,
});
export const perspectivesQuery = queryOptions({
  queryKey: ['admin', 'pages', 'perspectives'],
  queryFn: () => page<Perspectives>('/api/admin/pages/perspectives', true),
  gcTime: 0,
});
