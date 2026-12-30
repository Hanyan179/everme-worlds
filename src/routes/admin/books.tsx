import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/admin/books')({
  beforeLoad: () => { throw redirect({ to: '/admin/pages', search: { tab: 'library' }, replace: true }); },
});
