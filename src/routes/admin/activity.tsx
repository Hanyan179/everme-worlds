import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { normalizeDate } from '@/components/admin/adminFormat';
import AdminLoading from '@/components/admin/AdminLoading';
import { kinds, type ActivitySearch } from '@/data/adminReports';
const Activity = lazy(() => import('../../components/admin/ActivityLog'));
export const Route = createFileRoute('/admin/activity')({
  validateSearch: (s: Record<string, unknown>): ActivitySearch => {
    const day = typeof s.day === 'string' && s.day ? (normalizeDate(s.day) ?? undefined) : undefined;
    const days = Number(s.days);
    return {
      page: Number.isSafeInteger(s.page) && Number(s.page) > 1 && Number(s.page) < 1e7 ? Number(s.page) : undefined,
      kind: kinds.find((k) => k === s.kind),
      day,
      days: !day && (days === 7 || days === 30 || days === 90) ? days : undefined,
      q: typeof s.q === 'string' ? s.q.trim().slice(0, 100) : undefined,
    };
  },
  component: function ActivityRoute() {
    const filters = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Activity filters={filters} />
      </Suspense>
    );
  },
});
