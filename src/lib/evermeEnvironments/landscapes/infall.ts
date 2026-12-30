// SPDX-License-Identifier: AGPL-3.0-only
import { MathUtils } from 'three';

// The scale is a location, never a stopwatch. A short stroke still has
// a precise end and a long one gains speed with the depth already reached.
export function infallRate(walk: number) {
  return 0.058 + 0.005 * MathUtils.smoothstep(walk, 0.022, 0.372) + 0.045 * MathUtils.smoothstep(walk, 0.347, 0.998);
}

// The first part blends smoothly through the plane of the disc. Then
// each successive stretch covers more space. Continue at the same speed
// past the last depth mark until the two distant lights come into focus.
export function alongTunnel(walk: number, exit: number) {
  const d = Math.max(0, walk - 0.416);
  const lead = d < 0.116 ? (d * d) / 0.232 : d - 0.058;
  return lead * (47.6 + 35.6 * lead) + 41.9 * exit;
}

export function exitRate(exit: number) {
  return 0.219 + 0.079 * MathUtils.smoothstep(exit, 0, 0.54) - 0.124 * MathUtils.smoothstep(exit, 0.552, 0.991);
}
