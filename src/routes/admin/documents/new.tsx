import { createFileRoute, redirect } from '@tanstack/react-router';
export const Route = createFileRoute('/admin/documents/new')({
  beforeLoad: () => {
    throw redirect({ to: '/admin/posts/create', replace: true });
  },
});
