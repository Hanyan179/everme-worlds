// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { describe, expect, it } from 'vite-plus/test';
import { disposeScene, stillLife, type MotionFrame } from '@/scenes/scene';
import { apparentDepth } from '@/scenes/ocean/eagleRay';
import nightDrift from '@/scenes/looks/look-night-drift';
import { harborLaunch } from '../landingLife';
import { landingStage } from '../landingStage';
import { sailPosition, surfacingCamera } from '../harborPosition';
import { echoBay } from './echoBay';
import { channelX } from './seaArch';

const still: MotionFrame = { time: 18.41, dt: 1 / 60, pan: 0, tilt: 0, walk: 0, enter: 0 };
function part(parent: T.Object3D, name: string) {
  const target = parent.getObjectByName(name);
  if (!target) throw Error('Missing ' + name);
  return target;
}

describe('the home launch and the return swim', () => {
  it('shows both ends of the hull before climbing over the rail, including portrait phones', () => {
    const boat = new T.Group();
    const eye = new T.Vector3(),
      look = new T.Vector3(),
      before = new T.Vector3();
    for (const aspect of [320 / 745, 390 / 844, 412 / 915, 1, 16 / 9]) {
      const camera = new T.PerspectiveCamera(54.7, aspect, 0.04, 440);
      for (const time of [0, 4.32, 18.41, 42]) {
        for (let i = 0; i <= 160; i++) {
          const phase = 0.27 + (0.32 * i) / 160;
          sailPosition(boat, time, 0, phase);
          surfacingCamera(boat, time, eye, look, phase, aspect);
          if (i > 0) expect(eye.distanceTo(before)).toBeLessThan(0.54);
          before.copy(eye);
          if (phase > 0.427) continue;
          camera.position.copy(eye);
          camera.lookAt(look);
          camera.updateMatrixWorld();
          for (const x of [-2.46, 2.44]) {
            const corner = boat.localToWorld(new T.Vector3(x, 0.471, 0)).project(camera);
            expect(Math.abs(corner.x)).toBeLessThan(0.981);
            expect(Math.abs(corner.y)).toBeLessThan(0.981);
          }
        }
      }
    }
  });
  it('releases the mooring and lands at the same cleat in the same boat', () => {
    const shore = new T.Group();
    const launch = harborLaunch({ value: still.time });
    shore.add(launch);
    const tie = landingStage(shore, launch, { value: 0.69 });
    const rope = part(shore, 'launch-painter');
    try {
      sailPosition(launch, still.time, 0);
      tie(0);
      const pose = launch.matrixWorld.clone();
      expect(rope.visible).toBe(true);
      tie(0.31);
      expect(rope.visible).toBe(false);
      sailPosition(launch, still.time, 0, 0.79);
      tie(0, 0.79);
      expect(rope.visible).toBe(false);
      sailPosition(launch, still.time, 0, 1);
      tie(0, 1);
      expect(rope.visible).toBe(true);
      expect(launch.matrixWorld.equals(pose)).toBe(true);
      expect(launch.getObjectByName('launch-lights')).toBeDefined();
    } finally {
      disposeScene(shore);
    }
  });
  it('rows through the arch, stops making foam at rest and rewinds to the same stroke', () => {
    const bay = echoBay();
    const port = part(bay.scene, 'port-oar'),
      starboard = part(bay.scene, 'starboard-oar');
    const wake = part(bay.scene, 'oar-wake');
    try {
      bay.update({ ...still, walk: 0.333 });
      const initial = port.quaternion.clone();
      const eye = bay.camera.position.clone();
      bay.update({ ...still, time: 18.47, walk: 0.36 });
      expect(port.quaternion.angleTo(initial)).toBeGreaterThan(0.19);
      expect(port.rotation.x).toBeCloseTo(-starboard.rotation.x);
      expect(wake.visible).toBe(true);
      const held = port.quaternion.clone();
      for (let j = 1; j <= 90; j++) bay.update({ ...still, walk: 0.36, time: 18.47 + j * 0.05 });
      expect(wake.visible).toBe(false);
      expect(port.quaternion.angleTo(held)).toBeLessThan(1e-6);
      bay.update({ ...still, walk: 0.99 });
      expect(port.rotation.y).toBeCloseTo(Math.PI / 2, 2);
      expect(wake.visible).toBe(false);
      bay.update({ ...still, walk: 0.333 });
      expect(port.quaternion.angleTo(initial)).toBeLessThan(1e-6);
      expect(bay.camera.position.distanceTo(eye)).toBeLessThan(1e-6);
      bay.update({ ...still, walk: 0.37, time: 18.55, reduced: true });
      expect(wake.visible).toBe(false);
    } finally {
      bay.dispose();
    }
  });
  it('casts the drips from the underside of the arch, clear of the mast', () => {
    const bay = echoBay();
    try {
      const drops = part(bay.scene, 'arch-runoff') as T.Mesh<T.InstancedBufferGeometry>;
      const terrain = part(bay.scene, 'sea-arch') as T.Mesh<T.BufferGeometry>;
      const p = terrain.geometry.getAttribute('position');
      const n = terrain.geometry.getAttribute('normal');
      const anchors = drops.geometry.getAttribute('ledge');
      const wet = new Set<string>();
      for (let i = 0; i < p.count; i++) {
        if (n.getY(i) < -0.63) wet.add([p.getX(i), p.getY(i), p.getZ(i)].join(','));
      }
      expect(anchors.count).toBeGreaterThan(1);
      for (let i = 0; i < anchors.count; i++) {
        const x = anchors.getX(i);
        expect(Math.abs(x - channelX)).toBeGreaterThan(1.35);
        expect(wet.has([x, anchors.getY(i), anchors.getZ(i)].join(','))).toBe(true);
      }
    } finally {
      bay.dispose();
    }
  });
  it('ties one surface buoy to the current reading and removes it from an empty bay', () => {
    const bay = echoBay();
    const { camera } = bay;
    try {
      const buoy = part(bay.scene, 'dive-float');
      const target = bay.targets?.[0];
      if (!target) throw Error('Missing buoy anchor');
      for (const aspect of [390 / 844, 16 / 9]) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        const frame = { ...still, walk: 0.887 };
        bay.update(frame);
        expect(buoy.visible).toBe(false);
        expect(target.presence).toBe(0);
        const cue = { ...stillLife, start: 6, count: 1, total: 7, chapter: 6, chapters: 7 };
        bay.update({ ...frame, cue });
        camera.updateMatrixWorld();
        expect(buoy.visible).toBe(true);
        expect(target.presence).toBe(1);
        const screen = target.anchor.getWorldPosition(new T.Vector3()).project(camera);
        expect(Math.max(Math.abs(screen.x), Math.abs(screen.y))).toBeLessThan(0.78);
        const here = camera.position.clone();
        bay.update({ ...frame, cue: { ...cue, start: 0, count: 1, total: 1 } });
        expect(camera.position.distanceTo(here)).toBeLessThan(0.001);
        bay.update({ ...frame, cue: stillLife });
        expect(target.presence).toBe(0);
        expect(buoy.visible).toBe(false);
      }
    } finally {
      bay.dispose();
    }
  });
  it('uses only resolved entries for both whales and each visible bell, including withdrawals', () => {
    const sea = nightDrift();
    const adult = part(sea.scene, 'blue-whale');
    const calf = part(sea.scene, 'trailing-calf');
    const school = part(sea.scene, 'tidal-bloom') as T.Mesh<T.InstancedBufferGeometry>;
    const wake = part(sea.scene, 'fluke-wake');
    try {
      for (const total of [0, 1, 2, 7, 100, 4, 1, 0]) {
        const count = Math.min(3, total);
        for (const start of new Set([0, total - count])) {
          const cue = { ...stillLife, total, count, start };
          sea.update({ ...still, walk: 0.59, cue, reduced: true });
          expect(adult.visible).toBe(total > 0);
          expect(calf.visible).toBe(total > 1);
          const carriers = sea.markers?.filter((m) => m.pick.kind === 'group');
          expect(carriers).toHaveLength(Math.min(2, total));
          sea.update({ ...still, walk: 0.89, cue, reduced: true });
          const others = sea.markers?.filter((m) => m.pick.kind === 'entry') ?? [];
          expect(school.geometry.instanceCount).toBe(others.length);
          const entries = [...sea.targets.map((t) => start + t.slot), ...others.map((m) => m.pick.index)];
          expect(new Set(entries).size).toBe(entries.length);
          expect(entries.every((n) => n >= 0 && n < total)).toBe(true);
          expect(entries).toHaveLength(Math.min(total, count + 12));
          expect(school.visible).toBe(others.length > 0);
          if (!total) expect(wake.visible).toBe(false);
          for (const [i, m] of others.entries()) {
            const points = school.geometry.getAttribute('current');
            expect(m.anchor.position.distanceTo(new T.Vector3().fromBufferAttribute(points, i))).toBeLessThan(0.00001);
          }
        }
      }
    } finally {
      sea.dispose();
    }
  });
  it('responds only on the refracted disc and releases the gesture before the underwater handoff', () => {
    const bay = echoBay();
    const ray = part(bay.scene, 'spotted-eagle-ray') as T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
    const response = ray.material.uniforms.response as T.IUniform<number>;
    try {
      for (const aspect of [390 / 844, 16 / 9]) {
        const camera = bay.camera;
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
        const advance = (t: number, reduced = false) => {
          bay.update({ ...still, walk: 0.978, time: t, reduced });
          camera.updateMatrixWorld();
          const p = ray.position.clone();
          p.y *= apparentDepth;
          p.project(camera);
          return new T.Vector2(p.x, p.y);
        };
        const t = aspect < 1 ? 13 : 29;
        advance(t);
        bay.press?.(new T.Vector2(-0.91, 0.96));
        const target = advance(t + 0.32);
        expect(response.value).toBeCloseTo(0, 9);
        expect(bay.press?.(target)).toBe('dive');
        advance(t + 1.38);
        expect(response.value).toBeGreaterThan(0.9);
        bay.update({ ...still, time: t + 1.38, walk: 1, enter: 0.52, crossing: 'dive' });
        expect(response.value).toBe(0);
        bay.press?.(advance(t + 6, true));
        advance(t + 7, true);
        expect(response.value).toBe(0);
      }
    } finally {
      bay.dispose();
    }
  });
  it('leaves only fluke samples behind the whale and restores its full skin on return', () => {
    const sea = nightDrift();
    const wake = part(sea.scene, 'fluke-wake') as T.Points<T.BufferGeometry>;
    const whale = part(sea.scene, 'blue-whale');
    const cue = { ...stillLife, count: 1, total: 1, chapters: 1 };
    try {
      sea.update({ ...still, cue, walk: 0.59 });
      expect(whale.visible).toBe(true);
      sea.update({ ...still, cue, walk: 0.74 });
      expect(whale.visible).toBe(false);
      const points = wake.geometry.getIndex();
      if (!points) throw Error('No fluke samples');
      const count = wake.geometry.drawRange.count;
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThan(points.count);
      const labels = wake.geometry.getAttribute('part');
      const parts = new Set<number>();
      for (let i = 0; i < count; i++) parts.add(labels.getX(points.getX(i)));
      expect([...parts]).toEqual([2]);
      expect(sea.targets.filter((target) => target.presence > 0)).toHaveLength(1);
      sea.update({ ...still, cue, walk: 0.59 });
      expect(whale.visible).toBe(true);
      expect(wake.geometry.drawRange.count).toBeGreaterThanOrEqual(points.count);
    } finally {
      sea.dispose();
    }
  });
});

it('keeps a chosen whale’s entries distinct as the foreground group changes size', () => {
  const sea = nightDrift();
  const section = { start: 4, end: 7 };
  try {
    for (const [start, count] of [
      [4, 2],
      [6, 1],
      [4, 3],
    ]) {
      const cue = { ...stillLife, total: 7, start, count, section };
      sea.update({ ...still, walk: 0.89, reduced: true, cue });
      const front = sea.targets.map((t) => t.slot + start);
      const small = sea.markers?.filter((m) => m.pick.kind === 'entry').map((m) => m.pick.index) ?? [];
      expect([...front, ...small].sort((a, b) => a - b)).toEqual([4, 5, 6]);
    }
  } finally {
    sea.dispose();
  }
});
