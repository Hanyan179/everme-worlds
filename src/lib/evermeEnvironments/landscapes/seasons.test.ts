// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { stillLife, type MotionFrame } from '@/scenes/ensemble';
import { autumn, autumnTerrain } from './autumn';
import { spring } from './spring';
import { summer } from './summer';
import { winter } from './winter';
import type { Place } from './common';

afterEach(() => vi.unstubAllGlobals());
const frames = [
  [320, 844],
  [390, 844],
  [780, 820],
  [1024, 768],
  [1460, 870],
];
function at(walk: number, count: number): MotionFrame {
  return {
    walk,
    time: 6.8,
    dt: 1 / 60,
    pan: 0,
    tilt: 0,
    enter: 0,
    reduced: true,
    cue: { ...stillLife, total: count, count, chapters: Number(count > 0) },
  };
}
function size(place: Place, width: number, height: number) {
  place.camera.aspect = width / height;
  place.camera.updateProjectionMatrix();
}
function wingPart(node: T.Object3D): node is T.Mesh<T.BufferGeometry> {
  if (!(node instanceof T.Mesh)) return false;
  const g = node.geometry as T.BufferGeometry;
  return g.hasAttribute('lobe');
}
function edgeClearance(place: Place) {
  const c = place.camera,
    point = new T.Vector3();
  c.updateMatrixWorld();
  let margin = 1;
  for (const dot of place.targets ?? []) {
    if (dot.presence === 0) continue;
    dot.anchor.getWorldPosition(point);
    const radius = dot.size / (2 * point.distanceTo(c.position) * c.aspect * Math.tan(T.MathUtils.degToRad(c.fov / 2)));
    point.project(c);
    margin = Math.min(margin, 0.5 * (1 - Math.abs(point.x)) - radius);
  }
  return margin;
}

function branches() {
  // The branch mask alone needs a canvas. Use real terrain and cameras.
  const noop = () => undefined;
  const ctx = { beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop, ellipse: noop };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
}

it('uses the same terrain lens on both sides of the thaw and leaves room to touch the outer flowers', () => {
  branches();
  const lake = winter(),
    brook = spring();
  try {
    for (const [width, height] of frames) {
      size(lake, width, height);
      size(brook, width, height);
      for (const enter of [0.45, 0.511, 0.58]) {
        const f = { ...at(1, 3), viewportHeight: height, pan: 0.45, tilt: -0.11, crossing: 'thaw' as const };
        lake.update({ ...f, enter });
        brook.update({ ...f, walk: 0, enter: 1 - enter });
        expect(lake.camera.position.distanceTo(brook.camera.position)).toBeLessThan(0.00001);
        expect(lake.camera.quaternion.angleTo(brook.camera.quaternion)).toBeLessThan(0.00001);
        expect(lake.camera.fov).toBeCloseTo(brook.camera.fov, 5);
      }
      for (const stage of [lake, brook]) {
        for (const count of [1, 3, width / height <= 0.94 ? 3 : stage === lake ? 4 : 5]) {
          for (const walk of [0, 0.24, 0.48, 0.65, 0.82, 1])
            for (const pan of [-0.55, 0.55]) {
              stage.update({ ...at(walk, count), viewportHeight: height, pan });
              expect(edgeClearance(stage)).toBeGreaterThan(0.004);
            }
        }
      }
    }
  } finally {
    lake.dispose();
    brook.dispose();
  }
});

it('leaves the first butterfly on the moving seed head when the camera rises, including on the return trip', () => {
  vi.stubGlobal('devicePixelRatio', 1);
  const stage = summer();
  const flowers = stage.scene.getObjectByName('crest-flowers');
  const matrix = new T.Matrix4(),
    bloom = new T.Vector3(),
    body = new T.Vector3();
  try {
    if (!(flowers instanceof T.InstancedMesh)) throw Error('Missing crest flowers');
    for (const [width, height] of frames.slice(0, 3)) {
      size(stage, width, height);
      for (const enter of [0, 0.06, 0.16, 0.28, 0.16, 0.06, 0])
        for (const time of [2.6, 5.4, 9.82]) {
          stage.update({ ...at(1, 3), time, crossing: 'rise', enter });
          const first = stage.targets?.[0];
          if (!first) throw Error('Missing lead butterfly');
          first.anchor.getWorldPosition(body);
          flowers.getMatrixAt(0, matrix);
          bloom.set(0, 1.033, 0).applyMatrix4(matrix);
          expect(body.distanceTo(bloom)).toBeLessThan(0.044);
          expect(body.y).toBeGreaterThan(bloom.y);
        }
      stage.update(at(1, 0));
      expect(stage.targets?.some((t) => t.presence > 0)).toBe(false);
    }
  } finally {
    stage.dispose();
  }
});

