import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/$locale/about-site')({
  beforeLoad: ({ params }) => { throw redirect({ to:'/$locale/about', params: {locale:params.locale}, statusCode: 301 }); },
});
