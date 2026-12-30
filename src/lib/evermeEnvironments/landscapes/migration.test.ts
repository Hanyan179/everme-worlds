// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { expect, it } from 'vite-plus/test';
import { billTip } from '@/scenes/daybreak/gull';
import { flightFov, passingGull } from '@/scenes/daybreak/passage';
import { disposeScene, stillLife, type MotionFrame } from '@/scenes/scene';
import cloudSea from '@/scenes/looks/look-daybreak';
import { alongTunnel, exitRate, infallRate } from './infall';
import { readingCamera } from '../readingCamera';
import { autumn, autumnTerrain } from './autumn';
import { terrainHeight } from './common';
import { terrainGeometry } from './terrain';
import nightDrift from '@/scenes/looks/look-night-drift';
import { shelfHeight } from '@/scenes/ocean/reef';
import { approachSpeed, seaDepthAt } from '@/scenes/gesture';
import { echoBay } from './echoBay';
import { apparentDepth } from '@/scenes/ocean/eagleRay';

const seaLog = { ...stillLife, start: 0, count: 2, total: 2, chapters: 1 };
const flight: MotionFrame = { time: 16.261, dt: 1 / 60, walk: 0, enter: 1, tilt: 0.032, pan: -0.214 };
it('leaves room between the document outline and the passing bird, even when it turns toward the reader', () => {
  const stage = cloudSea();
  const { camera, scene } = stage;
  const frame = readingCamera();
  const beak = new T.Vector3();
  try {
    for (const [width, height, edge] of [
      [1024, 768, 788],
      [1440, 900, 1037],
      [1920, 1080, 1421],
    ]) {
      for (let i = 0; i <= 60; i++) {
        const walk = i / 60;
        camera.clearViewOffset();
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        frame.update('look-daybreak', width, height, true, false, walk, 1 / 60, false);
        frame.project(camera, 'look-daybreak', walk);
        stage.update({ ...flight, pan: 0.18, walk, enter: 0, time: 8 + 22 * walk, viewportHeight: height });
        camera.updateMatrixWorld();
        const bird = scene.getObjectByName('coastal-gull');
        if (!bird) throw Error('No guide');
        bird.localToWorld(beak.set(...billTip));
        beak.project(camera);
        expect((beak.x + 1) * 0.5 * width).toBeGreaterThan(edge + 12);
      }
    }
  } finally {
    stage.dispose();
  }
});
it.each([
  [1440, 900],
  [390, 844],
  [844, 390],
])('keeps the same bird across both cameras at %ix%i', (w, h) => {
  const hillside = new T.Scene(),
    shore = new T.Scene(),
    cloud = cloudSea();
  const c1 = new T.PerspectiveCamera(flightFov, w / h, 0.081, 420),
    c2 = new T.PerspectiveCamera(49, w / h, 0.04, 440);
  c1.position.set(4, 3, -2);
  c1.rotation.set(0.17, -0.26, 0);
  c2.position.set(-4, 7, 1);
  c2.rotation.set(0.23, 0.046, 0.02);
  cloud.camera.aspect = w / h;
  cloud.camera.updateProjectionMatrix();
  const hill = passingGull(hillside, c1, 'ridge');
  const bay = passingGull(shore, c2, 'cape');
  const project = (scene: T.Scene, camera: T.PerspectiveCamera) => {
    camera.updateMatrixWorld();
    const obj = scene.getObjectByName('coastal-gull');
    if (!obj) throw Error('Missing lead gull');
    const p = obj.getWorldPosition(new T.Vector3()).project(camera);
    const head = obj.children[0].getWorldPosition(new T.Vector3()).project(camera);
    return {
      visible: obj.visible,
      body: new T.Vector2((p.x * w) / 2, (p.y * h) / 2),
      head: new T.Vector2((head.x * w) / 2, (head.y * h) / 2),
    };
  };
  try {
    for (const u of [0.33, 0.465, 0.604, 0.646, 0.51, 0.31]) {
      cloud.update({ ...flight, crossing: 'rise', enter: 1 - u });
      hill({ ...flight, crossing: 'rise', walk: 1, enter: u });
      const a = project(hillside, c1),
        b = project(cloud.scene, cloud.camera);
      expect(a.visible && b.visible).toBe(true);
      expect(a.body.distanceTo(b.body)).toBeLessThan(1);
      expect(a.head.distanceTo(b.head)).toBeLessThan(1);
    }
    cloud.update({ ...flight, crossing: 'descent', walk: 1, enter: 0.73399 });
    const a = project(cloud.scene, cloud.camera);
    cloud.update({ ...flight, crossing: 'descent', walk: 1, enter: 0.73401 });
    bay({ ...flight, crossing: 'descent', walk: 0, enter: 1 - 0.73401 });
    const b = project(shore, c2);
    expect(a.visible && b.visible).toBe(true);
    expect(project(cloud.scene, cloud.camera).visible).toBe(false);
    expect(a.body.distanceTo(b.body)).toBeLessThan(1);
  } finally {
    cloud.dispose();
    disposeScene(hillside);
    disposeScene(shore);
  }
});

