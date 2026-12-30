import type { EvermeSceneId } from '@/lib/evermeWorld';

// A destination key survives one in-tab transition. No IDs go into links, query strings or persistent storage.
const waypoints = new Map<string, { key: string; at: number; next?: string }>();
export function guideTo(dest: string, key: string, next?: string) {
  waypoints.clear();
  waypoints.set(dest, { key, at: Date.now(), next });
}
export function upcoming(dest: string) {
  const point = waypoints.get(dest);
  return point && Date.now() - point.at < 12000 ? point.key : undefined;
}
export function guidedPath(dest: string) {
  const key = upcoming(dest);
  const next = waypoints.get(dest)?.next;
  return key && next ? { key, next } : undefined;
}
export function arrived(dest: string) {
  waypoints.delete(dest);
}

// A visual cue carries only indexes. Never put titles, URLs or personal text in the WebGL state.
import type { CollectionCue } from '@/scenes/ensemble';
import type { ScenePick } from '@/scenes/scene';
export interface SceneProjection {
  slot: number;
  pick?: ScenePick;
  x: number;
  y: number;
  radius: number;
  opacity: number;
}
const empty: CollectionCue = { start: 0, count: 0, total: 0, focus: -1, hover: -1, chapter: 0, chapters: 0 };
interface Binding {
  cue: CollectionCue;
  draw: (points: readonly SceneProjection[]) => void;
  activate?: (pick: ScenePick) => void;
}
const bindings = new Map<EvermeSceneId, Binding>();
const listeners = new Set<() => void>();
export function watchCollectionSize(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const announceSize = () => {
  for (const notify of listeners) notify();
};
export function bindCollection(id: EvermeSceneId, draw: Binding['draw']) {
  const binding = { cue: empty, draw };
  bindings.set(id, binding);
  return () => {
    if (bindings.get(id) !== binding) return;
    bindings.delete(id);
    if (binding.cue.total) announceSize();
  };
}
export function updateCollection(id: EvermeSceneId, cue: CollectionCue, activate?: Binding['activate']) {
  const binding = bindings.get(id);
  if (!binding) return;
  const changed = binding.cue.total !== cue.total;
  binding.cue = cue;
  binding.activate = activate;
  if (changed) announceSize();
}
// A withdrawal or reorder between the last frame and pointerup must
// never open the record now occupying an old position.
export function pickCollection(id: EvermeSceneId, frame: CollectionCue, pick: ScenePick) {
  const binding = bindings.get(id);
  if (binding?.cue === frame && frame.total && frame.focus < 0) binding.activate?.(pick);
}
export function getCollection(id: EvermeSceneId) {
  return bindings.get(id)?.cue ?? empty;
}
export function projectCollection(id: EvermeSceneId, points: readonly SceneProjection[]) {
  bindings.get(id)?.draw(points);
}
