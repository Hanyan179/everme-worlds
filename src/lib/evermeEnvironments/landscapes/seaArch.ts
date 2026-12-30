// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { carveLimestone } from '@/scenes/ocean/limestone';
import { random, noise } from './common';

export const channelX = -5.45;
export const archZ = -6.68;
const left = -25,
  far = -29,
  spacing = 0.279;
const width = 154,
  height = 74,
  rows = 153;
const atlasSize = 256;

export function inletTerrain() {
  const v: number[] = [],
    index: number[] = [];
  const rand = random(415738);
  carveLimestone(v, index, { spacing, origin: [left, -3.91, far], cells: [width, height, rows] }, (join) => {
    const rock = (x: number, y: number, z: number, w: number, h: number, d: number) =>
      join(x + channelX, y, z + archZ, w, h, d);
    // A wave-cut arch. The wall on the left continues into a headland,
    // while the thinner eastern stack stands apart from the bank.
    rock(-12.4, 1.2, -1, 7.43, 6.81, 7.13);
    rock(-12.93, 6.25, -1.42, 6.83, 6.284, 5.61);
    rock(-10.58, 9.93, -1.75, 4.77, 5.31, 4.38);
    rock(-9.84, 12.47, -1.71, 3.023, 3.24, 2.831);
    rock(-8.71, 6.37, 2.781, 3.07, 5.38, 2.615);
    rock(-8.265, 1.713, 2.257, 3.38, 3.51, 3.36);
    rock(-9.3, -0.59, 5.341, 4.13, 2.61, 2.664);
    rock(-10.12, 0.419, 9.363, 3.69, 2.71, 3.064);
    rock(-13.372, 0.38, 13.21, 4.671, 3.45, 3.423);
    rock(-15.98, 3.21, -12.88, 5.426, 8.31, 9.249);
    rock(-14.27, 0.78, -16.408, 6.334, 4.96, 5.16);
    rock(10.742, 1.842, 1.23, 5.26, 5.247, 4.937);
    rock(10.113, 6.153, 0.42, 4.314, 5.214, 3.87);
    rock(8.237, 3.49, -1.18, 3.547, 5.616, 4.12);
    rock(11.266, 9.87, -0.7, 2.755, 2.61, 2.071);
    rock(7.584, 0.305, 1.937, 2.53, 2.12, 2.44);
    rock(7.019, -0.41, 4.087, 2.42, 1.85, 2.334);
    rock(18.91, 2.31, -10, 4.71, 7.67, 8.971);
    rock(15.544, 0.84, -14.682, 4.389, 3.792, 3.671);
    for (let j = 0; j < 20; j++) {
      const u = j / 19;
      const x = -8.61 + 16.716 * u,
        y = 6.375 + 3.491 * Math.sin(Math.PI * u) + 0.41 * Math.sin(8.32 * u) - 0.78 * u;
      rock(x, y, 0.176 + 0.734 * Math.cos(4.71 * u), 1.793, 1.383 + 0.48 * Math.sin(9.76 * u + 0.2), 2.646 - 0.634 * u);
    }
    // Traces of the hard layers cut by spray, with irregular spacing.
    for (let i = 0; i < 46; i++) {
      const side = rand() > 0.5 ? 1 : -1;
      rock(
        side * (6.681 + 4.312 * rand()),
        -0.461 + 1.841 * rand(),
        0.926 + rand() * 4.39,
        1.19 + rand() * 0.741,
        0.322 + rand() * 0.672,
        1.53,
      );
    }
  });
  const g = new T.BufferGeometry();
  const positions = new Float32Array(v),
    faces = new Uint32Array(index);
  g.setAttribute('position', new T.BufferAttribute(positions, 3));
  g.setIndex(new T.BufferAttribute(faces, 1));
  g.computeVertexNormals();
  const normals = g.getAttribute('normal').array as Float32Array;
  const atlas = new Uint8Array(atlasSize * atlasSize * 4);
  const top = (x: number, z: number) => {
    const i = Math.floor(((x - left) * atlasSize) / 44),
      j = Math.floor(((z - far) * atlasSize) / 44);
    if (i < 1 || i >= atlasSize - 1 || j < 1 || j >= atlasSize - 1) return -1;
    return (j * atlasSize + i) * 4;
  };
  // A world-space canopy and shadow map. The projection follows the
  // oblique sun and also records rocks near the waterline for the surf.
  const leaves: number[] = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i],
      y = positions[i + 1],
      z = positions[i + 2];
    if (y < -0.27) continue;
    const t = top(x, z);
    if (t < 0) continue;
    const shifted = top(x - 0.431 * y, z + 0.579 * y);
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++) {
        const offset = (j * atlasSize + k) * 4;
        const key = t + offset;
        atlas[key] = Math.max(atlas[key], Math.round((y + 0.3) * 13.1));
        if (Math.abs(y) < 0.422) atlas[key + 2] = 255;
        const light = shifted + offset + 1;
        if (shifted >= 0) atlas[light] = Math.max(atlas[light], Math.round((y + 0.3) * 13.1));
      }
    if (y < 1.96 || normals[i + 1] < 0.523 || rand() < 0.598 || (Math.abs(x - channelX) < 4.54 && y < 9.61)) continue;
    const wet = noise(x * 0.481, z * 0.664, 2);
    if (wet > 0.482 || normals[i + 1] > 0.893)
      leaves.push(x, y, z, 0.087 + 0.936 * rand() ** 2 * (wet + 0.283), rand(), rand());
  }
  const stacks = karstCoast(leaves);
  return { positions, normals, faces, atlas, stacks, leaves: new Float32Array(leaves) };
}

