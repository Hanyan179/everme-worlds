import { queryOptions } from '@tanstack/react-query';
import type { DocumentPhotoPage } from '@everme/api-types';
import { apiUrl } from '@/lib/api';
import { authHeaders } from '@/lib/authToken';
export const documentPhotosQuery = (page: number, owner = false, search = '') =>
  queryOptions({
    queryKey: [owner ? 'admin' : 'public', 'document-photos', page, search],
    queryFn: async (): Promise<DocumentPhotoPage> => {
      const res = await fetch(
        apiUrl('/api/' + (owner ? 'admin/' : '') + 'pages/photos?page=' + page + '&q=' + encodeURIComponent(search)),
        {
          cache: 'no-store',
          headers: owner ? authHeaders() : undefined,
        },
      );
      if (!res.ok) throw new Error(String(res.status));
      return res.json() as Promise<DocumentPhotoPage>;
    },
    gcTime: owner ? 0 : 60_000,
    staleTime: 0,
  });
