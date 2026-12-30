// SPDX-License-Identifier: AGPL-3.0-only
import { MathUtils, type Vector3 } from 'three';
import { harborStop } from '../voyage';

const { smoothstep, smootherstep, lerp } = MathUtils;
export const harborHeight = (phase: number) => 1 - smoothstep(phase, 0.291, 0.99);
export const pierHeight = harborHeight(harborStop);
export const portVisible = (height: number) => height > 0.52 && height < harborHeight(0.549);

// Phase, eye, horizontal and vertical slopes of the sightline. Follow the
// same tower from above, then pull away over water. Ease past the bow lamp
// before resuming the actual berth pose (which depends on the screen).
const keys = [
  [0.291, 36, 64, -31, -0.782, -1.204],
  [0.349, 29, 39, -46, -0.774, -0.969],
  [0.381, 21, 16.2, -59, -0.834, -0.576],
  [0.403, 15.7, 6.63, -64, -0.833, -0.174],
  [0.417, 13.8, 4.12, -58.6, -0.598, -0.069],
  [0.435, 15.2, 2.32, -40, -0.399, -0.023],
  [0.455, 19.7, 1.05, -12, -0.292, -0.004],
  [0.473, 21.3, 0.525, 9.6, -0.277, 0.004],
  [0.488, 19.6, 0.18, 20.5, -0.337, 0.009],
  [0.501, 17.4, 0.026, 24.35, -0.519, -0.016],
  [0.512, 16.31, 0.074, 26.1, -0.571, -0.023],
  [0.528, 16, 0.366, 28.47, -0.491, 0.007],
  [harborStop, 16, 0.998, 32, -0.451, 0.023],
];
for (const row of keys) row[0] = 1 - harborHeight(row[0]);

// Monotone cubic Hermite tangents, adapted from the gallery's traverse
// camera. A conventional spline can overshoot the water or double back.
// Evaluate absolute position even on a reversal or a resumed tab.
const tangents = keys.map((row, i) =>
  row.map((_, k) => {
    const slope = (j: number) => (keys[j + 1][k] - keys[j][k]) / (keys[j + 1][0] - keys[j][0]);
    if (!i) return slope(0);
    if (i === keys.length - 1) return slope(i - 1);
    const a = slope(i - 1);
    const b = slope(i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }),
);

export function overTheBay(height: number, aspect: number, eye: Vector3, aim: Vector3, pan: number, tilt: number) {
  const u = 1 - height;
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1][0] < u) i++;
  const a = keys[i],
    b = keys[i + 1];
  const duration = b[0] - a[0];
  const f = MathUtils.clamp((u - a[0]) / duration, 0, 1);
  const sample = (k: number) =>
    lerp(a[k], b[k], f * f * (3 - 2 * f)) + duration * f * (1 - f) * lerp(tangents[i][k], -tangents[i + 1][k], f);

  const phone = 1 - smoothstep(aspect, 0.49, 1.32);
  const tower = smoothstep(height, harborHeight(0.464), harborHeight(0.417));
  const bow = 1 - smoothstep(height, harborHeight(0.51), harborHeight(0.479));
  const settle = 1 - smootherstep(height, pierHeight, harborHeight(0.498));
  // Back away from the bow at a steady apparent speed. The portrait
  // landing is much farther offshore, but the light stays in the frame.
  const ratio = Math.max(1.01, (eye.z - 21.3) / 5);
  const dolly = Math.expm1(settle * Math.log(ratio)) / (ratio - 1);
  const depth = eye.z - aim.z;
  const bearing =
    sample(4) +
    phone *
      (0.105 * tower - 0.036 * bow + 0.071 * bow * smootherstep(u, 1 - harborHeight(0.51), 1 - harborHeight(0.52)));
  const slope = sample(5) + 0.017 * phone * tower;
  const yaw = lerp(bearing + 0.014 * pan, (aim.x - eye.x) / depth, settle);
  const pitch = lerp(slope + 0.009 * tilt, (aim.y - eye.y) / depth, settle);
  eye.set(lerp(sample(1), eye.x, dolly), lerp(sample(2), eye.y, dolly), lerp(sample(3), eye.z, dolly));
  aim.set(eye.x + yaw * depth, eye.y + pitch * depth, eye.z - depth);
}
