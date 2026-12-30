// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { VoyagePause } from './VoyagePause';
import { ArrowLeft, ArrowRight, Waves, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { useLocale, localizedPath } from '@/hooks/useLocale';
import { boatHref, type CollectionEdition } from '@/lib/worlds';
import { seaProgress, oarStrokes, boatSeat, boatBerth } from '@/lib/voyage';
import { markRide, moveBoat } from '@/store/arrivalLens';
import { bindSceneDrag } from '@/scenes/gesture';
import { readCrossing, scrubTo, endCrossing, passVoyage, watchDepth } from '@/store/landscapeWalk';

const sky = 'orbital-cosmos';

// Both banks have a seat at the same height over the same bow. The guest
// controls the distance between them. Only stepping ashore changes pages.
export function HarborRide({
  edition,
  onReturn,
  still,
  initialDistance = 0,
}: {
  edition: CollectionEdition;
  onReturn: () => void;
  still: boolean;
  initialDistance?: number;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const locale = useLocale();
  const strokes = still ? 2 : oarStrokes;
  const deckRef = useRef<HTMLElement>(null);
  const oarRef = useRef<HTMLButtonElement>(null);
  const [distance, setDistance] = useState(initialDistance);
  const [landing, setLanding] = useState(false);
  const [cruise, setCruise] = useState<'playing' | 'paused'>();
  const shownRef = useRef(0);
  const gaugeRef = useRef<SVGCircleElement>(null);
  useEffect(
    () =>
      watchDepth(sky, (phase) => {
        shownRef.current = phase;
        if (gaugeRef.current) gaugeRef.current.style.strokeDashoffset = String(1 - seaProgress('departure', phase));
      }),
    [],
  );
  const positionRef = useRef(initialDistance);
  const backRef = useRef(onReturn);
  useLayoutEffect(() => {
    markRide({ distance, still });
    return () => markRide();
  }, [distance, still]);
  useEffect(() => {
    backRef.current = onReturn;
  }, [onReturn]);

  const dock = useCallback(
    (through = false) => {
      if (readCrossing()?.phase === 1) return;
      setLanding(true);
      if (!still) setCruise(through ? 'playing' : undefined);
      if (still) {
        void navigate({ href: localizedPath(boatHref(edition), locale) });
        return;
      }
      scrubTo(
        sky,
        'tidal-inlet',
        false,
        1,
        () => {
          if (through) passVoyage('sea', 'tidal-inlet', edition);
          void navigate({ href: localizedPath(boatHref(edition), locale) }).finally(() => endCrossing(sky));
        },
        'port',
      );
    },
    [edition, locale, navigate, still],
  );
  const pause = useCallback(() => {
    if (cruise !== 'playing') return;
    const phase = Math.min(0.993, shownRef.current);
    positionRef.current = Math.max(0, Math.min(1, (phase - boatSeat) / (boatBerth - boatSeat)));
    setDistance(positionRef.current);
    setCruise('paused');
    scrubTo(sky, 'tidal-inlet', false, phase, undefined, 'port');
  }, [cruise]);
  const row = useCallback(
    (amount: number) => {
      setLanding(false);
      setCruise(undefined);
      const next = Math.round(Math.max(0, Math.min(1, positionRef.current + amount)) * 100000) / 100000;
      positionRef.current = next;
      setDistance(next);
      if (!still) moveBoat(next);
    },
    [still],
  );
  useEffect(() => {
    const el = deckRef.current;
    if (!el) return;
    if (!cruise) oarRef.current?.focus({ preventScroll: true });
    let firstStroke = true;
    const unbind = bindSceneDrag(
      el,
      (hit) => {
        if (hit.closest('button')) return null;
        firstStroke = true;
        return el;
      },
      (dy) => {
        if (firstStroke && dy < 0 && positionRef.current === 0) backRef.current();
        else if (firstStroke && dy > 0 && positionRef.current === 1) dock();
        else if (readCrossing()?.phase !== 1 || dy < 0) row(dy / Math.max(760, innerHeight * 1.73));
        firstStroke = false;
      },
    );
    let last = performance.now();
    const wheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || !event.deltaY || Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      event.preventDefault();
      const now = performance.now();
      const separate = now - last > 245;
      last = now;
      const pixels = event.deltaY * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? innerHeight : 1);
      if (separate && positionRef.current === 0 && pixels < 0) backRef.current();
      else if (separate && positionRef.current === 1 && pixels > 0) dock();
      else if (readCrossing()?.phase !== 1 || pixels < 0) row(pixels / 2740);
    };
    function key(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        document.querySelector('dialog[open],.snav.is-menu,.snav.is-more')
      )
        return;
      if (cruise && (event.key === ' ' || event.key === 'Escape')) {
        event.preventDefault();
        if (event.repeat) return;
        if (cruise === 'playing') pause();
        else if (event.key === ' ') dock(true);
        else backRef.current();
        return;
      }
      if (event.key === 'Escape') backRef.current();
      else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft' || event.key === 'PageUp') row(-1 / strokes);
      else if (event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'PageDown') {
        if (positionRef.current < 1) row(1 / strokes);
        else if (!event.repeat) dock();
      } else return;
      event.preventDefault();
    }
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      unbind();
      el.removeEventListener('wheel', wheel);
      window.removeEventListener('keydown', key);
    };
  }, [dock, row, strokes, cruise, pause]);
  const arrived = distance >= 1;
  return (
    <section
      ref={deckRef}
      className="harbor-ride"
      aria-labelledby="aboard-title"
      data-landing={landing}
      data-cruise={cruise}
      data-rest={still ? Math.round(distance * 2) : undefined}
    >
      <h1 id="aboard-title" className="sr-only">
        {t('worlds.voyage.boat')}
      </h1>
      {cruise && (
        <VoyagePause
          paused={cruise === 'paused'}
          gauge={gaugeRef}
          toggle={() => (cruise === 'paused' ? dock(true) : pause())}
          landmark={t('worlds.voyage.castOff')}
        />
      )}
      <button type="button" className="moor-back" onClick={onReturn}>
        <ArrowLeft size={15} aria-hidden />
        {t('worlds.voyage.cabinView')}
      </button>
      <div className="oar-row" style={{ '--crossed': distance } as CSSProperties}>
        <button type="button" ref={oarRef} onClick={() => (arrived || landing ? dock() : row(1 / strokes))}>
          <Waves size={19} aria-hidden />
          {t(landing ? 'worlds.voyage.landing' : arrived ? 'worlds.voyage.land' : 'worlds.voyage.paddle')}
        </button>
        {(!arrived || !still) && !landing && (
          <button type="button" className="moor-land" onClick={() => dock(!still)}>
            {still ? (
              <>
                {t('worlds.voyage.land')}
                <ArrowRight size={14} aria-hidden />
              </>
            ) : (
              <>
                <Play size={13} aria-hidden />
                {t('worlds.voyage.seaAdventure')}
              </>
            )}
          </button>
        )}
        <span aria-hidden className="oar-line" />
      </div>
    </section>
  );
}
