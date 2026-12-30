// @vitest-environment jsdom
import * as THREE from 'three';
import { expect, it, vi } from 'vite-plus/test';
import { portraitHome } from '@/lib/homeJourney';
import { skyFrame, skyLayout } from '@/lib/memorySky';
import { createHomeObjects } from './homeObjects';
import { createMemoryBook } from './memoryBook';
import { memoryHomeCamera, roomAngle } from './memoryHome';
import { createMemoryStars } from './memoryStars';

const phones = [
  [320, 896],
  [320, 568],
  [390, 844],
  [768, 1024],
];
function cameraAt(w: number, h: number, progress: number) {
  const camera = new THREE.PerspectiveCamera(roomAngle(progress, 0, w / h), w / h, 0.1, 320);
  const look = new THREE.Vector3();
  memoryHomeCamera(progress, portraitHome(w, h), camera.position, look);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  return camera;
}

function project(mesh: THREE.Mesh, camera: THREE.PerspectiveCamera) {
  mesh.updateWorldMatrix(true, false);
  const points = mesh.geometry.getAttribute('position');
  const bounds = new THREE.Box3();
  for (let i = 0; i < points.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld).project(camera);
    bounds.expandByPoint(p.set((1 + p.x) * 0.5, (1 - p.y) * 0.5, p.z));
  }
  return bounds;
}

it('keeps the physical album and monitor in frame at the desk, and fits a developed photo above the journal', () => {
  const drawing = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const desk = createHomeObjects();
  const book = createMemoryBook(desk.photo);
  try {
    book.group.position.set(2.16, 0.82, 0.44);
    book.group.scale.setScalar(0.65);
    book.group.rotation.y = -0.14;
    const stock = desk.photo.parent;
    if (!stock) throw Error('The developed photo must be attached to its paper.');
    for (const [w, h] of phones) {
      for (const progress of [0.12, 0.15, 0.18]) {
        desk.update(null, progress, true, 0, 0);
        const camera = cameraAt(w, h, progress);
        const monitor = project(desk.monitor, camera);
        const cover = project(desk.album, camera);
        expect(monitor.min.x).toBeGreaterThan(0.05);
        expect(monitor.min.y).toBeGreaterThan(0.12);
        expect(cover.max.x).toBeLessThan(0.94);
        expect(cover.min.y).toBeGreaterThan(monitor.max.y);
        expect((cover.max.y - cover.min.y) * h).toBeGreaterThan(11);
      }
      // The closed cover occupies the right-hand leaf. It must fit
      // before the hinge starts turning, not just on the final spread.
      for (const progress of [0.366, 0.391, 0.436, 0.48]) {
        const camera = cameraAt(w, h, progress);
        book.compose(camera, progress, true, 0, 0, 1);
        const leaf = project(book.illustration, camera);
        expect(leaf.max.x).toBeLessThan(0.975);
        expect(leaf.min.y * h).toBeGreaterThan(55);
      }
      const frame = () => {
        const camera = cameraAt(w, h, 0.59);
        book.compose(camera, 0.59, true, 0, 0, 1);
        return camera;
      };
      const before = frame().projectionMatrix;
      for (const [x, z] of [
        [0.525, 0.838],
        [0.999, 0.481],
      ]) {
        stock.visible = true;
        stock.scale.set(x, 1, z);
        const camera = frame();
        const photo = project(desk.photo, camera);
        const spread = project(book.illustration, camera);
        expect(photo.min.y * h).toBeGreaterThan(64);
        expect(photo.max.y).toBeLessThan(spread.min.y);
        expect(spread.max.y).toBeLessThan(0.51);
      }
      stock.visible = false;
      expect(frame().projectionMatrix).toEqual(before);
    }
  } finally {
    book.dispose();
    desk.dispose();
    drawing.mockRestore();
  }
});

it('aligns garden lights with the actual date targets after regrouping and removes them for an empty sky', () => {
  const stars = createMemoryStars((portrait, eye, look) => memoryHomeCamera(1, portrait, eye, look));
  try {
    for (const [w, h] of [...phones, [844, 390], [1280, 800]]) {
      const camera = cameraAt(w, h, 1);
      for (const index of [0, 6, 2]) {
        const { marks } = skyLayout(7, index, skyFrame(w, h));
        const move = vi.fn<(index: number, x: number, y: number) => void>();
        const sky = { marks, total: 7, hot: -1, move };
        stars.update(sky, 1, 0, index);
        stars.project(sky, camera, w, h, 1);
        expect(move.mock.calls.map((call) => call[0])).toEqual(marks.map((m) => m.index));
        for (const [, x, y] of move.mock.calls) expect(Math.hypot(x, y)).toBeLessThan(0.01);
      }
    }
    stars.update({ marks: [], total: 0, hot: -1 }, 1, 0);
    expect(stars.group.visible).toBe(false);
  } finally {
    stars.dispose();
  }
});
