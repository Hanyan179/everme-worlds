import { lazy, Suspense } from 'react';
import { ClientOnly, createFileRoute } from '@tanstack/react-router';
const Preview = lazy(() => import('@/components/admin/SectionPreviewPage'));
export const Route = createFileRoute('/preview/section')({
  head: () => ({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] }),
  component: () => (
    <ClientOnly fallback={null}>
      <Suspense fallback={null}>
        <Preview />
      </Suspense>
    </ClientOnly>
  ),
});
