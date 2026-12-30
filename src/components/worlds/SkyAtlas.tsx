import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ArrowLeft, Globe2, LockKeyhole } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { LocaleLink } from '@/i18n/locale-link';
import { useReadingAtlas } from '@/data/readingPlan';
import { worldsQuery } from '@/data/worlds';
import { useSiteConfig } from '@/data/siteConfig';
import { subscribeLandmarkProjections } from '@/store/evermeStage';
import {
  isBoundWorld,
  isLandscapePlace,
  landscapeHref,
  orbitHref,
  skylineHref,
  universeHref,
  WORLD_IDS,
  WORLD_LANDMARK,
  type CollectionEdition,
} from '@/lib/worlds';
import './SkyAtlas.css';

export function SkyAtlas({ edition }: { edition: CollectionEdition }) {
  const { t } = useTranslation();
  const { isOwner } = useAuth();
  const personal = edition === 'private' && isOwner;
  const config = useSiteConfig();
  const { data } = useQuery(worldsQuery);
  const { data: atlas } = useReadingAtlas(personal);
  const anchorsRef = useRef<Record<string, HTMLAnchorElement | null>>({});
  useEffect(
    () =>
      subscribeLandmarkProjections((points) => {
        const width = document.documentElement.clientWidth;
        const height = window.innerHeight;
        // Measure all captions before moving any of them, including translated and wrapped names.
        const placements = [];
        for (const point of points) {
          const anchor = anchorsRef.current[point.key];
          if (!anchor) continue;
          const inset = anchor.offsetWidth / 2 + 8;
          const x = Math.max(inset, Math.min(width - inset, point.x));
          const y = Math.max(Math.min(190, height / 3), Math.min(height - anchor.offsetHeight - 16, point.y));
          placements.push({ anchor, point, x, y });
        }
        for (const { anchor, point, x, y } of placements) {
          anchor.style.left = `${x}px`;
          anchor.style.top = `${y}px`;
          if (point.bodyX !== undefined && point.bodyY !== undefined) {
            anchor.style.setProperty('--body-x', `${point.bodyX - x}px`);
            anchor.style.setProperty('--body-y', `${point.bodyY - y}px`);
          }
        }
      }),
    [],
  );

  const other = personal ? 'public' : 'private';
  return (
    <section className="universe-home sky-atlas" data-edition={edition} aria-label={t('worlds.navigation')}>
      <header className="atlas-heading">
        <LocaleLink className="world-breadcrumb" to={universeHref(edition)}>
          <ArrowLeft size={15} aria-hidden />
          {t('worlds.universe')}
        </LocaleLink>
        <h1>{t('worlds.voyage.atlas')}</h1>
      </header>
      <nav className="universe-portals" aria-label={t('worlds.navigation')}>
        {WORLD_IDS.map((id) => {
          const bound = data?.filter(isBoundWorld).find((w) => w.id === id);
          // The previous resource count describes the old collection.
          // A date lens can show many records even if that collection is empty.
          const temporal = id === 'saturn' || id === 'blackhole';
          const count =
            personal && !temporal
              ? atlas?.places
                  .filter((entry) => (id === 'earth' ? isLandscapePlace(entry.scene) : entry.scene === id))
                  .reduce((n, entry) => n + entry.count, 0)
              : undefined;
          const name =
            id === 'earth'
              ? t('worlds.personalHome', { author: config.author || config.name })
              : temporal
                ? t(id === 'saturn' ? 'worlds.era.orbit' : 'worlds.era.lookBack')
                : !personal && bound?.resource.title
                  ? bound.resource.title
                  : t('worlds.carrier.' + id);
          const address =
            id === 'earth'
              ? bound || personal
                ? orbitHref(edition)
                : landscapeHref('valley')
              : landscapeHref(id, edition);
          const title = t('worlds.celestial.' + id) + ' · ' + (count ?? t('worlds.names.' + id));
          return (
            <LocaleLink
              key={id}
              to={address}
              className={'universe-portal portal-' + id}
              ref={(el) => {
                anchorsRef.current[WORLD_LANDMARK[id]] = el;
              }}
              aria-label={title + ' · ' + name}
            >
              <span className="world-eyebrow">{title}</span>
              <strong>{name}</strong>
              <span className="portal-action">
                <ArrowUpRight size={16} aria-hidden />
              </span>
            </LocaleLink>
          );
        })}
      </nav>
      {isOwner && (
        <LocaleLink className="universe-edition" to={skylineHref('atlas', other)}>
          {personal ? <Globe2 size={14} aria-hidden /> : <LockKeyhole size={14} aria-hidden />}
          {t(personal ? 'worlds.studio.editionPublic' : 'worlds.studio.editionPrivate')}
        </LocaleLink>
      )}
    </section>
  );
}
