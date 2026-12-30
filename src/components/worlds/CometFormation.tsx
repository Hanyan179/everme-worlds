import { useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { LocaleLink } from '@/i18n/locale-link';
import { useWorldScene } from '@/contexts/worldScene';
import { FLIGHT_GROUP_SIZE, type CometFleet } from '@/lib/cometFleet';
import { spaceHref } from '@/lib/worlds';

const flightHref = (id: string, near: boolean) =>
  spaceHref('/products/' + encodeURIComponent(id), 'comet') + (near ? '&view=near' : '');

/** The hit targets follow the drawn ships. The adjacent text list works with keyboard, touch and without WebGL. */
export function ShuttleTargets({ fleet, detailId }: { fleet: CometFleet; detailId?: string }) {
  const { t } = useTranslation();
  const { closeUp, setCloseUp, pointAtShuttle } = useWorldScene();
  const targetsRef = useRef(new Map<string, HTMLElement>());
  const layerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!pointAtShuttle || !layerRef.current) return;
    const element = layerRef.current;
    let box = element.getBoundingClientRect();
    const measure = () => {
      box = element.getBoundingClientRect();
    };
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    window.addEventListener('scroll', measure, { passive: true });
    pointAtShuttle.current = (id, x, y, visible) => {
      const node = targetsRef.current.get(id);
      if (!node) return;
      const left = x - box.left,
        top = y - box.top;
      const inIllustration = box.width < 768 ? top > box.height * .075 && top < box.height * .53 : left > box.width * .40;
      node.toggleAttribute('data-visible', visible && inIllustration && left < box.width && top > 0 && top < box.height);
      node.style.transform = 'translate3d(' + left.toFixed(2) + 'px,' + top.toFixed(2) + 'px,0) translate(-50%,-50%)';
    };
    return () => {
      pointAtShuttle.current = null;
      observer?.disconnect();
      window.removeEventListener('scroll', measure);
    };
  }, [pointAtShuttle]);
  return (
    <div ref={layerRef} className="comet-targets">
      {fleet.formation.map((p) => {
        const bind = (node: HTMLElement | null) => {
          if (node) targetsRef.current.set(p.id, node);
          else targetsRef.current.delete(p.id);
        };
        const caption = (
          <span className="comet-target-name" aria-hidden>
            {p.name}
          </span>
        );
        return p.id === detailId ? (
          <button
            key={p.id}
            ref={bind}
            data-project={p.id}
            className="comet-target is-current"
            type="button"
            aria-label={t(closeUp ? 'worlds.wideView' : 'worlds.inspectShuttle', { name: p.name })}
            aria-pressed={closeUp}
            onClick={() => setCloseUp(!closeUp)}
          >
            {caption}
          </button>
        ) : (
          <LocaleLink
            key={p.id}
            ref={bind}
            className="comet-target"
            data-project={p.id}
            aria-label={t('worlds.inspectShuttle', { name: p.name })}
            to={flightHref(p.id, true)}
          >
            {caption}
          </LocaleLink>
        );
      })}
    </div>
  );
}

export function CometFormationNav({ fleet }: { fleet: CometFleet }) {
  const { t } = useTranslation();
  const { closeUp } = useWorldScene();
  if (fleet.members.length < 2) return null;
  const previous = fleet.offset > 0 ? fleet.members.at(fleet.offset - FLIGHT_GROUP_SIZE) : undefined;
  const next = fleet.members.at(fleet.offset + FLIGHT_GROUP_SIZE);
  return (
    <nav className="comet-formation-nav" aria-label={t('worlds.formation')}>
      <div className="comet-formation-head">
        <span>{t('worlds.formation')}</span>
        {fleet.members.length > FLIGHT_GROUP_SIZE && (
          <div className="comet-flight-paging">
            {previous && (
              <LocaleLink to={flightHref(previous.id, false)} aria-label={t('worlds.previousFormation')}>
                <ChevronLeft size={15} aria-hidden />
              </LocaleLink>
            )}
            <span>
              {fleet.offset + 1}–{fleet.offset + fleet.formation.length} / {fleet.members.length}
            </span>
            {next && (
              <LocaleLink to={flightHref(next.id, false)} aria-label={t('worlds.nextFormation')}>
                <ChevronRight size={15} aria-hidden />
              </LocaleLink>
            )}
          </div>
        )}
      </div>
      <ul>
        {fleet.formation.map((p) => (
          <li key={p.id}>
            {p.id === fleet.current.id ? (
              <span aria-current="page">{p.name}</span>
            ) : (
              <LocaleLink to={flightHref(p.id, closeUp)}>{p.name}</LocaleLink>
            )}
          </li>
        ))}
      </ul>
      {fleet.members.length > FLIGHT_GROUP_SIZE && (
        <LocaleLink className="comet-all" to={spaceHref('/products', 'comet')}>
          {t('profile.allProducts')} ↗
        </LocaleLink>
      )}
    </nav>
  );
}
