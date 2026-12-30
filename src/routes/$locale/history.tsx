import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/$locale/history')({
  beforeLoad: ({ params }) => { throw redirect({ to:'/$locale/about', params: {locale:params.locale}, hash:'chronicle', statusCode: 301 }); },
});
