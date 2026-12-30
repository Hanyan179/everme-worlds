import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';
import { reviewDay } from '@/store/timeLens';
import { normalizeDate } from '@/components/admin/adminFormat';

const Daily = lazy(() => import('../../components/admin/DailyReviews'));
export const Route = createFileRoute('/admin/daily')({
  validateSearch: (search: Record<string, unknown>): { date?: string; from?: 'clock' } => ({
    from: search.from === 'clock' ? 'clock' : undefined,
    date: typeof search.date === 'string' && search.date.trim() ? (normalizeDate(search.date) ?? undefined) : undefined,
  }),
  component: function DailyRoute() {
    const { date, from } = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Daily date={date ?? (from === 'clock' ? reviewDay() : undefined)} />
      </Suspense>
    );
  },
});