it('keeps the outer mooring in open water when selecting and releasing its sail', () => {
  const land = autumnTerrain();
  const shore = terrainGeometry(land.islands);
  const view = autumn({ ...land, crowns: new Uint8Array(4) });
  const { camera } = view;
  const bow = new T.Vector3(),
    sample = new T.Vector3();
  try {
    for (const aspect of [390 / 844, 1.0, 16 / 9]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      for (const focus of [-1, 1, -1]) {
        for (let i = 0; i < 31; i++) {
          view.update({
            ...flight,
            walk: 0.81,
            enter: 0,
            time: 42 + 0.21 * i,
            dt: 1 / 30,
            pan: 0.68,
            cue: { start: 0, chapter: 0, chapters: 1, count: 3, total: 3, hover: -1, focus },
          });
          const boat = view.targets?.[1].anchor.parent;
          if (!boat) throw Error('Mooring missing');
          boat.getWorldPosition(bow);
          for (let j = 0; j <= 16; j++) {
            sample.lerpVectors(camera.position, bow, j / 16);
            if (sample.z >= -2) continue;
            expect(sample.y - terrainHeight(shore, sample.x, sample.z)).toBeGreaterThan(0.07);
          }
        }
      }
    }
  } finally {
    view.dispose();
    shore.dispose();
  }
});

