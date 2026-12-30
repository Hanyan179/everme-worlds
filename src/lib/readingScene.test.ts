// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vite-plus/test';
import { PerspectiveCamera, Vector3 } from 'three';
import { ids, looks } from '@/scenes/catalog';
import { enterReading, readingPlace, readingScenery, sceneForVisit } from '@/store/readingPlace';
import { leavePier, listenArrival, markRide, panAlongPier, projectArrival, viewOfPier } from '@/store/arrivalLens';
import { postViewpoint } from './postPath';
import { readingCamera } from './evermeEnvironments/readingCamera';
import { collectionScene, COLLECTION_PLACES, studyLens, worldScene } from './worlds';

describe('a document in its original scene', () => {
  it.each([30, 60, 120])('eases out of the landscape and can turn back mid-read at %i Hz', (hz) => {
    const scene = 'cascade-falls';
    const lens = readingCamera();
    const camera = new PerspectiveCamera(45, 16 / 9, 0.1, 100);
    const centre = (open: boolean) => {
      camera.clearViewOffset();
      camera.aspect = 16 / 9;
      camera.updateProjectionMatrix();
      lens.update(scene, 1280, 720, open, false, 0, 1 / hz, false);
      lens.project(camera, scene);
      return new Vector3(0, 0, -6).project(camera).x;
    };
    const rest = centre(false);
    const first = centre(true);
    let last = first;
    let fastest = 0;
    for (let i = 1; i < Math.round(hz * 0.27); i++) {
      const next = centre(true);
      fastest = Math.max(fastest, Math.abs(next - last));
      last = next;
    }
    expect(Math.abs(first - rest)).toBeLessThan(fastest * 0.61);
    expect(last).toBeGreaterThan(rest + 0.28);
    for (let i = 0; i < hz * 2; i++) {
      const next = centre(false);
      expect(next).toBeGreaterThanOrEqual(rest);
      expect(Math.abs(next - last)).toBeLessThan(fastest * 1.09);
      last = next;
    }
    expect(last).toBeCloseTo(rest, 5);
  });

  it('shares the opening view between a scene, the catalogue and the full text', () => {
    for (const place of COLLECTION_PLACES) {
      const camera = collectionScene(place);
      expect(worldScene('blog', undefined, { via: place })).toBe(camera);
      expect(worldScene('blog/essay', undefined, { via: place })).toBe(camera);
      expect(studyLens('blog/essay', camera)).toBeNull();
    }
    for (const look of ids) {
      const via = looks[look].place;
      const source = { via, fromLook: look };
      expect(worldScene('blog/essay', undefined, source)).toBe(look);
      expect(postViewpoint({ ...source, period: '2025-04', secret: 'not a route' })).toEqual(source);
    }
  });
  it('cannot turn a forged return hint into a different landscape or an outside address', () => {
    expect(worldScene('blog/essay', undefined, { via: 'alpine', fromLook: 'look-night-drift' })).toBe('alpine-peaks');
    expect(worldScene('blog/essay', undefined, { via: '__proto__', fromLook: 'toString' })).toBe('hearth-ridge');
    expect(postViewpoint({ via: 'https://example.org/', fromLook: 'look-night-drift' })).toEqual({});
    expect(worldScene('blog/essay', undefined, { space: 'comet', via: 'coast' })).toBe('comet-orbit');
    expect(studyLens('blog/essay', 'hearth-ridge')).toBe('reading');
  });
  it('goes to the original visit after filtering the catalogue and choosing the next article', () => {
    const doc = (key: string, path = 'blog/entry') => ({
      path,
      key,
      scene: 'hearth-ridge' as const,
      search: new URLSearchParams(),
    });
    const sky = { key: 'a', index: 2, scene: 'look-forest' as const, path: 'worlds/earth' };
    const list = enterReading(sky, doc('b', 'blog'), 'PUSH');
    const filter = enterReading({ ...doc('b', 'blog'), index: 3, scene: list }, doc('c', 'blog'), 'REPLACE');
    const page = enterReading({ ...doc('c', 'blog'), index: 3, scene: filter }, doc('d'), 'PUSH');
    const next = enterReading({ ...doc('d'), index: 4, scene: page }, doc('e', 'blog/next'), 'PUSH');
    expect(readingPlace('blog/next', next, 'e')).toEqual({ scene: sky.scene, sourceIndex: 2 });
    expect(sceneForVisit('blog/entry', undefined, {}, 'd')).toBe(sky.scene);
    expect(sceneForVisit('blog/entry', undefined, {}, 'other-visit')).toBe('hearth-ridge');
    expect(sceneForVisit('admin', undefined, {}, 'd')).not.toBe(sky.scene);
  });
  it('keeps the pier separate from the desk, including a centered or turned view through the catalogue', () => {
    const entry = { path: '', scene: 'orbital-cosmos' as const, key: 'pier', index: 1 };
    const listen = () =>
      listenArrival(
        () => undefined,
        () => undefined,
        entry.key,
      );
    let off = listen();
    try {
      projectArrival({ stage: 'port', walk: 1, marks: [] });
      const catalog = { path: 'blog', scene: 'hearth-ridge' as const, search: new URLSearchParams(), key: 'door' };
      enterReading(entry, catalog, 'PUSH');
      expect(readingScenery(readingPlace(catalog.path, catalog.scene, catalog.key))).toBe('hearth-ridge');
      panAlongPier(-0.4);
      const view = enterReading(entry, { ...catalog, key: 'across' }, 'PUSH');
      leavePier(entry.key, true);
      off();
      const page = enterReading(
        { ...catalog, scene: view, key: 'across', index: 2 },
        { ...catalog, key: 'on-shore', path: 'blog/story' },
        'PUSH',
      );
      expect(readingPlace('blog/story', page, 'on-shore')).toEqual({
        scene: 'hearth-ridge',
        sourceIndex: 1,
        pier: { bearing: -0.4 },
      });
      expect(readingScenery(readingPlace('blog/story', page, 'no-context'))).toBeUndefined();
      off = listen();
      expect(viewOfPier()).toBe(-0.4);
    } finally {
      off();
      leavePier(entry.key, false);
    }
  });
  it('remembers the rower between strokes without turning an ordinary coast link into a ride', () => {
    const origin = { path: '', scene: 'orbital-cosmos' as const, key: 'rowing', index: 0 };
    const page = {
      path: 'blog/essay',
      scene: 'hearth-ridge' as const,
      key: 'boat-note',
      search: new URLSearchParams(),
    };
    try {
      markRide({ distance: 0.4, still: false });
      const scene = enterReading(origin, page, 'PUSH');
      expect(scene).toBe('tidal-inlet');
      expect(readingPlace(page.path, scene, page.key)?.pier?.ride?.distance).toBe(0.4);
      expect(readingPlace(page.path, scene, 'direct')?.pier).toBeUndefined();
    } finally {
      markRide();
    }
  });
  it('leaves a standalone article and explicit destinations independent of the previous visit', () => {
    const from = { path: 'worlds/saturn', scene: 'saturn-orbit' as const, key: 'entry', index: 1 };
    expect(
      enterReading(
        from,
        { key: 'manual', path: 'blog/essay', search: new URLSearchParams('via=valley'), scene: 'cascade-falls' },
        'PUSH',
      ),
    ).toBe('cascade-falls');
    expect(
      enterReading(
        from,
        { key: 'bookmark', path: 'blog/essay', search: new URLSearchParams(), scene: 'hearth-ridge' },
        'BACK',
      ),
    ).toBe('hearth-ridge');
    expect(
      enterReading(
        from,
        { key: 'away', path: 'worlds/comet', search: new URLSearchParams(), scene: 'workshop-orbit' },
        'PUSH',
      ),
    ).toBe('workshop-orbit');
  });
});
it.each([
  [1440, 900],
  [1024, 768],
  [390, 844],
  [320, 640],
])('keeps a 3D focus outside the text and releases it for an unobstructed look at %i x %i', (w, h) => {
  const scene = 'archive-orbit';
  const frame = readingCamera(),
    camera = new PerspectiveCamera(45, w / h, 0.1, 100);
  const center = (peek: boolean, reduced: boolean) => {
    camera.clearViewOffset();
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    frame.update(scene, w, h, true, peek, 0, 1 / 60, reduced);
    frame.project(camera, scene);
    const point = new Vector3(0, 0, -8).project(camera);
    return [(point.x + 1) * 0.5, (1 - point.y) * 0.5];
  };
  const start = center(false, false);
  if (w >= 1024) {
    expect(start[0]).toBeGreaterThan(0.78);
    expect(start[0]).toBeLessThan(0.95);
  } else {
    expect(start[1]).toBeLessThan(0.27);
    expect(start[0]).toBeCloseTo(0.5);
  }
  const during = center(true, false);
  expect(Math.abs(during[0] - 0.5) + Math.abs(during[1] - 0.5)).toBeLessThan(
    Math.abs(start[0] - 0.5) + Math.abs(start[1] - 0.5),
  );
  expect(center(true, true)).toEqual([0.5, 0.5]);
  expect(center(false, true)).toEqual(start);
});
