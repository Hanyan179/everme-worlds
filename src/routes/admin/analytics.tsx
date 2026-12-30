import { createFileRoute } from '@tanstack/react-router';
import { Suspense, lazy } from 'react';

import AdminLoading from '@/components/admin/AdminLoading';

// 流量（Plausible）。維持 lazy()：後台的頁面各自一個 chunk，不進主 bundle。
const Page = lazy(() => import('../../components/admin/AdminAnalytics'));

export const Route = createFileRoute('/admin/analytics')({
  validateSearch: (
    search: Record<string, unknown>,
  ): { view?: 'traffic' | 'reactions' | 'resources'; days?: 7 | 30 | 90; mode?: 'engagement'; active?: boolean } => ({
    days: search.days === 7 || search.days === 30 || search.days === 90 ? search.days : undefined,
    active: typeof search.active === 'boolean' ? search.active : undefined,
    mode: search.mode === 'engagement' ? 'engagement' : undefined,
    view:
      search.view === 'traffic' || search.view === 'reactions' || search.view === 'resources' ? search.view : undefined,
  }),
  component: function AnalyticsRoute() {
    const { view, days, mode, active } = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Page view={view} days={days} mode={mode} active={active} />
      </Suspense>
    );
  },
});
