import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';

const Integrations = lazy(() => import('../../components/admin/TaskSources'));

export const Route = createFileRoute('/admin/integrations')({
  validateSearch: (search: Record<string, unknown>): { view?: 'uploads' | 'tasks' | 'setup' } => ({
    view: search.view === 'uploads' || search.view === 'tasks' || search.view === 'setup' ? search.view : undefined,
  }),
  component: function IntegrationRoute() {
    const { view } = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Integrations view={view} />
      </Suspense>
    );
  },
});
