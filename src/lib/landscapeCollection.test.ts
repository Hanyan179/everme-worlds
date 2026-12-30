import { whaleGroups } from '@/scenes/reading';
import * as THREE from 'three';
import { describe, expect, it } from 'vite-plus/test';
import type { WorldCard, WorldLink } from '@everme/api-types';
import { createEnsemble, stillLife } from '@/scenes/ensemble';
import {
  arrived,
  guideTo,
  upcoming,
  bindCollection,
  pickCollection,
  updateCollection,
} from '@/store/landscapeCollection';
import { destinationMotifs, openingLines, pathsFrom, readingGroups } from './landscapeCollection';
import { skyFrame, skyLayout } from './memorySky';
import { landscapeHref, roomHref, worldScene } from './worlds';

describe('A single source has a place in the scenery', () => {
  it('keeps order, balances the final group and can reach every sky entry on every size', () => {
    expect(readingGroups(7, 6)).toEqual([
      { start: 0, end: 4 },
      { start: 4, end: 7 },
    ]);
    for (const [width, height] of [
      [320, 568],
      [568, 320],
      [820, 1180],
      [1440, 900],
    ]) {
      const frame = skyFrame(width, height);
      for (const total of [0, 1, 2, 3, 5, 7, 12, 100, 400]) {
        const { groups } = skyLayout(total, 0, frame);
        const visited: number[] = [];
        for (const { start, end } of groups) {
          const { marks } = skyLayout(total, end - 1, frame);
          expect(marks.map((m) => m.index)).toEqual(Array.from({ length: end - start }, (_, i) => start + i));
          for (const [i, point] of marks.entries()) {
            visited.push(point.index);
            expect(point.x * width).toBeGreaterThan(42);
            expect((1 - point.x) * width).toBeGreaterThan(42);
            for (const prev of marks.slice(0, i)) {
              expect(Math.hypot((point.x - prev.x) * width, (point.y - prev.y) * height)).toBeGreaterThan(44);
            }
          }
        }
        expect(visited).toEqual(Array.from({ length: total }, (_, i) => i));
      }
    }
  });

  it('bounds the cast during rapid group changes, then removes old targets and clears empty scenery', () => {
    const scene = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera();
    const ensemble = createEnsemble(scene, camera, 3, (parent) => ({ anchor: parent }));
    for (const start of [0, 3, 6, 9, 12, 0, 6, 24, 66, 27, 9, 18, 0]) {
      const cue = { ...stillLife, start, count: 3, total: 100 };
      ensemble.frame(
        { time: 0, dt: 1 / 60, walk: 0, tilt: 0, pan: 0, enter: 0, cue },
        (actor, m) => {
          actor.anchor.userData.ordinal = m.ordinal;
          return 1;
        },
        () => undefined,
      );
      expect(scene.children.length).toBeLessThanOrEqual(6);
      expect(ensemble.targets.map((p) => Number(p.anchor.userData.ordinal))).toEqual([start, start + 1, start + 2]);
    }
    ensemble.frame(
      { time: 0, dt: 0.016, walk: 0, tilt: 0, pan: 0, enter: 0, cue: stillLife, reduced: true },
      () => 1,
      () => undefined,
    );
    expect(ensemble.targets.every((t) => t.presence === 0)).toBe(true);
    expect(scene.children.filter((obj) => obj.visible)).toHaveLength(1);
  });

  it('takes the same path at different frame rates and eases out of a close-up even when interrupted', () => {
    const lens = (rate: number) => {
      const camera = new THREE.PerspectiveCamera();
      const group = createEnsemble(new THREE.Scene(), camera, 1, (anchor) => ({ anchor }));
      return (focus: number, reduced = false) => {
        camera.position.set(0, 0, 24);
        camera.lookAt(0, 0, 0);
        group.frame(
          {
            time: 0,
            dt: 1 / rate,
            walk: 0,
            tilt: 0,
            pan: 0,
            enter: 0,
            reduced,
            cue: { ...stillLife, count: 1, total: 1, focus },
          },
          () => 1,
          (goal) => {
            goal.eye.set(0, 0, 5);
            goal.aim.set(0, 0, 0);
            goal.x = goal.y = 0.5;
          },
        );
        return camera.position.z;
      };
    };
    const slow = lens(30);
    const fast = lens(120);
    let previous = 24;
    for (let frame = 0; frame < 108; frame++) {
      const focus = frame < 8 || (frame >= 14 && frame < 60) ? 0 : -1;
      const distance = slow(focus);
      for (let i = 0; i < 3; i++) fast(focus);
      expect(distance).toBeCloseTo(fast(focus), 5);
      expect(distance).toBeGreaterThanOrEqual(5);
      expect(distance).toBeLessThanOrEqual(24);
      expect(Math.abs(Math.log(distance / previous))).toBeLessThan(0.16);
      if (frame === 59) expect(distance).toBeCloseTo(5, 2);
      if (frame === 60) expect(distance).toBeLessThan(5.05);
      previous = distance;
    }
    expect(previous).toBeCloseTo(24, 2);
    expect(slow(0, true)).toBe(5);
    expect(slow(-1, true)).toBe(24);
  });

  it('keeps a retained object on its path when a count change is interrupted or reversed', () => {
    const group = createEnsemble(new THREE.Scene(), new THREE.PerspectiveCamera(), 3, (anchor) => ({ anchor }), false);
    const show = (count: number, reduced = false) => {
      group.frame(
        {
          time: 0,
          dt: 1 / 60,
          walk: 0,
          tilt: 0,
          pan: 0,
          enter: 0,
          reduced,
          cue: { ...stillLife, count, total: count },
        },
        ({ anchor }, m) => {
          const place = m.layout((m.slot + 0.5) / m.count, 1 / m.count);
          anchor.position.set(place.x, place.y, (1 - m.presence) * m.direction * (m.arriving ? 1 : -1));
          return place.y;
        },
        () => undefined,
      );
    };
    show(0);
    show(1);
    expect(group.targets[0].presence).toBeLessThan(0.05);
    show(1, true);
    const first = group.targets[0].anchor;
    expect(first.position.x).toBe(0.5);
    for (let i = 0; i < 18; i++) show(3);
    const during = first.position.x;
    const second = group.targets[1].anchor;
    const z = second.position.z;
    expect(during).toBeGreaterThan(1 / 6);
    expect(during).toBeLessThan(0.5);
    expect(z).toBeGreaterThan(0);
    show(1);
    expect(first.position.x).toBeCloseTo(during, 2);
    expect(second.position.z).toBeGreaterThan(z);
    show(2);
    expect(second.position.z).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) show(2);
    expect(group.targets[0].anchor).toBe(first);
    expect(first.position.x).toBe(0.25);
    expect(second.position.z).toBe(0);
    show(1, true);
    expect(first.position.x).toBe(0.5);
    expect(group.targets).toHaveLength(1);
  });

  it('prefers the authored direction, includes a way back and sends only a visual motif to the renderer', () => {
    const paper: WorldCard = {
      reference: { kind: 'document', id: 9 },
      title: 'A note',
      summary: 'A phrase',
      url: '/blog/9',
    };
    const here = { scene: 'valley', reference: paper.reference } as const;
    const trail: WorldLink[] = [
      { from: { scene: 'blackhole', reference: { kind: 'thought', id: 9 } }, to: here, caption: 'Where it began' },
      { from: here, to: { scene: 'comet', reference: { kind: 'product', id: 'demo' } }, caption: 'Where it led' },
    ];
    expect(pathsFrom(trail, here).map((p) => [p.next.scene, p.back])).toEqual([
      ['comet', false],
      ['blackhole', true],
    ]);
    const marks = destinationMotifs('valley', [paper, { ...paper, reference: { kind: 'thought', id: 9 } }], trail);
    expect(marks[0]).toBeGreaterThan(0);
    expect(marks[1]).toBe(0);
    expect(marks.every((m) => Number.isInteger(m))).toBe(true);
    expect(destinationMotifs('valley', [paper], [])).toEqual([0]);
  });

  it('keeps travel hints within their edition and only accepts a look at the location it was built for', () => {
    guideTo('coastprivate', 'thought:12');
    expect(upcoming('coastpublic')).toBeUndefined();
    expect(upcoming('coastprivate')).toBe('thought:12');
    arrived('coastprivate');
    expect(upcoming('coastprivate')).toBeUndefined();
    expect(landscapeHref('coast', 'private', 'look-night-drift')).toBe(
      '/worlds/earth?place=coast&edition=private&look=look-night-drift',
    );
    expect(landscapeHref('alpine', 'public', 'look-night-drift')).toBe('/worlds/earth?place=alpine');
    expect(worldScene('worlds/earth', undefined, { place: 'valley', look: 'look-night-drift' })).toBe('cascade-falls');
    expect(roomHref('/about?space=earth#journey', 'private')).toBe('/about?space=earth&edition=private#journey');
  });

  it('keeps a short complete sentence and does not split a supplementary character', () => {
    const line = '晨风把信笺吹到了落满花瓣的溪水中。';
    expect(openingLines('> **' + line + '**' + '💡'.repeat(85))).toBe(line);
    expect(openingLines('💡'.repeat(82))).toBe('💡'.repeat(76) + '…');
  });
});

it('keeps whale sections disjoint and ordered for every allowed public selection size', () => {
  expect(whaleGroups(7)).toEqual([
    { start: 0, end: 4 },
    { start: 4, end: 7 },
  ]);
  for (let total = 0; total <= 100; total++) {
    const groups = whaleGroups(total);
    expect(groups).toHaveLength(Math.min(total, 2));
    const all = groups.flatMap(({ start, end }) => Array.from({ length: end - start }, (_, i) => start + i));
    expect(all).toEqual(Array.from({ length: total }, (_, i) => i));
  }
});
it('rejects the old frame even when an edit keeps exactly the same count', () => {
  const id = 'look-night-drift';
  const cue = { start: 0, count: 2, total: 2, chapter: 0, chapters: 1, focus: -1, hover: -1 };
  const pick = { kind: 'group' as const, index: 1 };
  const calls: number[] = [];
  const release = bindCollection(id, () => undefined);
  try {
    updateCollection(id, cue, () => calls.push(1));
    const replacement = { ...cue };
    updateCollection(id, replacement, () => calls.push(2));
    pickCollection(id, cue, pick);
    expect(calls).toEqual([]);
    pickCollection(id, replacement, pick);
    expect(calls).toEqual([2]);
  } finally {
    release();
  }
});
