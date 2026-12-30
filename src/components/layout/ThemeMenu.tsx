import { useQuery } from '@tanstack/react-query';
import { useRouterState } from '@tanstack/react-router';
import { ArrowLeft, ArrowUpRight, BookOpen, Eclipse, Globe2, House, Mountain, Orbit, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/auth';
import { worldsQuery } from '@/data/worlds';
import { LocaleLink } from '@/i18n/locale-link';
import { isBoundWorld, skylineHref, orbitHref, landscapeHref, universeHref } from '@/lib/worlds';
import { revisitOpening } from '@/store/arrivalLens';

export function SkyPage({ onClose }: { onClose?: () => void }) {
  const { t } = useTranslation();
  const { data } = useQuery(worldsQuery);
  const { isOwner } = useAuth();
  const requested = useRouterState({ select: (s) => new URLSearchParams(s.location.searchStr).get('edition') });
  const edition = isOwner && requested === 'private' ? 'private' : 'public';
  const bound = data?.filter(isBoundWorld);
  const orbit = edition === 'private' || bound?.some((w) => w.id === 'earth');
  const featured = edition === 'public' ? bound?.find((w) => w.id === 'comet')?.resource.title : undefined;
  // Describe the actual landing. The historic planet bindings still belong
  // to the atlas. The ring and the black hole here open the two time views.
  const stops = [
    {
      icon: House,
      to: skylineHref('harbor', edition),
      title: t('worlds.voyage.city'),
      note: t('worlds.routeNote.home'),
    },
    {
      icon: Globe2,
      to: orbit ? orbitHref(edition) : landscapeHref('valley'),
      title: t(orbit ? 'worlds.orbit' : 'worlds.earthOrbit.places.valley.short'),
      note: t(orbit ? 'worlds.summaries.earth' : 'worlds.routeNote.valley'),
    },
    {
      icon: Mountain,
      to: landscapeHref('prairie', edition),
      title: t('worlds.earthOrbit.places.prairie.short'),
      note: t('worlds.routeNote.prairie'),
    },
    {
      icon: Sparkles,
      to: landscapeHref('comet', edition),
      title: t('worlds.places.comet'),
      note: featured ?? t('worlds.routeNote.comet'),
    },
    {
      icon: Orbit,
      to: landscapeHref('saturn', edition),
      title: t('worlds.era.orbit'),
      note: t('worlds.routeNote.saturn'),
    },
    {
      icon: Eclipse,
      to: landscapeHref('blackhole', edition),
      title: t('worlds.era.lookBack'),
      note: t('worlds.routeNote.blackhole'),
    },
  ];
  return (
    <nav className="snav-world-menu" aria-label={t('worlds.menu')}>
      <div className="snav-world-hubs">
        <LocaleLink
          to={universeHref(edition)}
          onClick={(event) => {
            revisitOpening(event);
            onClose?.();
          }}
        >
          <ArrowLeft size={16} aria-hidden />
          {t('worlds.universe')}
        </LocaleLink>
        <LocaleLink to={skylineHref('atlas', edition)} onClick={onClose}>
          {t('worlds.voyage.atlas')} <ArrowUpRight size={16} aria-hidden />
        </LocaleLink>
      </div>
      <div className="snav-world-stops">
        {edition === 'private' && (
          <a href="/admin/daily" onClick={onClose}>
            <BookOpen size={19} strokeWidth={1.5} aria-hidden />
            <span>
              <b>{t('worlds.daily')}</b>
              <small>{t('worlds.myUniverse')}</small>
            </span>
            <ArrowUpRight size={15} aria-hidden />
          </a>
        )}
        {stops.map(({ icon: Icon, to, title, note }) => (
          <LocaleLink
            key={to}
            to={to}
            onClick={(event) => {
              if (to === skylineHref('harbor', edition)) revisitOpening(event);
              onClose?.();
            }}
          >
            <Icon size={19} strokeWidth={1.5} aria-hidden />
            <span>
              <b>{title}</b>
              <small>{note}</small>
            </span>
            <ArrowUpRight size={15} aria-hidden />
          </LocaleLink>
        ))}
      </div>
    </nav>
  );
}
