import { createFileRoute, notFound } from '@tanstack/react-router';
import { localeWrap } from '@/i18n/localePage';
import { localeFromPrefix } from '@/i18n/start-i18n';
import { defaultLocale } from '@/lib/locales';
import { lookFor } from '@/scenes/catalog';
import { isEarthPlace, isOrbitPlace, trialSize } from '@/lib/worlds';
import { loadWorldDestination, worldPageHeaders } from '@/data/worlds';
import NotFound from '@/components/layout/NotFound';
import WorldPage from '@/components/worlds/WorldPage';
export const Route = createFileRoute('/$locale/worlds/$worldId')({
  headers: worldPageHeaders,
  notFoundComponent: localeWrap(NotFound),
  validateSearch: (search: Record<string, unknown>) => ({
    ...(isEarthPlace(search.place) || isOrbitPlace(search.place) || search.place === 'orbit'
      ? { place: search.place }
      : {}),
    ...(lookFor(search.place, search.look) ? { look: lookFor(search.place, search.look) } : {}),
    ...(search.place === 'coast' && search.via === 'boat' ? { via: 'boat' as const } : {}),
    ...(search.edition === 'private'
      ? {
          edition: 'private' as const,
          sample: search.studio === undefined ? trialSize(search.sample) : undefined,
          studio: typeof search.studio === 'string' ? search.studio : search.studio === undefined ? undefined : '',
        }
      : {}),
    ...(search.page === undefined ? {} : { page: Math.max(1, Math.min(100000, Math.floor(Number(search.page) || 1))) }),
  }),
  loaderDeps: ({ search }) => ({ place: search.place, edition: search.edition, look: search.look, via: search.via }),
  loader: async ({ params, context, deps }) => {
    const locale = localeFromPrefix(params.locale);
    if (!locale || locale === defaultLocale()) throw notFound();
    return loadWorldDestination(
      context.queryClient,
      params.worldId,
      locale,
      deps.place,
      deps.edition,
      deps.look,
      deps.via,
    );
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.title ?? 'Everme'} · Everme` }] }),
  component: localeWrap(WorldDestination),
});

function WorldDestination() {
  const data = Route.useLoaderData();
  return <WorldPage landscape={data.landscape} earthOrbit={data.earthOrbit} />;
}
