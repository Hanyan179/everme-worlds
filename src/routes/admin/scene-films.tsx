import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';
import { sceneId } from '@/data/studio';

const SceneFilms = lazy(() => import('../../components/admin/SceneFilms'));
export const Route = createFileRoute('/admin/scene-films')({
  validateSearch: (query: Record<string, unknown>): { id?: string; view?: 'sources' } => ({
    id: sceneId(query.id) ? query.id : undefined,
    view: query.view === 'sources' ? 'sources' : undefined,
  }),
  component: function FilmRoute() {
    return (
      <Suspense fallback={<AdminLoading page />}>
        <SceneFilms {...Route.useSearch()} />
      </Suspense>
    );
  },
});
