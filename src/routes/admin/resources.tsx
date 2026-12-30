import { createFileRoute } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import AdminLoading from '@/components/admin/AdminLoading';

const Library = lazy(() => import('../../components/admin/ResourceLibrary'));
export const Route = createFileRoute('/admin/resources')({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    item?: string;
    edit?: boolean;
    create?: string;
    kind?: string;
    status?: string;
    media?: string;
    category?: number;
    tagId?: number;
    untagged?: boolean;
  } => ({
    category:
      typeof search.category === 'number' && Number.isSafeInteger(search.category) && search.category >= 0
        ? search.category
        : undefined,
    tagId:
      typeof search.tagId === 'number' && Number.isSafeInteger(search.tagId) && search.tagId > 0
        ? search.tagId
        : undefined,
    untagged: search.untagged === true || undefined,
    item: typeof search.item === 'string' ? search.item : undefined,
    edit: search.edit === true || undefined,
    create: typeof search.create === 'string' ? search.create : undefined,
    media:
      typeof search.media === 'string' && ['book', 'game', 'music', 'photo'].includes(search.media)
        ? search.media
        : undefined,
    status:
      typeof search.status === 'string' &&
      ['all', 'draft', 'published', 'modified', 'scheduled', 'trashed'].includes(search.status)
        ? search.status
        : undefined,
    kind:
      typeof search.kind === 'string' && ['document', 'thought', 'resource', 'image', 'recording'].includes(search.kind)
        ? search.kind
        : undefined,
  }),
  component: function LibraryRoute() {
    const search = Route.useSearch();
    return (
      <Suspense fallback={<AdminLoading page />}>
        <Library {...search} />
      </Suspense>
    );
  },
});
