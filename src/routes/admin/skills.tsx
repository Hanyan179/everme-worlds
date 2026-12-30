import { createFileRoute } from '@tanstack/react-router';
import { Suspense, lazy } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';

const Library = lazy(() => import('../../components/admin/SkillLibrary'));
export const Route = createFileRoute('/admin/skills')({
  validateSearch: (search: Record<string, unknown>): { id?: string } => {
    const id = typeof search.id === 'string' || typeof search.id === 'number' ? String(search.id) : '';
    return { id: /^(?:style:)?[a-zA-Z0-9_-]{1,64}$/.test(id) ? id : undefined };
  },
  component: function LibraryRoute() {
    const { id } = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Library selectedId={id} />
      </Suspense>
    );
  },
});
