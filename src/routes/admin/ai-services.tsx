import { createFileRoute } from '@tanstack/react-router';
import { Suspense, lazy } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';

const Page = lazy(() => import('../../components/admin/AiServiceSettings'));

export const Route = createFileRoute('/admin/ai-services')({
  component: () => (
    <Suspense fallback={<AdminLoading page />}>
      <Page />
    </Suspense>
  ),
});
