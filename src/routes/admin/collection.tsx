import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/admin/collection')({
  beforeLoad: () => { throw redirect({ to: '/admin/pages', search: { tab: 'library' }, replace: true }); },
});
