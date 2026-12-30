import { createFileRoute, redirect } from '@tanstack/react-router';

// Old links end at the author. Do not mount the former public guestbook.
export const Route = createFileRoute('/messages')({
  beforeLoad: () => {
    throw redirect({ to: '/about', replace: true, statusCode: 302 });
  },
});
