import { createFileRoute } from '@tanstack/react-router';
import { Suspense, lazy } from 'react';

import AdminLoading from '@/components/admin/AdminLoading';

// 新增文章。維持 lazy()：PostEditor 帶著 monaco，要留在後台自己的 chunk。
const Page = lazy(() => import('../../../components/admin/PostEditor'));

export const Route = createFileRoute('/admin/posts/create')({
  validateSearch: (search: Record<string, unknown>): { style?: string } => {
    const style = typeof search.style === 'string' || typeof search.style === 'number' ? String(search.style) : '';
    return { style: /^[a-zA-Z0-9_-]{1,64}$/.test(style) ? style : undefined };
  },
  component: function CreatePost() {
    const { style } = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Page initialStyle={style} />
      </Suspense>
    );
  },
});