it('stays behind the same ray from the reef past the pod into the bells, including on rewind', () => {
  const sea = nightDrift();
  const ray = sea.scene.getObjectByName('spotted-eagle-ray');
  const shelf = sea.scene.getObjectByName('tidal-limestone');
  const whale = sea.scene.getObjectByName('blue-whale');
  if (!(ray instanceof T.Mesh) || !(ray.material instanceof T.ShaderMaterial) || !shelf || !whale)
    throw Error('Missing submerged guide, shelf or pod');
  const clarity = ray.material.uniforms.clarity as T.IUniform<number>;
  try {
    for (const aspect of [390 / 844, 1440 / 900, 844 / 390]) {
      const c = sea.camera;
      c.aspect = aspect;
      c.updateProjectionMatrix();
      const eyes: T.Vector3[] = [];
      const path: T.Vector3[] = [];
      const timeAt = (i: number) => 10 + i / (100 * approachSpeed('look-night-drift'));
      let lastWhaleX = Infinity;
      for (let i = 0; i <= 100; i++) {
        const walk = i / 100;
        sea.update({ ...flight, cue: seaLog, enter: 0, time: timeAt(i), walk });
        c.updateMatrixWorld();
        eyes.push(c.position.clone());
        path.push(ray.position.clone());
        expect(ray.visible).toBe(true);
        expect(clarity.value).toBeCloseTo(1, 4);
        const position = ray.position.clone().project(c);
        expect(Math.max(Math.abs(position.x), Math.abs(position.y))).toBeLessThan(0.66);
        expect(c.position.z - ray.position.z).toBeGreaterThan(3.8);
        if (i) {
          expect(c.position.z).toBeLessThan(eyes[i - 1].z);
          expect(ray.position.z).toBeLessThan(path[i - 1].z);
          expect(seaDepthAt(walk)).toBeGreaterThan(seaDepthAt((i - 1) / 100));
        }
        if (i < 51)
          expect(c.position.y - shelfHeight(c.position.x / shelf.scale.x, c.position.z)).toBeGreaterThan(0.32);
        if (i >= 55 && i <= 62) {
          expect(whale.visible).toBe(true);
          const pod = whale.getWorldPosition(new T.Vector3());
          expect(pod.x).toBeLessThan(lastWhaleX);
          lastWhaleX = pod.x;
          pod.project(c);
          expect(pod.y - position.y).toBeGreaterThan(0.2);
          expect(Math.max(Math.abs(pod.x), Math.abs(pod.y))).toBeLessThan(0.87);
        }
      }
      expect(eyes[0].z - eyes[34].z).toBeGreaterThan(11);
      expect(eyes[0].y - eyes[34].y).toBeLessThan(3);
      expect(eyes[0].z - eyes[100].z).toBeGreaterThan(41);
      for (let i = 100; i >= 0; i--) {
        sea.update({ ...flight, enter: 0, time: timeAt(i), walk: i / 100 });
        expect(ray.position.distanceTo(path[i])).toBeLessThan(0.001);
        sea.update({ ...flight, enter: 0, time: 43 - i * 0.1, walk: i / 100 });
        expect(c.position.distanceTo(eyes[i])).toBeLessThan(0.001);
      }
    }
  } finally {
    sea.dispose();
  }
});

it('keeps the guide ahead of a reader when changing records across the dive', () => {
  const sea = nightDrift();
  const c = sea.camera;
  const ray = sea.scene.getObjectByName('spotted-eagle-ray');
  if (!ray) throw Error('Missing guide');
  try {
    for (const aspect of [390 / 844, 16 / 9]) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
      const count = aspect < 1 ? 3 : 5;
      for (const walk of [0.17, 0.47, 0.59, 0.78, 0.865, 0.945, 1]) {
        const f = { ...flight, walk, enter: 0, reduced: true };
        sea.update({ ...f, cue: stillLife });
        const original = c.position.clone();
        const path = ray.position.clone();
        for (const focus of [-1, 0, count - 1, -1]) {
          sea.update({ ...f, cue: { ...stillLife, count, total: count, focus } });
          c.updateMatrixWorld();
          expect(ray.position.distanceTo(path)).toBeLessThan(0.001);
          const guide = ray.position.clone().project(c);
          expect(c.position.z - ray.position.z).toBeGreaterThan(3.5);
          expect(Math.max(Math.abs(guide.x), Math.abs(guide.y))).toBeLessThan(0.64);
          if (focus === -1) expect(c.position.distanceTo(original)).toBeLessThan(0.001);
          for (const target of sea.targets) {
            if (focus >= 0 && target.slot !== focus) continue;
            expect(target.presence).toBe(1);
            const p = target.anchor.getWorldPosition(new T.Vector3()).project(c);
            expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.91);
            if (focus >= 0) expect(p.y - guide.y).toBeGreaterThan(0.34);
          }
        }
      }
    }
  } finally {
    sea.dispose();
  }
});

