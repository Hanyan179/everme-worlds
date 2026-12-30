import type { EvermeSceneId } from '@/lib/evermeWorld';
import type { MotionFrame } from '@/scenes/ensemble';

type Motion = NonNullable<MotionFrame['crossing']>;
export const opticalPaths = {
  window: 1,
  starlight: 2,
  orbit: 3,
  clock: 4,
  meadow: 5,
  dawn: 6,
  surface: 7,
  return: 8,
  thaw: 9,
  page: 10,
  rail: 11,
  boarding: 12,
  descent: 13,
  jetty: 14,
  shelf: 15,
  grove: 16,
  stargaze: 17,
  cluster: 18,
  needle: 19,
  panel: 20,
} as const satisfies Partial<Record<Motion, number>>;
const routes: [EvermeSceneId, EvermeSceneId, keyof typeof opticalPaths][] = [
  ['orbital-cosmos', 'hearth-ridge', 'window'],
  ['hearth-ridge', 'look-forest', 'shelf'],
  ['hearth-ridge', 'look-ink-flight', 'panel'],
  ['hearth-ridge', 'look-crosswind', 'page'],
  ['hearth-ridge', 'look-side-b', 'needle'],
  ['cascade-falls', 'look-forest', 'grove'],
  ['hearth-ridge', 'look-stars', 'stargaze'],
  ['saturn-orbit', 'look-stars', 'cluster'],
  ['hearth-ridge', 'workshop-orbit', 'starlight'],
  ['atlas-orbit', 'workshop-orbit', 'starlight'],
  ['workshop-orbit', 'saturn-orbit', 'orbit'],
  ['saturn-orbit', 'archive-orbit', 'clock'],
  ['cascade-falls', 'prairie-aurora', 'meadow'],
  ['alpine-peaks', 'cascade-falls', 'thaw'],
  ['hearth-ridge', 'look-sea-rail', 'page'],
  ['look-daybreak', 'look-sea-rail', 'dawn'],
  ['look-sea-rail', 'mirror-bay', 'rail'],
  ['look-sea-rail', 'cascade-falls', 'rail'],
  ['look-sea-rail', 'look-forest', 'rail'],
  ['look-sea-rail', 'prairie-aurora', 'rail'],
  ['look-sea-rail', 'alpine-peaks', 'rail'],
  ['hearth-ridge', 'tidal-inlet', 'jetty'],
  ['look-daybreak', 'mirror-bay', 'descent'],
  ['look-night-drift', 'hearth-ridge', 'surface'],
  ['archive-orbit', 'hearth-ridge', 'return'],
];
// Both maps contain the real Earth. The opening planet must occupy its
// projection before we reveal the remaining lights or interface.
export function sharesEarth(from: EvermeSceneId, to: EvermeSceneId) {
  const other = from === 'orbital-cosmos' ? to : to === 'orbital-cosmos' ? from : undefined;
  return other === 'earth-orbit' || other === 'atlas-orbit';
}

// Reversing direction crosses the same surface in the opposite order.
export function passageBetween(from: EvermeSceneId, to: EvermeSceneId, platform = false) {
  for (const [start, end, transition] of routes) {
    const name = platform && transition === 'page' && end === 'look-sea-rail' ? 'boarding' : transition;
    if (from === start && to === end) return { name, sign: 1 } as const;
    if (to === start && from === end) return { name, sign: -1 } as const;
  }
}
export type Handoff = ReturnType<typeof passageBetween>;

// Authored travel time in seconds. The same value limits the speed of a
// large gesture. Short, deliberate movements still follow the hand.
const seconds: Record<Motion, number> = {
  window: 5.314,
  starlight: 3.36,
  orbit: 3.4,
  clock: 6.63,
  meadow: 13.46,
  dawn: 3.92,
  descent: 4.34,
  surface: 14.85,
  return: 4.89,
  thaw: 11.68,
  page: 6.181,
  panel: 5.412,
  rail: 5.84,
  jetty: 6.24,
  shelf: 5.916,
  grove: 5.172,
  stargaze: 4.961,
  cluster: 4.874,
  needle: 4.86,
  boarding: 7.926,
  dive: 5.026,
  ring: 2.42,
  rise: 4.14,
};
export function transitionDuration(motion: Motion | undefined, ink: number, space: boolean) {
  if (motion) return seconds[motion];
  if (ink) return 2.87;
  return space ? 1.63 : 1.47;
}
