import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/admin/documents/')({
  validateSearch: (input: Record<string, unknown>) => ({
    project: typeof input.project === 'string' ? input.project : undefined,
    reference: typeof input.reference === 'string' ? input.reference : undefined,
  }),
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/admin/posts', search, replace: true });
  },
});