it('looks over the gunwale without flipping the camera when the ray passes the bow', () => {
  const bay = echoBay();
  const ray = bay.scene.getObjectByName('spotted-eagle-ray');
  if (!ray) throw Error('Missing the guide beneath the boat');
  try {
    for (const aspect of [390 / 844, 1440 / 900]) {
      const c = bay.camera;
      c.aspect = aspect;
      c.updateProjectionMatrix();
      for (let i = 6; i <= 100; i += 2) {
        bay.update({ ...flight, walk: i / 100, enter: 0 });
        c.updateMatrixWorld();
        const p = ray.position.clone();
        p.y *= apparentDepth;
        p.project(c);
        expect(ray.visible).toBe(true);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.8);
      }
      expect(ray.visible).toBe(true);
      const projected = ray.position.clone().project(c);
      expect(Math.abs(projected.x)).toBeLessThan(0.82);
      expect(Math.abs(projected.y)).toBeLessThan(0.82);
      const last = c.quaternion.clone();
      for (let i = 1; i <= 160; i++) {
        bay.update({ ...flight, walk: 1, crossing: 'dive', enter: i / 160 });
        expect(last.angleTo(c.quaternion)).toBeLessThan(0.122);
        last.copy(c.quaternion);
      }
      expect(ray.visible).toBe(false);
    }
  } finally {
    bay.dispose();
  }
});

it('keeps the same animal and fin stroke under the waterline at any time of day', () => {
  const bay = echoBay();
  const sea = nightDrift();
  const above = bay.scene.getObjectByName('spotted-eagle-ray');
  const below = sea.scene.getObjectByName('spotted-eagle-ray');
  function wingbeat(ray: T.Object3D | undefined) {
    if (!(ray instanceof T.Mesh) || !(ray.material instanceof T.ShaderMaterial)) throw Error('Missing ray');
    return ray.material.uniforms.sweep as T.IUniform<number>;
  }
  const first = wingbeat(above);
  const second = wingbeat(below);
  if (!above || !below) throw Error('Missing ray');
  const dry = new T.Vector3();
  const wet = new T.Vector3();
  try {
    for (const aspect of [390 / 844, 1, 1440 / 900, 21 / 9]) {
      for (const view of [bay, sea]) {
        view.camera.aspect = aspect;
        view.camera.updateProjectionMatrix();
      }
      for (let n = 0; n <= 60; n++) {
        const enter = 0.54 - 0.064 * Math.cos(n * 0.28);
        const time = 5 + 0.482 * n;
        bay.update({ ...flight, walk: 1, crossing: 'dive', time, enter });
        sea.update({ ...flight, walk: 0, crossing: 'dive', time, enter: 1 - enter });
        bay.camera.updateMatrixWorld();
        sea.camera.updateMatrixWorld();
        expect(above.visible && below.visible).toBe(true);
        dry.copy(above.position);
        dry.y *= apparentDepth;
        dry.project(bay.camera);
        wet.copy(below.position).project(sea.camera);
        expect(Math.hypot(dry.x - wet.x, dry.y - wet.y)).toBeLessThan(0.045);
        expect(Math.abs(dry.x)).toBeLessThan(0.53);
        expect(Math.abs(dry.y)).toBeLessThan(0.56);
        expect(first.value).toBeCloseTo(second.value, 4);
      }
    }
  } finally {
    bay.dispose();
    sea.dispose();
  }
});

