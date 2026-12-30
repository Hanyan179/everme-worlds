import type { MouseEvent } from 'react';
import type { EarthPlace } from '@/lib/worlds';
import { boatBerth, boatSeat, harborStop } from '@/lib/voyage';
import { readCrossing, rememberVisit, scrubTo } from './landscapeWalk';

// The pier can also be reached by scrolling on /. Remember where this
// visit ended without writing the boat, progress or content to history.
export interface HarborView {
  bearing: number;
  ride?: { distance: number; still: boolean };
}
const moorings = new Map<string, HarborView>();
let ride: HarborView['ride'];
export function markRide(position?: HarborView['ride']) {
  ride = position;
}
export function moveBoat(distance: number) {
  scrubTo('orbital-cosmos', 'tidal-inlet', false, boatSeat + (boatBerth - boatSeat) * distance, undefined, 'port');
}
export function currentHarbor(): HarborView | undefined {
  const path = readCrossing();
  // The low-power harbor has no 3D projections to announce its arrival.
  const stopped =
    !current && path?.from === 'orbital-cosmos' && path.to === 'hearth-ridge' && path.phase === harborStop;
  return ride || current?.stage === 'port' || stopped ? { bearing: quayside, ride } : undefined;
}
export function leavePier(key: string, moored: boolean, reading?: HarborView) {
  rememberVisit(moorings, key, reading ?? (moored ? { bearing: quayside } : null));
}
export function mooringAt(key: string) {
  return moorings.get(key);
}

// Projected positions in viewport fractions. No content or geography is
// stored in the reader's history, and only the opening chapter listens.
export type ApproachMark = EarthPlace | 'station' | 'room' | 'bay';
export interface ApproachFrame {
  stage: 'sky' | 'earth' | 'descent' | 'port' | 'inside';
  walk: number;
  finishReturn?: () => void;
  marks: readonly { id: ApproachMark; x: number; y: number; width?: number; visible: boolean }[];
}
let rotate = 0;
let quayside = 0;
let current: ApproachFrame | undefined;
let onProject: ((frame: ApproachFrame) => void) | undefined;
let onReturn: ((toPier: boolean) => void) | undefined;

// A scroll from the stars to the house does not change the URL. In
// that case the router has no new history entry to reset the journey.
export function revisitOpening(event: MouseEvent<HTMLAnchorElement>) {
  if (
    !onReturn ||
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey
  )
    return;
  if (event.currentTarget.href !== window.location.href) return;
  event.preventDefault();
  onReturn(new URL(event.currentTarget.href).searchParams.get('view') === 'harbor');
}

export function listenArrival(visit: (frame: ApproachFrame) => void, reset: (toPier: boolean) => void, key: string) {
  quayside = mooringAt(key)?.bearing ?? 0;
  onProject = visit;
  onReturn = reset;
  if (current) visit(current);
  return () => {
    if (onProject === visit) {
      onProject = undefined;
      onReturn = undefined;
      rotate = 0;
      quayside = 0;
      current = undefined;
    }
  };
}
export function projectArrival(frame: ApproachFrame) {
  if (!onProject) return;
  current = frame;
  if (frame.stage === 'inside' || frame.stage === 'earth' || frame.stage === 'sky') quayside = 0;
  onProject(frame);
}
export function panAlongPier(delta: number) {
  if (current?.stage !== 'port') return false;
  quayside = Math.max(-1, Math.min(1, quayside + delta));
  return true;
}
export function viewOfPier() {
  return quayside;
}
export function turnPlanet(angle: number) {
  if (current?.stage !== 'earth') return false;
  rotate += angle;
  return true;
}
export function takeTurn() {
  const yaw = rotate;
  rotate = 0;
  return yaw;
}
export function currentStage() {
  return current?.stage;
}

type DeskObject = 'painting' | 'player' | 'shelf' | 'sketchbook' | 'notebook' | 'foldout';
const bindings = new Map<DeskObject, HTMLElement>();

export function trackDeskObject(id: DeskObject, target: HTMLElement) {
  bindings.set(id, target);
  return () => {
    if (bindings.get(id) === target) bindings.delete(id);
  };
}

// The actual four corners of each page determine the target, in CSS pixels.
// A cropped or edge-on object never leaves an invisible button on the paper.
export function showDeskObject(id: DeskObject, x = 0, y = 0, width = 0, height = 0) {
  const target = bindings.get(id);
  if (!target) return;
  const visible = width > 12 && height > 10 && x > 0.06 && x < 0.94 && y > 0.1 && y < 0.91;
  if (target.hidden === visible) target.hidden = !visible;
  if (!visible) return;
  if (id === 'painting') {
    const near = width > innerWidth * 0.374;
    if (target.hasAttribute('data-near') !== near) target.toggleAttribute('data-near', near);
  }
  const css = target.style;
  css.transform =
    'translate3d(' + (x * innerWidth).toFixed(1) + 'px,' + (y * innerHeight).toFixed(1) + 'px,0) translate(-50%,-50%)';
  const w = Math.max(44, Math.round(width)) + 'px';
  const h = Math.max(44, Math.round(height)) + 'px';
  if (css.width !== w) css.width = w;
  if (css.height !== h) css.height = h;
}
