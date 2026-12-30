import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';
import type { InboxFilter } from '@/data/taskInbox';

const Inbox = lazy(() => import('../../components/admin/TaskInbox'));

export const Route = createFileRoute('/admin/inbox')({
  validateSearch: (search: Record<string, unknown>): { filter?: InboxFilter; receipt?: number } => ({
    receipt:
      search.filter === 'receipts' && Number.isSafeInteger(search.receipt) && Number(search.receipt) > 0
        ? Number(search.receipt)
        : undefined,
    filter: search.filter === 'unread' || search.filter === 'receipts' ? search.filter : undefined,
  }),
  component: function InboxRoute() {
    const { filter = 'all', receipt } = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Inbox key={filter + (receipt ?? '')} filter={filter} receipt={receipt} />
      </Suspense>
    );
  },
});
