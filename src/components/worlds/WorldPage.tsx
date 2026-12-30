import { useQuery } from '@tanstack/react-query';
import { defaultStringifySearch, useParams, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ExternalLink, LockKeyhole } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { LocaleLink } from '@/i18n/locale-link';
import { personalSceneQuery, sceneId } from '@/data/studio';
import { worldQuery } from '@/data/worlds';
import { libraryQuery } from '@/data/profilePages';
import { lookFor } from '@/scenes/catalog';
import { isWorldId, collectionScene, trialSize, atSea, type CollectionPlace } from '@/lib/worlds';
import { useSiteConfig } from '@/data/siteConfig';
import { connections } from '@/lib/voyage';
import { BackToWorld } from './SceneNavigation';
import { EarthLandscape } from './EarthLandscape';
import { EarthOrbitHub } from './EarthOrbitHub';
import NotFound from '@/components/layout/NotFound';
import './Worlds.css';

/** Library entries lack an individual page. Present the one bound item, including books without a URL. */
export default function WorldPage({ landscape, earthOrbit }: { landscape?: CollectionPlace; earthOrbit?: boolean }) {
  const { worldId } = useParams({ strict: false });
  const { isOwner, loading } = useAuth();
  const { t } = useTranslation();
  const { disabled_pages } = useSiteConfig();
  // The address bar can already point to the coast while its loader is pending.
  // Keep the reader and its route on the same match as the loaded landscape.
  const search = useSearch({ strict: false });
  const edition = search.edition === 'private' ? 'private' : 'public';
  const sample = trialSize(search.sample);
  const look = lookFor(landscape, search.look);
  const inlet = atSea(landscape, look, search.via);
  if (!isWorldId(worldId)) return <NotFound />;
  if (edition === 'private' && !isOwner) {
    if (loading) return null;
    const publicView = landscape
      ? connections(
          inlet ? 'tidal-inlet' : collectionScene(landscape, look),
          defaultStringifySearch(search),
          !disabled_pages.includes('about'),
        ).here(landscape, 'public')
      : '/worlds/earth';
    return (
      <section className="scene-locked">
        <LockKeyhole size={21} aria-hidden />
        <h1>{t('worlds.studio.locked')}</h1>
        <p>{t('worlds.studio.ownerOnly')}</p>
        <nav>
          <a
            href={
              search.studio !== undefined
                ? '/admin/scenes'
                : '/admin/pages?tab=worlds#private-' + (landscape ?? 'links')
            }
            target="_blank"
            rel="noreferrer"
          >
            {t('worlds.studio.signIn')}
          </a>
          <LocaleLink to={publicView}>{t('worlds.studio.public')}</LocaleLink>
        </nav>
      </section>
    );
  }
  if (edition === 'private' && search.studio !== undefined) {
    if (!landscape || !sceneId(search.studio) || inlet) return <NotFound />;
    return <PrivateStudio id={search.studio} place={landscape} look={look} search={defaultStringifySearch(search)} />;
  }
  if (landscape)
    return (
      <EarthLandscape
        place={landscape}
        search={defaultStringifySearch(search)}
        edition={edition}
        look={look}
        inlet={inlet}
        sample={!inlet && edition === 'private' && isOwner ? sample : undefined}
      />
    );
  if (earthOrbit) return <EarthOrbitHub edition={edition} />;
  return <LibraryResource id={worldId} />;
}
// Resolve after owner authentication, outside loaders and server-rendered metadata.
// An invalid or retired scene must never substitute the default private shelf.
function PrivateStudio({
  id,
  place,
  look,
  search,
}: {
  id: string;
  place: CollectionPlace;
  look?: ReturnType<typeof lookFor>;
  search: string;
}) {
  const { t } = useTranslation();
  const { data, isPending, isError } = useQuery(personalSceneQuery(id));
  if (isPending) return <output className="scene-status">{t('worlds.loading')}</output>;
  if (isError || data.scene.place !== place || data.scene.look !== (look ?? '')) {
    return (
      <section className="scene-locked" role="alert">
        <h1>{t('worlds.studio.unavailable')}</h1>
        <a href={'/admin/scenes?id=' + id}>{t('worlds.studio.backToScenes')}</a>
      </section>
    );
  }
  return <EarthLandscape key={id} place={place} look={look} edition="private" search={search} studio={data} />;
}
function LibraryResource({ id }: { id: Parameters<typeof worldQuery>[0] }) {
  const { t } = useTranslation();
  const { data, error } = useQuery(worldQuery(id));
  const ref = data?.resource?.reference;
  const library = useQuery({ ...libraryQuery, enabled: ref?.kind === 'resource' });
  if (error || library.isError)
    return (
      <p className="scene-status" role="alert">
        {t('worlds.error')}
      </p>
    );
  if (!data || (ref?.kind === 'resource' && library.isPending))
    return <output className="scene-status">{t('worlds.loading')}</output>;
  const item = library.data?.find((entry) => ref?.kind === 'resource' && entry.id === ref.id);
  if (!item) return <NotFound />;
  return (
    <article className="scene-resource-detail">
      <BackToWorld />
      <header>
        <p className="world-eyebrow">{t(`profile.kinds.${item.kind}`)}</p>
        <h1>{item.title}</h1>
        {item.author && <p>{item.author}</p>}
      </header>
      {item.note && <p>{item.note}</p>}
      {/^https?:\/\//i.test(item.url) && (
        <a href={item.url} target="_blank" rel="noopener noreferrer">
          {t('worlds.visitResource')} <ExternalLink size={15} />
        </a>
      )}
    </article>
  );
}
