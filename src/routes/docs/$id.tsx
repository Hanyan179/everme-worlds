import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import { apiUrl } from '@/lib/api';
import { postPath } from '@/lib/postPath';

export const Route = createFileRoute('/docs/$id')({
  headers: () => ({ 'Cache-Control': 'no-store' }),
  gcTime: 0,
  staleTime: 0,
  loader: async ({ params }) => {
    if (!/^\d+$/.test(params.id)) throw notFound();
    const result = await fetch(apiUrl('/api/documents/' + params.id), { cache: 'no-store' });
    if (result.status === 404) throw notFound();
    if (!result.ok) throw Error('Document unavailable');
    const post = (await result.json()) as { id: number; slug?: string };
    throw redirect({ href: postPath(post), replace: true });
  },
});
