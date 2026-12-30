import { createFileRoute, Navigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import type { AdminPostFull } from '@everme/api-types';
import AdminLoading from '@/components/admin/AdminLoading';
import NotFound from '@/components/layout/NotFound';
import { authHeaders } from '@/lib/authToken';

export const Route = createFileRoute('/admin/documents/$id')({ component: LegacyLink });
function LegacyLink() {
  const { id } = Route.useParams();
  const result = useQuery({
    queryKey: ['admin', 'legacy-document-link', id],
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const response = await fetch('/api/admin/documents/' + encodeURIComponent(id), {
        headers: authHeaders(),
        cache: 'no-store',
      });
      if (!response.ok) return null;
      return (await response.json()) as Pick<AdminPostFull, 'id' | 'status'>;
    },
  });
  if (result.isPending) return <AdminLoading page />;
  if (!result.data) return <NotFound />;
  if (result.data.status === 'trashed') return <Navigate to="/admin/posts" search={{ status: 'trashed' }} replace />;
  return <Navigate to="/admin/posts/edit/$id" params={{ id: String(result.data.id) }} replace />;
}
