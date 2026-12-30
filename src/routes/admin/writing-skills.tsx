import { createFileRoute, redirect } from '@tanstack/react-router';

// Keep existing bookmarks and the previous per-tab writing draft.
export const Route = createFileRoute('/admin/writing-skills')({
  beforeLoad: () => {
    throw redirect({ to: '/admin/skills', search: { id: 'style:studio' }, replace: true });
  },
});