it('waits alongside a swimmer without changing depth, then releases it on a stroke or a crossing', () => {
  const sea = nightDrift();
  const camera = sea.camera;
  const ray = sea.scene.getObjectByName('spotted-eagle-ray');
  const whale = sea.scene.getObjectByName('blue-whale');
  if (!ray || !whale) throw Error('No swimmers');
  const frame = (time: number, walk: number, extra: Partial<MotionFrame> = {}) => {
    sea.update({ ...flight, cue: seaLog, time, walk, enter: 0, ...extra });
    camera.updateMatrixWorld();
  };
  const point = new T.Vector3();
  try {
    for (const aspect of [16 / 9, 390 / 844]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      for (const walk of [0.135, 0.587]) {
        const target = walk < 0.4 ? ray : whale;
        frame(1, walk);
        const initial = camera.position.clone();
        const visit = sea.companion;
        expect(visit?.subject).toBe(walk < 0.4 ? 'ray' : 'whale');
        if (walk < 0.4) {
          sea.press?.(new T.Vector2(-0.984, 0.937));
          expect(visit?.active).toBe(false);
          target.getWorldPosition(point).project(camera);
          sea.press?.(new T.Vector2(point.x, point.y));
        } else visit?.toggle();
        expect(visit?.active).toBe(true);
        for (let i = 1; i <= 180; i++) frame(1 + i / 60, walk);
        expect(camera.position.distanceTo(initial)).toBeGreaterThan(0.55);
        const guide = ray.position.clone().project(camera);
        expect(Math.max(Math.abs(guide.x), Math.abs(guide.y))).toBeLessThan(0.64);
        target.getWorldPosition(point).project(camera);
        expect(Math.abs(point.x)).toBeLessThan(0.41);
        expect(Math.abs(point.y)).toBeLessThan(0.41);
        expect(visit?.active).toBe(true);
        frame(4.1, walk + 0.07);
        expect(visit?.active).toBe(false);
        frame(5, walk, { reduced: true });
        expect(sea.companion).toBeUndefined();
        expect(camera.position.distanceTo(initial)).toBeLessThan(0.0001);
        frame(6, walk, { crossing: 'dive', enter: 0.05 });
        expect(sea.companion).toBeUndefined();
      }
    }
  } finally {
    sea.dispose();
  }
});

it('separates both whales above the guide and gives the calf its own touch response', () => {
  const sea = nightDrift();
  const { camera, scene } = sea;
  const mother = scene.getObjectByName('blue-whale');
  const calf = scene.getObjectByName('trailing-calf');
  const ray = scene.getObjectByName('spotted-eagle-ray');
  if (
    !(mother instanceof T.Mesh) ||
    !(mother.material instanceof T.ShaderMaterial) ||
    !(calf instanceof T.Mesh) ||
    !(calf.material instanceof T.ShaderMaterial) ||
    !ray
  )
    throw Error('Missing swimmers');
  const motherTouch = mother.material.uniforms.touch.value as T.Vector2;
  const calfTouch = calf.material.uniforms.touch.value as T.Vector2;
  try {
    for (const aspect of [390 / 844, 16 / 9]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      for (const time of [2, 5.302, 11.813, 29.1]) {
        motherTouch.set(0, -100);
        calfTouch.set(0, -100);
        sea.update({ ...flight, cue: seaLog, enter: 0, time, walk: 0.59, reduced: true });
        camera.updateMatrixWorld();
        const p = calf.getWorldPosition(new T.Vector3()).project(camera);
        const m = mother.getWorldPosition(new T.Vector3()).project(camera);
        const guide = ray.position.clone().project(camera);
        expect(calf.visible && mother.visible && ray.visible).toBe(true);
        expect(p.y).toBeGreaterThan(m.y + 0.16);
        expect(m.y).toBeGreaterThan(guide.y + 0.2);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(0.88);
        sea.update({ ...flight, cue: seaLog, enter: 0, time, walk: 0.59 });
        expect(sea.press?.(new T.Vector2(p.x, p.y))).toEqual({ kind: 'group', index: 1 });
        expect(calfTouch.y).toBe(time);
        expect(motherTouch.y).toBe(-100);
        expect(sea.companion?.active).toBe(false);
        expect(sea.press?.(new T.Vector2(m.x, m.y))).toEqual({ kind: 'group', index: 0 });
        expect(motherTouch.y).toBe(time);
      }
    }
  } finally {
    sea.dispose();
  }
});

it('keeps looking forward when leaving a whale observation late in the turn', () => {
  const sea = nightDrift();
  const camera = sea.camera;
  const ray = sea.scene.getObjectByName('spotted-eagle-ray');
  if (!ray) throw Error('Missing guide');
  try {
    for (const aspect of [390 / 844, 16 / 9]) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const start = { ...flight, cue: seaLog, enter: 0, walk: 0.644 };
      sea.update({ ...start, reduced: true });
      sea.update(start);
      sea.companion?.toggle();
      expect(sea.companion?.active).toBe(true);
      for (let i = 1; i <= 210; i++) {
        const pose = camera.quaternion.clone();
        const walk = start.walk + Math.max(0, i - 146) * 0.00123;
        sea.update({ ...start, time: start.time + i / 60, walk });
        camera.updateMatrixWorld();
        expect(pose.angleTo(camera.quaternion)).toBeLessThan(0.045);
        const screen = ray.position.clone().project(camera);
        expect(Math.max(Math.abs(screen.x), Math.abs(screen.y))).toBeLessThan(0.79);
      }
      expect(sea.companion).toBeUndefined();
    }
  } finally {
    sea.dispose();
  }
});