it('holds the mooring and beacon in the same frame up to the night train, even on a narrow phone', () => {
  const shore = autumn({ ...autumnTerrain(), crowns: new Uint8Array(4) });
  const lamp = new T.Vector3();
  try {
    for (const [width, height] of frames) {
      size(shore, width, height);
      for (const count of [0, 1, 3, width / height <= 0.94 ? 3 : 5])
        for (const walk of [0, 0.29, 0.67, 0.97, 1, 0.67, 0.29, 0]) {
          shore.update({ ...at(walk, count), viewportHeight: height });
          expect(edgeClearance(shore)).toBeGreaterThan(0);
          lamp.set(3.35, 5.46, -18.61).project(shore.camera);
          expect(Math.abs(lamp.x)).toBeLessThan(0.883);
          expect(Math.abs(lamp.y)).toBeLessThan(0.856);
        }
    }
  } finally {
    shore.dispose();
  }
});

it('opens a record from the held ice shot and returns without jumping back to the wide lake', () => {
  branches();
  const stage = winter();
  try {
    size(stage, 1440, 900);
    const f = at(1, 1);
    stage.update(f);
    const near = stage.camera.position.clone(),
      last = near.clone();
    for (const focus of [0, -1]) {
      for (let i = 0; i < 130; i++) {
        stage.update({ ...f, reduced: false, cue: { ...stillLife, total: 1, count: 1, focus } });
        expect(stage.camera.position.distanceTo(last)).toBeLessThan(0.097);
        last.copy(stage.camera.position);
      }
      if (focus === 0) expect(last.distanceTo(near)).toBeGreaterThan(0.2);
    }
    expect(last.distanceTo(near)).toBeLessThan(0.01);
  } finally {
    stage.dispose();
  }
});
it('hands focus from the water lily to the real reed before takeoff and retraces the same shot', () => {
  branches();
  const brook = spring();
  const subject = new T.Vector3();
  try {
    if (!brook.lens || !brook.guide) throw Error('Missing spring lens or butterfly');
    const { guide, camera, lens } = brook;
    for (const [width, height] of frames) {
      size(brook, width, height);
      brook.update(at(0.734, 0));
      expect(lens.aperture).toBeGreaterThan(0.012);
      expect(lens.subject.distanceTo(guide.position)).toBeGreaterThan(0.34);
      const samples = [0.198, 0.244, 0.264, 0.31, 0.34, 0.419, 0.579, 0.663];
      const pose = (enter: number) => {
        brook.update({ ...at(1, 0), crossing: 'meadow', enter });
        camera.updateMatrixWorld();
        if (enter <= 0.34) {
          guide.getWorldPosition(subject);
          expect(subject.distanceTo(lens.subject)).toBeLessThan(0.001);
          subject.project(camera);
          expect(Math.abs(subject.x)).toBeLessThan(0.67);
          expect(Math.abs(subject.y)).toBeLessThan(0.61);
        }
        return [...camera.matrixWorld.elements, camera.fov, ...guide.position.toArray()];
      };
      const path = samples.map(pose);
      expect([...samples].reverse().map(pose)).toEqual([...path].reverse());
      expect(brook.targets?.some((t) => t.presence)).toBe(false);
      // The insect's centre can be inside a narrow frame while a whole
      // wing has left it. Check the swept contour, including the turn.
      let margin = 1;
      for (const enter of [0.03, 0.094, 0.123, 0.149, 0.164, 0.186, 0.226, 0.267, 0.314]) {
        for (const pan of [-0.63, 0.63]) {
          brook.update({ ...at(1, 0), time: 21.65, pan, crossing: 'meadow', enter });
          camera.updateMatrixWorld();
          guide.updateMatrixWorld();
          for (const mesh of guide.children) {
            if (!wingPart(mesh)) continue;
            const vertices = mesh.geometry.getAttribute('position');
            for (let i = 0; i < vertices.count; i++) {
              subject.fromBufferAttribute(vertices, i).applyMatrix4(mesh.matrixWorld).project(camera);
              margin = Math.min(margin, 1 - Math.abs(subject.x), 1 - Math.abs(subject.y));
            }
          }
        }
      }
      expect(margin).toBeGreaterThan(0.023);
    }
  } finally {
    brook.dispose();
  }
});
it('holds the backlit maple in frame and lets the eye return to the coast', () => {
  const shore = autumn({ ...autumnTerrain(), crowns: new Uint8Array(4) });
  const leaf = shore.scene.getObjectByName('travelling-maple');
  const point = new T.Vector3();
  try {
    if (!leaf || !shore.lens) throw Error('Missing maple');
    for (const [width, height] of frames) {
      size(shore, width, height);
      for (const count of [0, 1, 3]) {
        for (const time of [0, 2.6, 7.35, 11.17]) {
          shore.update({ ...at(0.47, count), time });
          shore.camera.updateMatrixWorld();
          leaf.getWorldPosition(point);
          expect(point.distanceTo(shore.lens.subject)).toBeLessThan(0.001);
          point.project(shore.camera);
          expect(Math.abs(point.x)).toBeLessThan(0.61);
          expect(Math.abs(point.y)).toBeLessThan(0.41);
          expect(shore.lens.aperture).toBeGreaterThan(0.01);
        }
        shore.update(at(0.76, count));
        expect(shore.lens.aperture).toBe(0);
      }
    }
  } finally {
    shore.dispose();
  }
});

