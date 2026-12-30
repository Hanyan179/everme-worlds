import { createFileRoute, redirect } from '@tanstack/react-router';

// Old links end at the author. Do not mount the former public guestbook.
export const Route = createFileRoute('/$locale/messages')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/$locale/about', params: { locale: params.locale }, replace: true, statusCode: 302 });
  },
});
