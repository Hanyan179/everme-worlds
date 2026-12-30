import { useEffect, useRef, useState } from 'react';
import { EARTH_PLACE_SPECS } from '@/lib/evermeEnvironments/earthPlaces';
import type { EarthPlace } from '@/lib/worlds';
import { subscribeEarthPlaceProjections, type EarthPlaceProjection } from '@/store/evermeStage';

interface Viewport {
  w: number;
  h: number;
}

function arrangeBeacons(
  projections: readonly EarthPlaceProjection[],
  viewport: Viewport,
  selectedId: EarthPlace | null,
  compactStats: boolean,
) {
  const isNarrow = viewport.w < 768 || viewport.h < 610 || (viewport.w <= 1120 && viewport.h >= viewport.w);
  const vw = viewport.w;
  const vh = viewport.h;
  const cardW = 236;
  const cardH = 98;
  const armX = 48;

  interface Rect {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  }
  const overlaps = (a: Rect, b: Rect) => a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;

  const hudZones: Rect[] = [
    { x1: 0, y1: 0, x2: vw, y2: 92 }, // top nav + margin
    { x1: 0, y1: 0, x2: 360, y2: 205 }, // top-left brand header
    { x1: 0, y1: vh - 86, x2: vw, y2: vh }, // bottom camera capsule & margin
    { x1: vw - 392, y1: vh - (compactStats ? 292 : 446), x2: vw, y2: vh }, // right stats & tree
  ];
  if (vw >= 1120) {
    hudZones.push({ x1: 0, y1: vh - 262, x2: 376, y2: vh }); // bottom-left telemetry dock
  }
  if (selectedId) {
    hudZones.push({ x1: vw - 392, y1: 76, x2: vw, y2: 516 }); // top-right inspector card
  }

  const placedCards: Rect[] = [];

  return EARTH_PLACE_SPECS.map((spec) => {
    const p = projections.find((item) => item.id === spec.id);
    if (!p || !p.visible) return null;

    let showCard = false;
    let chosenQuadX: 'left' | 'right' = p.x > vw * 0.5 ? 'left' : 'right';
    let chosenQuadY: 'up' | 'down' = p.y < vh * 0.4 ? 'down' : 'up';

    if (
      !isNarrow &&
      (!selectedId || selectedId === spec.id) &&
      p.facing > 0.16 &&
      p.x > 100 &&
      p.x < vw - 100 &&
      p.y > 90 &&
      p.y < vh - 96
    ) {
      const xPrefs: ('left' | 'right')[] = p.x > vw * 0.48 ? ['left', 'right'] : ['right', 'left'];
      const yPrefs: ('up' | 'down')[] = p.y < vh * 0.44 ? ['down', 'up'] : ['up', 'down'];

      outer: for (const qx of xPrefs) {
        for (const qy of yPrefs) {
          const rx1 = qx === 'right' ? p.x + armX : p.x - armX - cardW;
          const ry1 = qy === 'up' ? p.y - 64 : p.y + 16;
          const rect: Rect = { x1: rx1 - 6, y1: ry1 - 6, x2: rx1 + cardW + 6, y2: ry1 + cardH + 6 };
          if (rect.x1 < 12 || rect.x2 > vw - 12 || rect.y1 < 80 || rect.y2 > vh - 80) continue;
          const hitsHud = hudZones.some((z) => overlaps(rect, z));
          const hitsCard = placedCards.some((z) => overlaps(rect, z));
          const masksPoint = projections.some(
            (other) =>
              other.visible &&
              other.id !== spec.id &&
              other.x + 22 > rect.x1 &&
              other.x - 22 < rect.x2 &&
              other.y + 22 > rect.y1 &&
              other.y - 22 < rect.y2,
          );
          if (!hitsHud && !hitsCard && !masksPoint) {
            chosenQuadX = qx;
            chosenQuadY = qy;
            placedCards.push(rect);
            showCard = true;
            break outer;
          }
        }
      }
    }

    return { spec, p, showCard, quadX: chosenQuadX, quadY: chosenQuadY };
  }).filter((item): item is NonNullable<typeof item> => item !== null);
}

// Write the projected positions in the globe's own frame. Reconcile React only when
// a label enters or leaves the unobstructed area, never for fractional pixel drift.
export function useEarthBeacons(viewport: Viewport, selectedId: EarthPlace | null, compactStats: boolean) {
  const layerRef = useRef<HTMLDivElement>(null);
  const [labels, setLabels] = useState<readonly EarthPlace[]>([]);
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const dots = EARTH_PLACE_SPECS.map(({ id }) => layer.querySelector<HTMLElement>(`[data-place="${id}"]`));
    let previous: string | undefined;
    return subscribeEarthPlaceProjections((points) => {
      const placements = arrangeBeacons(points, viewport, selectedId, compactStats);
      for (const [index, dot] of dots.entries()) {
        if (!dot) continue;
        const item = placements.find(({ spec }) => spec.id === EARTH_PLACE_SPECS[index].id);
        if (!item) {
          if (dot.dataset.quadX) delete dot.dataset.quadX;
          continue;
        }
        const { p, quadX, quadY } = item;
        if (dot.dataset.quadX !== quadX) dot.dataset.quadX = quadX;
        if (dot.dataset.quadY !== quadY) dot.dataset.quadY = quadY;
        dot.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
        dot.style.opacity = String(Math.max(0.32, Math.min(1, p.facing * 2.1)));
      }
      const visible = placements.filter((item) => item.showCard).map(({ spec }) => spec.id);
      const key = visible.join();
      if (key !== previous) {
        previous = key;
        setLabels(visible);
      }
    });
  }, [viewport, selectedId, compactStats]);
  return { layerRef, labels };
}
