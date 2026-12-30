import type { CollectionEdition } from '@/lib/worlds';
import type { SceneView } from '@/scenes/scene';
import type { EvermeSceneId } from '@/lib/evermeWorld';

// Per-view camera positions survive an excursion to the orbit, a project, or the study.
// No content, publication preferences or device settings live here.
const distances = new Map<EvermeSceneId, number>();
export const walkAt = (id: EvermeSceneId) => distances.get(id) ?? 0;
// An intentional tap on the spotted ray takes the same route as the
// keyboard-accessible link. Previews never subscribe to this action.
let dive: (() => void) | undefined;
export function watchRay(fn: () => void) {
  dive = fn;
  return () => {
    if (dive === fn) dive = undefined;
  };
}
export const diveFromRay = () => dive?.();
const seeking = new Set<EvermeSceneId>();
export function walkTo(id: EvermeSceneId, distance: number, scrub = false) {
  distances.set(id, Math.max(0, Math.min(1, distance)));
  if (scrub) seeking.add(id);
  else seeking.delete(id);
}

// The destination of a long gesture can be well ahead of the camera.
// Keep the two depth readouts independent when both views are rendering.
export const seekingDepth = (scene: EvermeSceneId) => seeking.has(scene);
type DepthListener = (walk: number, exit: number, companion?: SceneView['companion']) => void;
const gauges = new Map<EvermeSceneId, DepthListener>();
export function watchDepth(scene: EvermeSceneId, visit: DepthListener) {
  gauges.set(scene, visit);
  return () => {
    if (gauges.get(scene) === visit) gauges.delete(scene);
  };
}
export function reportDepth(scene: EvermeSceneId, walk: number, exit = 0, companion?: SceneView['companion']) {
  gauges.get(scene)?.(walk, exit, companion);
}

// The router already assigns each history entry a key. Use that key to
// find the previous angle or selection, without adding to the address or
// to persisted history. A fresh visit to the same address has a new key.
export function visitId(scope: string) {
  if (typeof window === 'undefined') return '';
  const state = window.history.state as { __TSR_key?: string; key?: string } | null;
  const id = state?.__TSR_key ?? state?.key;
  return id ? scope + '/' + id : '';
}
export function rememberVisit<T>(visits: Map<string, T>, visit: string, value: T | null) {
  if (!visit) return;
  visits.delete(visit);
  if (value !== null) visits.set(visit, value);
  const oldest = visits.keys().next();
  if (visits.size > 56 && !oldest.done) visits.delete(oldest.value);
}

export interface Crossing {
  from: EvermeSceneId;
  to: EvermeSceneId;
  reverse: boolean;
  origin?: 'port' | 'desk';
  restore?: boolean;
  phase: number;
  settle?: () => void;
  timer?: number;
  lastFrame?: number;
}

// Only the public canvas listens. The owner preview has a separate set of
// distances and must never take control of a reader's camera.
let crossing: Crossing | undefined;
const listeners = new Set<() => void>();
export const readCrossing = () => crossing;
export function watchCrossing(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function scrubTo(
  from: EvermeSceneId,
  to: EvermeSceneId,
  reverse: boolean,
  phase: number,
  arrive?: () => void,
  origin?: Crossing['origin'],
  restore = false,
) {
  const changed = crossing?.from !== from || crossing.to !== to || crossing.origin !== origin;
  if (changed && crossing?.timer) clearTimeout(crossing.timer);
  const next: Crossing = changed || !crossing ? { from, to, reverse, phase, origin, restore } : crossing;
  next.phase = phase;
  crossing = next;
  if (phase < 1) {
    if (next.timer) clearTimeout(next.timer);
    next.timer = undefined;
    next.settle = undefined;
  } else if (arrive && !next.settle) {
    // Keep the old route mounted until its last frame. A device without a
    // renderer can still use the landmarks and keyboard to reach the next stop.
    next.settle = arrive;
    // One long gesture can request the full flight or dive as well as the
    // passage beyond it. Keep the timeout for a missing renderer only.
    const deadline =
      from === 'look-night-drift' || from === 'tidal-inlet' || from === 'look-daybreak' || from === 'mirror-bay'
        ? 27800
        : 16500;
    // Let the active renderer finish the last stroke, even if the tab
    // was hidden. Only a missing renderer needs the fallback.
    const check = () => {
      if (crossing !== next || !next.settle) return;
      if (
        listeners.size &&
        (document.hidden || (next.lastFrame !== undefined && performance.now() - next.lastFrame < deadline))
      ) {
        next.timer = window.setTimeout(check, deadline);
      } else land(next);
    };
    next.timer = window.setTimeout(check, listeners.size ? deadline : 0);
  }
  if (changed) for (const listener of listeners) listener();
}
export function land(travel: Crossing) {
  if (crossing !== travel || !travel.settle) return;
  const arrive = travel.settle;
  if (travel.timer) clearTimeout(travel.timer);
  travel.settle = undefined;
  travel.timer = undefined;
  arrive();
}
export function endCrossing(from: EvermeSceneId) {
  if (crossing?.from !== from) return;
  if (crossing.timer) clearTimeout(crossing.timer);
  crossing = undefined;
  for (const listener of listeners) listener();
}

// Only a deliberate play action hands the next leg to a newly mounted
// controller. History, a copied link and a different edition start at rest.
export type VoyageMode = 'seasons' | 'cape' | 'sea';
interface NextLeg {
  mode: VoyageMode;
  scene: EvermeSceneId;
  edition: CollectionEdition;
  expires: number;
}
let leg: NextLeg | undefined;
export function passVoyage(mode: VoyageMode, scene: EvermeSceneId, edition: CollectionEdition) {
  leg = { mode, scene, edition, expires: Date.now() + 12000 };
}
export function interruptVoyage() {
  leg = undefined;
}
export function enterVoyage(
  scene: EvermeSceneId,
  edition: CollectionEdition | undefined,
  play: (mode: VoyageMode) => void,
) {
  const pass = leg;
  if (!pass) return;
  if (pass.scene !== scene || pass.edition !== edition || Date.now() > pass.expires) {
    interruptVoyage();
    return;
  }
  const frame = requestAnimationFrame(() => {
    if (pass !== leg) return;
    interruptVoyage();
    play(pass.mode);
  });
  return () => cancelAnimationFrame(frame);
}
