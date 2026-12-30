import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/bookshelf')({
  beforeLoad: () => { throw redirect({ to: '/library', statusCode: 301 }); },
});
