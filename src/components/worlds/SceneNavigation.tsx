import type { MouseEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useRouterState } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useLocale } from '@/hooks/useLocale';
import { sceneNameIn } from '@/lib/evermeWorld';
import { lookFor, lookLabel } from '@/scenes/catalog';
import { useTranslation } from 'react-i18next';
import { useWorldScene } from '@/contexts/worldScene';
import { worldsQuery } from '@/data/worlds';
import { LocaleLink } from '@/i18n/locale-link';
import { stripLocalePrefix } from '@/i18n/start-i18n';
import {
  readingSubject,
  universeHref,
  skylineHref,
  orbitHref,
  isBoundWorld,
  isWorldId,
  isCollectionPlace,
  landscapeHref,
  worldDestination,
  worldForPath,
} from '@/lib/worlds';
import './Worlds.css';

export function BackToWorld({ journal = false }: { journal?: boolean } = {}) {
  const { t } = useTranslation();
  const { world, reader } = useWorldScene();
  const locale = useLocale();
  const router = useRouter();
  const loc = useRouterState({ select: (s) => s.location });
  const path = stripLocalePrefix(loc.pathname);
  const { data } = useQuery({ ...worldsQuery, enabled: !path.startsWith('admin') });
  if (path.startsWith('admin')) return null;
  const query = new URLSearchParams(loc.searchStr);
  const via = query.get('via');
  if (journal && (path !== 'about' || (via !== 'saturn' && via !== 'blackhole'))) return null;
  const edition = query.get('edition') === 'private' ? 'private' : 'public';
  // The href is also usable outside this tab. An ordinary click can
  // return to the exact visit, including its camera and open item.
  const revisit = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    const index = reader?.sourceIndex;
    const steps = index === undefined ? Number(!!loc.state.fromScenery) : loc.state.__TSR_index - index;
    if (steps > 0 && router.history.canGoBack()) {
      event.preventDefault();
      router.history.go(-steps);
    }
  };
  if (
    reader &&
    (reader.scene !== 'hearth-ridge' ||
      reader.pier !== undefined ||
      reader.sourceIndex !== undefined ||
      loc.state.fromScenery)
  ) {
    const { scene } = reader;
    const pier = reader.pier !== undefined;
    const subject = pier ? undefined : readingSubject(scene);
    const fallback = subject
      ? landscapeHref(subject.place, edition, subject.look)
      : pier
        ? skylineHref('harbor', edition)
        : scene === 'earth-orbit'
          ? orbitHref(edition)
          : scene === 'atlas-orbit'
            ? skylineHref('atlas', edition)
            : scene === 'hearth-ridge'
              ? '/about?space=earth'
              : scene === 'comet-orbit'
                ? '/products'
                : universeHref(edition);
    const name = reader.pier?.ride
      ? t('worlds.voyage.backOnBoard')
      : pier
        ? t('worlds.voyage.port')
        : scene === 'archive-orbit'
          ? t('worlds.era.lookBack')
          : scene === 'earth-orbit'
            ? t('worlds.earthOrbit.backToOrbit')
            : scene === 'orbital-cosmos'
              ? t('worlds.universe')
              : scene === 'atlas-orbit'
                ? t('worlds.voyage.atlas')
                : sceneNameIn(scene, locale);
    return (
      <LocaleLink
        className="world-breadcrumb"
        data-origin-scene={reader.pier?.ride ? 'boat' : pier ? 'harbor' : (subject?.look ?? subject?.place ?? scene)}
        to={fallback}
        onClick={revisit}
      >
        <ArrowLeft size={14} aria-hidden />
        {name}
      </LocaleLink>
    );
  }
  if (isCollectionPlace(via) && !path.startsWith('worlds/')) {
    const look = lookFor(via, query.get('fromLook'));
    return (
      <LocaleLink
        className={journal ? 'memory-rejoin' : 'world-breadcrumb'}
        data-origin-scene={look ?? via}
        to={landscapeHref(via, edition, look)}
        onClick={revisit}
      >
        <ArrowLeft size={14} aria-hidden />
        {journal
          ? t(via === 'saturn' ? 'worlds.era.back' : 'worlds.era.lookBack')
          : look
            ? lookLabel(look, locale, 'title')
            : t('worlds.places.' + via)}
      </LocaleLink>
    );
  }
  if (path === 'about' && edition === 'private') {
    return (
      <LocaleLink className="world-breadcrumb" to={orbitHref('private')}>
        <ArrowLeft size={14} aria-hidden />
        {t('worlds.earthOrbit.backToOrbit')}
      </LocaleLink>
    );
  }
  const requested = (loc.search as Record<string, unknown>).space;
  const parentId = isWorldId(requested) ? requested : worldForPath(path);
  const parent =
    world || path === 'products' ? undefined : data?.filter(isBoundWorld).find((item) => item.id === parentId);
  const destination = parent ? worldDestination(parent) : '/';
  return (
    <LocaleLink className="world-breadcrumb" to={destination}>
      <ArrowLeft size={14} aria-hidden />
      {parent ? t('worlds.back', { name: parent.title }) : t('worlds.universe')}
    </LocaleLink>
  );
}
