// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { plumage } from './plumage';

type XYZ = [number, number, number];
type Ring = [z: number, y: number, radius: number, height: number];

// The bird faces -Z. All the vanes share the wing's joint coordinates
// so a feather stays seated when the wrist folds on the recovery stroke.
export function gullBody() {
  const xyz: number[] = [],
    marks: number[] = [],
    faces: number[] = [];
  function patch(across: number, along: number, part: number, at: (u: number, v: number) => XYZ, seed = 0) {
    const step = along + 1;
    for (let i = 0; i <= across; i++) {
      for (let j = 0; j <= along; j++) {
        const a = i / across,
          b = j / along;
        xyz.push(...at(a, b));
        marks.push(a, b, part, seed);
        if (i && j) {
          const n = xyz.length / 3 - 1;
          faces.push(n - 1 - step, n - step, n, n - 1 - step, n, n - 1);
        }
      }
    }
  }
  function contour(part: number, knots: Ring[], sides: number, x = 0) {
    // Sample the silhouette and both section radii together. Interpolate
    // them on the same parameter so the nape blends into the shoulders.
    const smooth = (i: number, k: number, u: number) => {
      const a = knots[Math.max(0, i - 1)][k],
        b = knots[i][k],
        c = knots[i + 1][k],
        d = knots[Math.min(knots.length - 1, i + 2)][k];
      return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    };
    patch((knots.length - 1) * 3, sides, part, (u, v) => {
      const a = u * (knots.length - 1),
        i = Math.min(Math.floor(a), knots.length - 2);
      const angle = v * Math.PI * 2;
      return [
        x + Math.max(0.0001, smooth(i, 2, a - i)) * Math.sin(angle),
        smooth(i, 1, a - i) + Math.max(0.0001, smooth(i, 3, a - i)) * Math.cos(angle),
        smooth(i, 0, a - i),
      ];
    });
  }
  function oval(kind: number, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    patch(9, 12, kind, (u, v) => {
      const r = Math.sin(u * Math.PI);
      return [
        x + rx * r * Math.sin(2 * Math.PI * v),
        y + ry * r * Math.cos(2 * Math.PI * v),
        z - rz * Math.cos(u * Math.PI),
      ];
    });
  }
  // The forehead runs out of the upper mandible, with a single low
  // crown. Continue the throat into the breast without a neck seam.
  contour(
    0,
    [
      [-0.447, 0.047, 0.001, 0.009],
      [-0.431, 0.047, 0.032, 0.027],
      [-0.408, 0.048, 0.047, 0.039],
      [-0.379, 0.051, 0.061, 0.052],
      [-0.351, 0.051, 0.068, 0.061],
      [-0.32, 0.048, 0.07, 0.065],
      [-0.279, 0.039, 0.068, 0.068],
      [-0.238, 0.024, 0.069, 0.075],
      [-0.184, 0.006, 0.083, 0.089],
      [-0.107, -0.006, 0.102, 0.106],
      [-0.032, -0.006, 0.108, 0.111],
      [0.061, 0.001, 0.104, 0.099],
      [0.16, 0.014, 0.086, 0.075],
      [0.224, 0.03, 0.069, 0.045],
      [0.304, 0.043, 0.038, 0.015],
      [0.33, 0.046, 0.002, 0.001],
    ],
    32,
  );
  contour(
    1,
    [
      [-0.591, 0.012, 0.0007, 0.0009],
      [-0.582, 0.019, 0.0037, 0.0048],
      [-0.564, 0.025, 0.0067, 0.0092],
      [-0.533, 0.03, 0.0097, 0.0118],
      [-0.499, 0.033, 0.013, 0.0134],
      [-0.457, 0.04, 0.019, 0.019],
      [-0.43, 0.046, 0.027, 0.023],
      [-0.416, 0.043, 0.036, 0.013],
      [-0.395, 0.041, 0.038, 0.002],
    ],
    20,
  );
  for (const side of [-1, 1]) {
    // The eye sits flush with the narrow cheek. Allow the lid to close
    // separately from the dark feather line behind it.
    oval(2, side * 0.065, 0.054, -0.355, 0.0049, 0.01165, 0.0141);
    oval(3, side * 0.0667, 0.054, -0.355, 0.0054, 0.0094, 0.0117);
    oval(4, side * 0.07162, 0.0573, -0.358, 0.00118, 0.0021, 0.00214);
    oval(5, side * 0.0179, 0.0457, -0.466, 0.0015, 0.0012, 0.0073);
    // Slender feet lie just beneath the tail in cruise.
    contour(
      6,
      [
        [0.139, -0.034, 0.002, 0.003],
        [0.198, -0.032, 0.007, 0.007],
        [0.242, -0.019, 0.006, 0.005],
        [0.293, -0.004, 0.009, 0.005],
        [0.321, -0.001, 0.014, 0.002],
        [0.326, 0.001, 0.001, 0.001],
      ],
      8,
      side * 0.044,
    );
  }
  // The outer tail feathers open into two long, slightly curved streamers.
  for (let i = -6; i <= 6; i++) {
    const k = i / 6;
    patch(
      10,
      5,
      7,
      (u, v) => {
        const span = 0.041 + 0.133 * u + 0.033 * u ** 2 * k ** 2;
        const width = 0.069 * Math.pow(Math.max(0.00001, Math.sin(Math.PI * (0.15 + u * 0.85))), 0.26);
        return [
          k * span + width * (v - 0.5),
          0.063 - 0.016 * k * k + 0.004 * Math.sin(v * Math.PI) - 0.021 * u + 0.023 * u * u + 0.0035 * Math.abs(k),
          0.153 + (0.274 + 0.237 * k ** 4) * u,
        ];
      },
      i + 6,
    );
  }
  for (const side of [-1, 1]) {
    // A shallow arch over the elbow and a second, swept section beyond
    // the carpal joint. Each spanwise section has its own airfoil.
    const shoulder = (x: number) =>
      0.052 +
      0.092 * Math.sin(Math.min(1.0, x / 0.752) * 1.506) -
      0.041 * Math.sin(7.42 * x) * Math.max(0, 0.76 - x) -
      0.091 * Math.max(x - 0.65, 0);
    const leading = (x: number) =>
      -0.102 - 0.148 * Math.sin(2.42 * x) + 0.021 * Math.cos(x * 6.421) + 0.543 * Math.max(0, x - 0.716) ** 1.36;
    const profile = (x: number, z: number) => {
      const v = T.MathUtils.clamp((z - leading(x)) / 0.428, 0, 1);
      return shoulder(x) + (0.042 - 0.019 * x) * Math.sin(Math.PI * Math.pow(v, 0.68)) - 0.067 * v;
    };
    // Continuous, convex leading edge. The back half tucks beneath
    // the two rows of pale upper coverts.
    patch(
      52,
      16,
      8,
      (u, v) => {
        const x = 0.049 + 1.087 * u;
        const chord = (0.227 + 0.081 * Math.cos(x * 3.37)) * (1 - 0.953 * u ** 6);
        const ang = 2 * Math.PI * v;
        const z = leading(x) + chord * (1 - Math.cos(ang)) * 0.5;
        return [side * x, profile(x, z) + 0.035 * (1 - u * 0.865) * Math.sin(ang), z];
      },
      side,
    );

    const feather = (
      part: number,
      order: number,
      x0: number,
      z0: number,
      x1: number,
      z1: number,
      width: number,
      level: number,
    ) => {
      const dx = x1 - x0,
        dz = z1 - z0,
        inv = 1 / Math.hypot(dx, dz);
      patch(
        part === 9 ? 13 : 7,
        5,
        part,
        (u, v) => {
          const tip = Math.pow(Math.max(0.0001, Math.sin((0.057 + 0.943 * u) * Math.PI)), part === 9 ? 0.522 : 0.31);
          const across = width * (v - 0.46) * tip;
          const x = x0 + u * dx + across * dz * inv;
          const z = z0 + u * dz - across * dx * inv + 0.009 * Math.sin(Math.PI * u);
          const y =
            profile(x, z) + level + 0.008 * (1 - u) * Math.sin(v * Math.PI) + 0.004 * (v - 0.45) - 0.012 * u * u;
          return [side * x, y, z];
        },
        order,
      );
    };
    // Pointed black primaries form a closed blade in a glide. The last
    // two separate slightly when the wing takes the load.
    const tips: readonly [number, number][] = [
      [1.414, 0.185],
      [1.383, 0.218],
      [1.328, 0.247],
      [1.257, 0.268],
      [1.184, 0.274],
      [1.105, 0.271],
      [1.026, 0.259],
      [0.947, 0.24],
      [0.87, 0.224],
      [0.797, 0.204],
    ];
    tips.forEach(([x, z], i) => {
      const root = 0.848 - 0.026 * i;
      feather(9, i, root, leading(root) + 0.024 + i * 0.015, x, z, 0.119 - 0.001 * i, 0.0015 * i);
    });
    for (let i = 0; i < 12; i++) {
      const t = i / 11,
        x = 0.581 - 0.466 * t;
      feather(
        10,
        i,
        x,
        leading(x) + 0.104,
        0.743 - 0.622 * t,
        0.194 + 0.057 * t + 0.009 * Math.sin(t * 6.18),
        0.093,
        0.012 + 0.003 * t,
      );
    }
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 19; i++) {
        const t = i / 18,
          x = 0.105 + 0.718 * t;
        const z = leading(x);
        feather(
          11 + row,
          i,
          x,
          z + 0.012,
          x + 0.027 + 0.166 * t,
          0.149 - 0.112 * row - 0.093 * Math.sin(t * 2.773) - 0.03 * t,
          0.083 + 0.027 * t,
          0.027 + 0.011 * row - 0.018 * t,
        );
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(faces);
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('vane', new T.Float32BufferAttribute(marks, 4));
  geo.computeVertexNormals();
  return geo;
}

export const gullSpan = 2.828;
export const billTip = [0, 0.012, -0.591] as const;
export function gull(parent: T.Object3D, geometry: T.BufferGeometry) {
  const feathers = plumage();
  const anchor = new T.Mesh(geometry, feathers.material);
  anchor.name = 'coastal-gull';
  anchor.frustumCulled = false;
  const beacon = new T.Object3D();
  beacon.position.set(0, 0.054, -0.355);
  anchor.add(beacon);
  parent.add(anchor);
  return { anchor, beacon, ...feathers };
}
export type Gull = ReturnType<typeof gull>;