it('keeps every opening and hilltop butterfly independently reachable on the climb', () => {
  vi.stubGlobal('devicePixelRatio', 1);
  const hill = summer();
  try {
    for (const [width, height] of [...frames, [320, 568], [568, 320], [820, 760]]) {
      size(hill, width, height);
      const count = width < 768 || height <= 565 || width / height <= 0.94 ? 3 : 6;
      for (const walk of [0, 0.11, 0.22, 0.34, 0.58, 0.67, 0.77, 0.8, 0.86, 0.95, 1]) {
        for (const i of [0, 6, 17, 25, 33]) {
          const pan = Math.sin(i * 0.8) * 0.55;
          hill.update({ ...at(walk, count), time: i * 1.273, pan, tilt: pan * 0.6, viewportHeight: height });
          hill.camera.updateMatrixWorld();
          const pins = (hill.targets ?? []).map(({ anchor }) => {
            const p = anchor.getWorldPosition(new T.Vector3()).project(hill.camera);
            return new T.Vector2((width * (1 + p.x)) / 2, (height * (1 - p.y)) / 2);
          });
          expect(pins).toHaveLength(count);
          for (const [i, p] of pins.entries()) {
            expect(Math.min(p.x, width - p.x, p.y - 44, height - p.y - 40)).toBeGreaterThan(22);
            for (const q of pins.slice(0, i)) expect(p.distanceTo(q)).toBeGreaterThan(44);
          }
        }
      }
    }
    // A crossing with no records keeps the same leading insect and the
    // same camera when the published collection arrives.
    size(hill, 1440, 868);
    hill.update({ ...at(0, 0), crossing: 'meadow', enter: 0 });
    const eye = hill.camera.position.clone(),
      pose = hill.camera.quaternion.clone();
    const first = hill.targets?.[0]?.anchor.position.clone();
    expect(first).toBeTruthy();
    expect(hill.targets?.[0].presence).toBe(0);
    hill.update(at(0, 6));
    expect(hill.camera.position.distanceTo(eye)).toBeLessThan(0.00001);
    expect(hill.camera.quaternion.angleTo(pose)).toBeLessThan(0.00001);
    expect(hill.targets?.[0].anchor.position).toEqual(first);
  } finally {
    hill.dispose();
  }
});

it('pulls optical focus with the camera while changing records and crossing groups', () => {
  vi.stubGlobal('devicePixelRatio', 1);
  const hill = summer();
  try {
    size(hill, 1440, 870);
    hill.update(at(0, 6));
    const lens = hill.lens;
    if (!lens) throw Error('Missing summer lens');
    let time = 6.8;
    for (const [start, focus] of [
      [0, 0],
      [0, 1],
      [0, 5],
      [6, 0],
      [6, -1],
    ]) {
      for (let frame = 0; frame < 130; frame++) {
        const was = lens.subject.clone(),
          aperture = lens.aperture;
        time += 1 / 60;
        hill.update({ ...at(0, 6), time, reduced: false, cue: { ...stillLife, total: 12, count: 6, focus, start } });
        expect(lens.subject.distanceTo(was)).toBeLessThan(0.14);
        expect(Math.abs(lens.aperture - aperture)).toBeLessThan(0.0015);
      }
      expect(lens.aperture).toBeCloseTo(focus < 0 ? 0.0084 : 0.019, 3);
    }
  } finally {
    hill.dispose();
  }
});