// Several receding formations instead of a single wall at the horizon.
// Each stack has vertical faults and a ledge undercut by the same tide.
function karstCoast(leaves: number[]) {
  const r = random(43822),
    pos: number[] = [],
    indices: number[] = [];
  const peaks = [
    [-41, -41, 14.6, 18.4],
    [-29, -49, 8.14, 14.51],
    [-22, -48, 4.71, 8.919],
    [-18.6, -49, 2.79, 11.616],
    [-13.83, -51, 2.367, 5.338],
    [-10.61, -52, 1.89, 2.298],
    [-29, -24, 7.8, 9.34],
    [6.1, -53, 5.291, 6.1],
    [12.36, -57, 7.3, 12.29],
    [17.133, -49.17, 4.683, 19.6],
    [16.638, -43.026, 3.54, 6.23],
    [12.443, -40.71, 1.876, 3.93],
    [11.847, -38.32, 1.345, 1.29],
    [21.431, -43, 7.41, 13.068],
    [25.37, -39, 8.9, 19.34],
    [31.645, -37, 7.4, 12.21],
    [33.76, -27.478, 5.14, 8.31],
    [31.62, -23.587, 3.62, 3.216],
    [35.782, -4.617, 6.47, 14.776],
    [35.684, -9.617, 5.38, 6.984],
    [33.571, -11.942, 3.61, 3.864],
    [37.941, 4.14, 12.4, 20.31],
    [-38, -89, 24, 19],
    [-18.491, -86, 7.31, 11.6],
    [-2.784, -89, 4.541, 7.634],
    [5.7, -96, 6.241, 13.26],
    [19.552, -111, 13.467, 17.49],
    [39.17, -84.43, 14.92, 19.365],
    [51.1, -70, 8.42, 22.38],
    [73.376, -54.9, 12.1, 9.46],
    [96, -44, 18, 11.38],
    [83, -17, 13.46, 14.37],
    [68, -1.93, 9.42, 23.712],
    [-28, -150, 36, 18],
    [7, -167, 24, 17],
    [25, -154, 23.78, 27],
    [48, -141, 27, 19],
    [59, -136, 21, 23],
    [94, -118, 34.776, 25.72],
    [134, -71, 24.479, 33],
    [157, -22, 31.771, 32.311],
  ];
  for (const [x, z, width, high] of peaks) {
    const f = r() * 57.43;
    const near = z > -68 && x < 44;
    const n = near ? 58 : 27,
      levels = near ? 32 : 17;
    const first = pos.length / 3;
    const lean = r() - 0.5;
    for (let j = 0; j <= levels; j++) {
      const v = j / levels,
        t = -1.217 + (1.217 + high) * v;
      const ledge = Math.exp(-(((t - 0.517) / 0.698) ** 2));
      const neck = 0.863 + 0.191 * Math.sin(5.1 * v + f);
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2,
          u = Math.sin(a),
          q = Math.cos(a);
        const taper = (1 - Math.pow(v, 2.518 + 2.191 * noise(u + 0.145, q - 0.78, 3))) ** 0.642;
        const ridge = noise(u * 3.74 + v * 0.433 + f, q * 2.86 + v * 0.414, 4);
        const crag = noise(f + u * 9.1 + v * 6.496, q * 8.682 - v * 6.34, 3);
        const d = width * taper * (neck + 0.945 * (ridge - 0.452) + 0.428 * (crag - 0.462) - 0.114 * ledge);
        const x0 = x + u * d + v * width * 0.414 * lean,
          z0 = z + q * d;
        const y = t * (0.847 + 0.316 * noise(x0 * 0.341, z0 * 0.273, 4)) + 0.282 * (crag - 0.479);
        pos.push(x0, y, z0);
        if (near && y > 1.268 && v > 0.322 && r() < 0.327 * v && crag > 0.342)
          leaves.push(x0, y, z0, 0.248 + 0.837 * r() ** 1.37, r(), r());
        const k = first + j * (n + 1) + i;
        if (j && i) indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1);
      }
    }
  }
  const g = new T.BufferGeometry(),
    positions = new Float32Array(pos),
    faces = new Uint32Array(indices);
  g.setAttribute('position', new T.BufferAttribute(positions, 3));
  g.setIndex(new T.BufferAttribute(faces, 1));
  g.computeVertexNormals();
  return { positions, faces, normals: g.getAttribute('normal').array as Float32Array };
}

export type InletTerrain = ReturnType<typeof inletTerrain>;