it('lights the moving fluke and leaves empty water alone at the opposite phase of the stroke', () => {
  const sea = nightDrift();
  try {
    const whale = sea.scene.getObjectByName('blue-whale');
    if (!(whale instanceof T.Mesh) || !(whale.material instanceof T.ShaderMaterial) || !sea.press)
      throw Error('Missing whale');
    const contact = whale.material.uniforms.touch.value as T.Vector2;
    // Positions on the two visible flukes from the wide and portrait cameras.
    // The same spot is empty when the tail sweeps back through the other half.
    for (const [aspect, time, x, y, away] of [
      [16 / 9, 2, 0.36, 0.03, 5.302],
      [16 / 9, 5.302, 0.45, 0.15, 2],
      [390 / 844, 2, 0.51, -0.06, 5.302],
      [390 / 844, 5.302, 0.66, -0.03, 2],
    ]) {
      sea.camera.aspect = aspect;
      sea.camera.updateProjectionMatrix();
      const tap = (t: number) => {
        contact.set(0, -100);
        sea.update({ ...flight, cue: seaLog, time: t, walk: 0.59, enter: 0, pan: 0, tilt: 0 });
        sea.camera.updateMatrixWorld();
        sea.press?.(new T.Vector2(x, y));
      };
      tap(time);
      expect(contact.y).toBe(time);
      expect(contact.x).toBeGreaterThan(4);
      tap(away);
      expect(contact.y).toBe(-100);
    }
  } finally {
    sea.dispose();
  }
});

it('keeps a reader above the seabed while approaching and leaving the arch', () => {
  const sea = nightDrift();
  const wall = sea.scene.getObjectByName('tidal-limestone');
  if (!wall) throw Error('Reef missing');
  try {
    for (const aspect of [390 / 844, 1440 / 900]) {
      sea.camera.aspect = aspect;
      sea.camera.updateProjectionMatrix();
      for (const direction of [1, -1]) {
        for (let i = 0; i <= 42; i++) {
          const walk = 0.15 + 0.005 * (direction > 0 ? i : 42 - i);
          sea.update({
            ...flight,
            time: 4 + i * 0.11,
            pan: direction,
            walk,
            enter: 0,
            cue: { start: 0, chapter: 0, chapters: 1, count: 3, total: 3, hover: -1, focus: i > 5 && i < 37 ? 1 : -1 },
          });
          const { x, y, z } = sea.camera.position;
          expect(y - shelfHeight(x / wall.scale.x, z)).toBeGreaterThan(0.21);
        }
      }
    }
  } finally {
    sea.dispose();
  }
});

it('accelerates in the tunnel, carries speed across the exit, then eases into the stars', () => {
  const sample = (w: number) => (alongTunnel(w, 0) - alongTunnel(w - 0.001, 0)) * 1000 * infallRate(w);
  const speeds = [0.47, 0.53, 0.61, 0.77, 0.94, 1].map(sample);
  for (let i = 1; i < speeds.length; i++) expect(speeds[i]).toBeGreaterThan(speeds[i - 1]);
  const start = (alongTunnel(1, 0.001) - alongTunnel(1, 0)) * 1000 * exitRate(0);
  expect(Math.abs(start / speeds[speeds.length - 1] - 1)).toBeLessThan(0.03);
  expect(exitRate(0.47)).toBeGreaterThan(exitRate(0));
  expect(exitRate(0.98)).toBeLessThan(exitRate(0.47));
});
