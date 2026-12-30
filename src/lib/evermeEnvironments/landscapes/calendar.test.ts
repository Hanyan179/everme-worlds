// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { bindClock, readClock } from '@/store/timeLens';
import { monthPositions, type Period } from '@/lib/chronology';
import { saturn } from './saturn';
import { workshop } from './workshop';
import { stillLife } from '@/scenes/ensemble';

const sample: Period[] = Array.from({ length: 48 }, (_, i) => ({
  date: String(2026 - Math.floor(i / 12)) + '-' + String(12 - (i % 12)).padStart(2, '0'),
  total: 1,
  rows: [],
}));
const still = { time: 1.482, walk: 0, pan: 0, tilt: 0, enter: 0, dt: 1 / 60, reduced: true };
afterEach(() => vi.unstubAllGlobals());

it.each([
  [390, 844],
  [320, 568],
  [844, 390],
  [1280, 800],
])('keeps all 48 dates under the pin and agrees on the nearest month at %ix%i', (width, height) => {
  vi.stubGlobal('innerWidth', width);
  vi.stubGlobal('innerHeight', height);
  const view = saturn(),
    lens = view.camera;
  lens.aspect = width / height;
  lens.updateProjectionMatrix();
  const pin = new T.Vector2();
  const project = (x: number, y: number) => pin.set(x * width, y * height);
  let chosen = -1;
  const choose = (i: number) => {
    chosen = i;
  };
  let release: (() => void) | undefined;
  try {
    for (const walk of [0, 0.52, 1]) {
      const marks: T.Vector2[] = [];
      for (let i = 0; i < sample.length; i++) {
        release?.();
        release = bindClock(monthPositions(sample, i), choose, project);
        view.update({ ...still, walk });
        expect(pin.x / width).toBeGreaterThan(0.094);
        expect(pin.x / width).toBeLessThan(0.906);
        expect(pin.y / height).toBeGreaterThan(0.224);
        expect(pin.y / height).toBeLessThan(0.744);
        marks.push(pin.clone());
      }
      const pick = readClock()?.hit;
      if (!pick) throw Error('No month picker');
      view.update({ ...still, walk });
      expect(readClock()?.hit).toBe(pick);
      expect(pick(0, 0)).toBeUndefined();
      for (const [i, v] of marks.entries()) {
        expect(pick(v.x, v.y)).toBe(i);
        chosen = -1;
        view.press?.(new T.Vector2((2 * v.x) / width - 1, 1 - (2 * v.y) / height));
        expect(chosen).toBe(i);
      }
      if (walk === 0) {
        // A neighbour can be inside the active button's 44 px box.
        const other = marks.findIndex(
          (p, i) => i !== 47 && Math.max(Math.abs(p.x - pin.x), Math.abs(p.y - pin.y)) < 22,
        );
        expect(other).toBeGreaterThanOrEqual(0);
        expect(pick(marks[other].x, marks[other].y)).toBe(other);
      }
    }
  } finally {
    release?.();
    view.dispose();
  }
});

it('releases picking on unbinding, hiding, clearing and disposing the live calendar', () => {
  vi.stubGlobal('innerWidth', 390);
  vi.stubGlobal('innerHeight', 844);
  const view = saturn();
  const point = new T.Vector2();
  const paint = (x: number, y: number) => point.set(390 * x, 844 * y);
  const marks = monthPositions(sample, 0);
  const reset = bindClock(marks, vi.fn(), paint);
  const old = readClock();
  let finish = reset;
  try {
    view.update(still);
    expect(old?.hit?.(point.x, point.y)).toBe(0);
    reset();
    expect(old?.hit?.(point.x, point.y)).toBeUndefined();
    finish = bindClock(marks, vi.fn(), paint);
    const second = readClock();
    view.update(still);
    expect(old?.hit).toBeUndefined();
    expect(second?.hit?.(point.x, point.y)).toBe(0);
    view.update({ ...still, enter: 0.7, crossing: 'clock' });
    expect(second?.hit).toBeUndefined();
    view.update(still);
    finish();
    finish = bindClock([], vi.fn(), paint);
    view.update(still);
    expect(second?.hit).toBeUndefined();
    expect(readClock()?.hit).toBeUndefined();
    expect(view.scene.getObjectByName('calendar-bearing')?.visible).toBe(false);
    finish();
    finish = bindClock(marks, vi.fn(), paint);
    view.update(still);
    expect(readClock()?.hit?.(point.x, point.y)).toBe(0);
  } finally {
    view.dispose();
    const remaining = readClock()?.hit;
    finish();
    expect(remaining).toBeUndefined();
  }
});

it('keeps partial dates partial and repeated entries on the same day at one bearing', () => {
  const view = saturn();
  const rows = [
    { date: '2025-08-04', key: 'a', title: '', text: '', kind: 'writing' as const },
    { date: '2025-08-04', key: 'b', title: '', text: '', kind: 'thought' as const },
  ];
  const plain = { date: '2025-08', total: 2, rows };
  const year = { date: '2024', total: 1, rows: [] };
  const month = { date: '2024-01', total: 1, rows: [] };
  const marked = monthPositions([plain, month, year], 2);
  const count = () => {
    const parent = view.scene.getObjectByName('calendar-bearing')?.parent;
    const marks = parent?.children.find((child): child is T.Points<T.BufferGeometry> => child instanceof T.Points);
    return marks?.geometry.getAttribute('position').count;
  };
  const finish = bindClock(marked, vi.fn());
  try {
    view.update(still);
    expect(count()).toBe(4);
    const link = bindClock(
      marked.map((m) => (m.index === 1 ? { ...m, links: [0] } : m)),
      vi.fn(),
    );
    try {
      view.update(still);
      expect(count()).toBeGreaterThan(4);
    } finally {
      link();
    }
  } finally {
    finish();
    view.dispose();
  }
});

it('folds the same six sails behind the moving comet and retraces each one when reversing', () => {
  const view = workshop();
  view.camera.aspect = 1.6;
  view.camera.updateProjectionMatrix();
  const cue = { ...stillLife, count: 6, total: 6, chapters: 1 };
  const positions = (enter: number) => {
    view.update({ ...still, walk: 1, enter, crossing: 'orbit', cue });
    return view.targets?.map((t) => t.anchor.getWorldPosition(new T.Vector3())) ?? [];
  };
  try {
    const start = positions(0);
    expect(start).toHaveLength(6);
    const halfway = positions(0.118);
    const gathered = positions(0.348);
    const head = view.anchor?.getWorldPosition(new T.Vector3());
    if (!head) throw Error('No nucleus');
    for (const [i, point] of gathered.entries()) {
      expect(point.distanceTo(head)).toBeLessThan(start[i].distanceTo(head));
    }
    positions(0.118).forEach((v, i) => expect(v.distanceTo(halfway[i])).toBeLessThan(1e-6));
    positions(0).forEach((v, i) => expect(v.distanceTo(start[i])).toBeLessThan(1e-6));
    view.update({ ...still, cue: stillLife });
    expect(view.targets).toHaveLength(0);
  } finally {
    view.dispose();
  }
});
