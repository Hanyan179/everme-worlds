import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';
import { sceneId } from '@/data/studio';

const Studio = lazy(() => import('../../components/admin/PersonalScenes'));

export const Route = createFileRoute('/admin/scenes')({
  validateSearch: (query: Record<string, unknown>): { id?: string; create?: string } => ({
    id: sceneId(query.id) ? query.id : undefined,
    create: !sceneId(query.id) && sceneId(query.create) ? query.create : undefined,
  }),
  component: function SceneRoute() {
    const search = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Studio {...search} />
      </Suspense>
    );
  },
});
