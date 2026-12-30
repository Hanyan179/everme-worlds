import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/$locale/bookshelf')({
  beforeLoad: ({ params }) => { throw redirect({ to: '/$locale/library', params: { locale: params.locale }, statusCode: 301 }); },
});
