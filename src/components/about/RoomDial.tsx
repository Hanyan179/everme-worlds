// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { visitId, rememberVisit } from '@/store/landscapeWalk';

const bearings = new Map<string, number>();

// One responsive turn through the glass. The browser keeps ordinary
// vertical scrolling and pinch zoom anywhere on the introduction.
export function RoomDial({
  bearing,
  personal,
  listening,
  shelf,
  painting,
}: {
  bearing: RefObject<number>;
  personal: boolean;
  listening: boolean;
  shelf: boolean;
  painting: boolean;
}) {
  const sliderRef = useRef<HTMLInputElement>(null);
  const { t } = useTranslation();
  // Snap the two buttons to things a visitor can actually visit. Keep the
  // continuous bearing in a ref so dragging never renders the entire page.
  const [edge, setEdge] = useState(0);
  const [direction, setDirection] = useState(0);
  const sights = [
    ...(shelf ? [{ at: -68, name: t('worlds.voyage.shelf') }] : []),
    ...(listening ? [{ at: -51, name: t('worlds.voyage.player') }] : []),
    { at: 0, name: t('worlds.voyage.roomCenter') },
    ...(painting ? [{ at: 32, name: t('worlds.voyage.painting') }] : []),
  ];
  const hasStops = personal && sights.length > 1;
  const closest = Math.max(
    0,
    sights.findIndex((s) => s.at === direction),
  );
  const aim = useCallback(
    (degrees: number) => {
      const input = sliderRef.current;
      if (!input) return;
      input.value = String(degrees);
      bearing.current = input.valueAsNumber;
    },
    [bearing],
  );
  const highlight = useCallback(() => {
    const value = bearing.current;
    setEdge(value <= -68 ? -1 : value >= 32 ? 1 : 0);
    setDirection(
      value < -26
        ? shelf && (value < -59 || !listening)
          ? -68
          : listening
            ? -51
            : 0
        : painting && value > 15
          ? 32
          : 0,
    );
  }, [bearing, listening, shelf, painting]);
  const point = useCallback(
    (degrees: number) => {
      aim(degrees);
      highlight();
    },
    [aim, highlight],
  );
  useLayoutEffect(() => {
    // Capture this entry before the browser navigates. Back can return
    // to a room without a hash after it was turned by hand.
    const visit = visitId('room');
    const heading = () => {
      if (location.hash === '#home-shelf') return -68;
      if (location.hash === '#home-painting') return 32;
      if (location.hash === '#home-player') return -51;
      return bearing.current;
    };
    // The shared canvas may draw before the next animation callback.
    // Restore the physical direction now. Only the text highlight can wait.
    aim(bearings.get(visit) ?? heading());
    const frame = requestAnimationFrame(highlight);
    const faceObject = () => point(heading());
    window.addEventListener('hashchange', faceObject);
    return () => {
      cancelAnimationFrame(frame);
      rememberVisit(bearings, visit, bearing.current);
      window.removeEventListener('hashchange', faceObject);
    };
  }, [aim, bearing, highlight, point]);
  useEffect(() => {
    const input = sliderRef.current;
    const area = input?.closest('header');
    if (!area || !input) return;
    let pointer: number | undefined;
    let start = 0;
    let angle = 0;
    const grab = (event: PointerEvent) => {
      if (
        !event.isPrimary ||
        event.button !== 0 ||
        !(event.target instanceof Element) ||
        event.target.closest('input, button, a, p, h1')
      )
        return;
      pointer = event.pointerId;
      start = event.clientX;
      angle = bearing.current;
      area.setPointerCapture(pointer);
    };
    const turn = (event: PointerEvent) => {
      if (pointer !== event.pointerId) return;
      point(angle - ((event.clientX - start) * 90) / Math.max(320, area.clientWidth));
    };
    const end = () => {
      pointer = undefined;
    };
    area.addEventListener('pointerdown', grab);
    area.addEventListener('pointermove', turn);
    area.addEventListener('lostpointercapture', end);
    return () => {
      area.removeEventListener('pointerdown', grab);
      area.removeEventListener('pointermove', turn);
      area.removeEventListener('lostpointercapture', end);
    };
  }, [bearing, point]);
  const jump = (step: number) => {
    if (!hasStops) return point(bearing.current + step * 24);
    const at = bearing.current;
    const next = step < 0 ? [...sights].reverse().find((s) => s.at < at) : sights.find((s) => s.at > at);
    point(next?.at ?? (step < 0 ? -68 : 32));
  };
  return (
    <div className="room-bearing">
      {hasStops && (
        <nav className="room-objects" aria-label={t('worlds.voyage.lookAround')}>
          {sights.map(({ at, name }) => (
            <button
              key={at}
              type="button"
              aria-pressed={at === direction}
              aria-label={t('worlds.voyage.roomFacing', { name })}
              onClick={() => point(at)}
            >
              {name}
            </button>
          ))}
        </nav>
      )}
      <button type="button" aria-label={t('worlds.voyage.turnLeft')} disabled={edge === -1} onClick={() => jump(-1)}>
        <ChevronLeft aria-hidden size={17} />
      </button>
      <input
        ref={sliderRef}
        type="range"
        aria-label={t('worlds.voyage.lookAround')}
        aria-valuetext={hasStops ? sights[closest].name : undefined}
        title={t('worlds.voyage.lookAround')}
        min="-68"
        max="32"
        step="1"
        defaultValue="0"
        onChange={(e) => point(e.currentTarget.valueAsNumber)}
        onDoubleClick={() => point(0)}
      />
      <button type="button" aria-label={t('worlds.voyage.turnRight')} disabled={edge === 1} onClick={() => jump(1)}>
        <ChevronRight aria-hidden size={17} />
      </button>
    </div>
  );
}
