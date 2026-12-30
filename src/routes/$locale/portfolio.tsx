import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/$locale/portfolio')({
  beforeLoad: ({ params }) => { throw redirect({ to:'/$locale/products', params: {locale:params.locale}, statusCode: 301 }); },
});
