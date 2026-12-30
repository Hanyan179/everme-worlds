import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/about-site')({
  beforeLoad: () => { throw redirect({ to:'/about', statusCode: 301 }); },
});
