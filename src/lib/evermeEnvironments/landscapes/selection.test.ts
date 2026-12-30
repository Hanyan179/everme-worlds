// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { expect, it } from 'vite-plus/test';
import { stillLife, type MotionFrame, type SceneView } from '@/scenes/scene';
import skiffs from '@/scenes/looks/look-ink-flight';
import sleeves from '@/scenes/looks/look-side-b';
import gulls from '@/scenes/looks/look-daybreak';
import stars from '@/scenes/looks/look-stars';
import sea from '@/scenes/looks/look-night-drift';

const frame: MotionFrame = { time: 2, walk: 0.42, enter: 0, pan: 0, tilt: 0, dt: 1 / 60, reduced: true };
const solo = { ...stillLife, count: 1, total: 1 };

function painted(node: T.Object3D): node is T.Mesh<T.BufferGeometry, T.ShaderMaterial> {
  return node instanceof T.Mesh && node.material instanceof T.ShaderMaterial;
}

it.each([
  [1440, 900],
  [390, 844],
])('keeps the bow in motion when another boat arrives at %ix%i', (width, height) => {
  const view = skiffs();
  const { camera } = view;
  try {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    let time = 0;
    const step = (count: number) => {
      time += frame.dt;
      view.update({ ...frame, time, reduced: false, cue: { ...solo, count, total: count } });
      camera.updateMatrixWorld();
      const p = view.targets[0].anchor.getWorldPosition(new T.Vector3()).project(camera);
      return new T.Vector2(p.x * width * 0.5, p.y * height * 0.5);
    };
    let last = step(1);
    for (const count of [3, 1, 2, 1]) {
      // Reverse before the 840 ms layout has settled.
      const next = step(count);
      expect(next.distanceTo(last)).toBeLessThan(2);
      for (let i = 0; i < 24; i++) last = step(count);
    }
  } finally {
    view.dispose();
  }
});

it.each([
  [390, 844],
  [768, 800],
  [1280, 800],
])('fits the oar and the withdrawn print strip at %ix%i', (width, height) => {
  for (const create of [skiffs, sleeves]) {
    const view = create();
    const { camera } = view;
    try {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      for (const focus of [0, 1, 2]) {
        view.update({ ...frame, viewportHeight: height, cue: { ...solo, count: 3, total: 3, focus } });
        camera.updateMatrixWorld();
        const target = view.targets[focus].anchor;
        // The boat's pick point is amidships. The record's is the cover.
        const subject = create === skiffs ? target.parent : target;
        if (!subject) throw Error('Missing hull');
        subject.updateWorldMatrix(true, true);
        const bounds = new T.Box3();
        const point = new T.Vector3();
        subject.traverseVisible((node) => {
          if (!painted(node) || node.material.transparent || node.scale.y < 0) return;
          const vertices = node.geometry.getAttribute('position');
          for (let i = 0; i < vertices.count; i++)
            bounds.expandByPoint(point.fromBufferAttribute(vertices, i).applyMatrix4(node.matrixWorld).project(camera));
        });
        expect(bounds.isEmpty()).toBe(false);
        expect(bounds.min.x).toBeGreaterThan(-1);
        expect(bounds.max.x).toBeLessThan(1);
      }
    } finally {
      view.dispose();
    }
  }
});

it('follows the selected gull to the cape and recovers its bearing on the way back', () => {
  const view = gulls();
  try {
    const heading = (walk: number) => {
      view.update({ ...frame, walk, cue: { ...solo, focus: 0 } });
      const bird = view.targets[0].anchor.getWorldQuaternion(new T.Quaternion());
      return view.camera.quaternion.clone().invert().multiply(bird);
    };
    const side = heading(0);
    const bank = heading(0.52);
    const back = heading(1);
    expect(side.angleTo(back)).toBeGreaterThan(Math.PI / 2);
    expect(bank.angleTo(heading(0.52))).toBeLessThan(1e-6);
    expect(side.angleTo(heading(0))).toBeLessThan(1e-6);
  } finally {
    view.dispose();
  }
});

it.each([
  ['star', stars, 'hue'],
  ['light under the reef', sea, 'pigment'],
] as const)('keeps the same colour for a %s reached directly or through another group', (_, create, uniform) => {
  const view: SceneView = create();
  try {
    const colour = (start: number, slot: number) => {
      view.update({
        ...frame,
        cue: { ...solo, start, count: 3, total: 12, chapters: 4, chapter: Math.floor(start / 3), focus: slot },
      });
      const subject = view.targets[slot].anchor;
      const surface = subject.children.filter(painted).find((m) => Object.hasOwn(m.material.uniforms, uniform));
      const value: unknown = surface?.material.uniforms[uniform].value;
      if (!(value instanceof T.Color || value instanceof T.Vector3)) throw Error('Missing light source');
      return value.toArray();
    };
    const direct = colour(6, 0);
    expect(colour(0, 0)).not.toEqual(direct);
    colour(3, 0);
    expect(colour(6, 0)).toEqual(direct);
  } finally {
    view.dispose();
  }
});
