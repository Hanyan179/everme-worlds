// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { expect, it } from 'vite-plus/test';
import { archive } from './archive';
import { readingGroups } from '@/scenes/reading';
import { placementCapacity } from '@/lib/landscapeCollection';

const frame = { time: 13, dt: 1 / 60, pan: 0.24, tilt: -0.19, reduced: true, enter: 0 };

it('crosses the disc, keeps looking ahead and retraces the same flight on reversal', () => {
  const place = archive();
  try {
    const { camera } = place;
    camera.aspect = 1.6;
    const pose = (at: number) => {
      place.update({
        ...frame,
        walk: Math.min(1, at),
        enter: Math.max(0, at - 1),
        crossing: at > 1 ? 'return' : undefined,
      });
      camera.updateMatrixWorld();
      return { eye: camera.position.clone(), direction: camera.getWorldDirection(new T.Vector3()), fov: camera.fov };
    };
    const track = Array.from({ length: 201 }, (_, i) => pose(i / 100));
    expect(track[0].eye.z).toBeGreaterThan(0);
    expect(track[100].eye.z).toBeLessThan(0);
    for (let i = 200; i >= 0; i--) {
      const back = pose(i / 100);
      expect(back.direction.z).toBeLessThan(0);
      expect(back.eye.distanceTo(track[i].eye)).toBeLessThan(1e-6);
      expect(back.direction.distanceTo(track[i].direction)).toBeLessThan(1e-6);
      expect(back.fov).toBeCloseTo(track[i].fov);
      if (i > 0) expect(back.eye.z).toBeLessThan(track[i - 1].eye.z);
    }
  } finally {
    place.dispose();
  }
});

it.each([
  [390, 844],
  [768, 566],
  [1440, 900],
])('keeps record centres clear of adjacent hit areas on the way in at %i × %i', (width, height) => {
  const place = archive();
  try {
    const { camera } = place;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const size = width < 768 ? 'portrait' : 'wide';
    for (const total of [3, 100]) {
      const groups = readingGroups(total, placementCapacity.blackhole[size]);
      const last = groups.at(-1);
      if (!last || !place.targets) throw new Error('Missing the last group of lights');
      const { start, end } = last;
      for (const walk of [0.0, 0.18, 0.26, 0.31, 0.4, 0.58, 0.75, 1]) {
        const cue = {
          total,
          start,
          count: end - start,
          chapter: groups.length - 1,
          chapters: groups.length,
          focus: -1,
          hover: -1,
        };
        place.update({ ...frame, cue, walk, time: 19.37 + walk * 7 });
        camera.updateMatrixWorld();
        const scale = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
        const offsets = place.targets.map((target) => {
          const p = target.anchor.getWorldPosition(new T.Vector3());
          const radius = T.MathUtils.clamp((target.size * scale) / p.distanceTo(camera.position), 22, 54);
          p.project(camera);
          expect(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z))).toBeLessThan(1);
          return { x: (p.x * width) / 2, y: (p.y * height) / 2, radius };
        });
        expect(offsets).toHaveLength(cue.count);
        for (const a of offsets)
          for (const b of offsets) {
            if (a === b) continue;
            expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThan(b.radius);
          }
      }
    }
  } finally {
    place.dispose();
  }
});
