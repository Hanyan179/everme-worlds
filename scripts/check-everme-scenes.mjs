#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tsImport } from 'tsx/esm/api';
import { catalogPath, sceneFile, validateLook } from './scene-author.mjs';

// A smooth group change keeps the first subject in motion as its neighbours
// arrive. Measure the screen-space displacement separately from its change in size.
// These are simulated timesteps, not a substitute for measuring frame time on a GPU.
function changeOfSize(place, id, width, height, limit, readingGroups) {
  const { camera } = place;
  const point = camera.position.clone();
  const dt = 1 / 60;
  let firstStep = 0,
    largestStep = 0,
    largestRadiusStep = 0,
    frames = 0;
  let x, y, radius;
  for (const total of [1, 2, 3, 4, 100, 1, 3, 2, 1]) {
    const groups = readingGroups(total, limit);
    const cue = { start: 0, count: groups[0].end, total, chapter: 0, chapters: groups.length, focus: -1, hover: -1 };
    const initial = frames === 0;
    for (let i = 0; i < 70; i++) {
      place.update({
        cue,
        walk: 0.42,
        time: ++frames * dt,
        dt,
        viewportHeight: height,
        reduced: false,
        pan: 0.03,
        tilt: -0.08,
        enter: 0,
      });
      camera.updateMatrixWorld();
      const item = place.targets.find((t) => t.slot === 0);
      if (!item) throw Error(id + ' lost the first item at ' + total);
      item.anchor.getWorldPosition(point);
      const scale = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      const nextRadius = (item.size * scale) / Math.max(0.001, camera.position.distanceTo(point));
      point.project(camera);
      const nx = (point.x + 1) * width * 0.5,
        ny = (1 - point.y) * height * 0.5;
      if (!Number.isFinite(nx + ny + nextRadius)) throw Error(id + ' non-finite position at ' + total);
      if (!initial) {
        const step = Math.hypot(nx - x, ny - y);
        if (i === 0) firstStep = Math.max(firstStep, step);
        largestStep = Math.max(largestStep, step);
        largestRadiusStep = Math.max(largestRadiusStep, Math.abs(nextRadius - radius));
      }
      x = nx;
      y = ny;
      radius = nextRadius;
    }
  }
  const round = (n) => Math.round(n * 100) / 100;
  return {
    viewport: width + 'x' + height,
    frames,
    firstStepPx: round(firstStep),
    largestStepPx: round(largestStep),
    largestRadiusStepPx: round(largestRadiusStep),
  };
}

export async function checkScenes() {
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  const files = (await readdir(join(dirname(catalogPath), 'looks'))).filter((p) => p.endsWith('.ts'));
  const { readingGroups } = await tsImport(
    pathToFileURL(join(dirname(catalogPath), 'ensemble.ts')).href,
    import.meta.url,
  );
  const report = [];
  for (const [id, spec] of Object.entries(catalog)) {
    validateLook(id, spec);
    if (!files.includes(id + '.ts')) throw Error('Missing scene module for ' + id);
    const { default: create } = await tsImport(pathToFileURL(sceneFile(id)).href, import.meta.url);
    if (typeof create !== 'function') throw Error('A default scene factory is required for ' + id);
    let checked = 0;
    const motion = [];
    for (const [w, h, limit] of [
      [1440, 900, spec.wide],
      [390, 844, spec.portrait],
    ]) {
      const place = create();
      const { camera } = place;
      try {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        let time = 0;
        const step = (cue, walk) => {
          place.update({ cue, walk, time, dt: 1 / 60, viewportHeight: h, reduced: true, pan: 0, tilt: 0, enter: 0 });
          camera.updateMatrixWorld();
          time += 0.73;
          if (!Array.isArray(place.targets)) throw Error(id + ' does not expose scene targets.');
          const targets = place.targets.filter((t) => t.presence > 0.45);
          if (targets.length !== cue.count)
            throw Error(id + ' expected ' + cue.count + ' selectable targets, found ' + targets.length);
          const active = new Set();
          for (const t of targets) {
            if (active.has(t.slot) || t.slot < 0 || t.slot >= cue.count || !(t.size > 0))
              throw Error(id + ' has an invalid target slot or radius');
            active.add(t.slot);
            if (cue.focus >= 0 && cue.focus !== t.slot) continue;
            const p = t.anchor.getWorldPosition(t.anchor.position.clone()).project(camera);
            if (!Number.isFinite(p.x + p.y + p.z) || Math.abs(p.x) >= 1 || Math.abs(p.y) >= 1 || Math.abs(p.z) >= 1)
              throw Error(id + ' target outside ' + w + '×' + h + ' slot ' + t.slot + ' at ' + walk);
          }
          // A group can summarise entries. A second individual carrier
          // may never reference an item already in the foreground.
          const entries = new Set(targets.map((t) => cue.start + t.slot));
          const sections = new Set();
          for (const marker of place.markers ?? []) {
            const { kind, index } = marker.pick;
            const seen = kind === 'group' ? sections : entries;
            if (
              !['group', 'entry'].includes(kind) ||
              !Number.isInteger(index) ||
              index < 0 ||
              index >= cue.total ||
              seen.has(index)
            )
              throw Error(id + ' has an unbound or duplicate ' + kind + ' ' + index);
            if (marker.presence > 0.45 && (!(marker.size > 0) || !Number.isFinite(marker.anchor.position.lengthSq())))
              throw Error(id + ' has an invalid reading marker');
            seen.add(index);
          }
          checked++;
        };
        for (const total of [0, 1, 3, 12, 100]) {
          const groups = total ? readingGroups(total, limit) : [{ start: 0, end: 0 }];
          const preview = groups.length < 3 ? groups : [groups[0], groups[1], groups.at(-1)];
          for (const chapter of preview) {
            const count = chapter.end - chapter.start;
            const cue = {
              start: chapter.start,
              total,
              count,
              chapter: groups.indexOf(chapter),
              chapters: total ? groups.length : 0,
              focus: -1,
              hover: -1,
            };
            step(cue, 0);
            step(cue, 1);
            if (count) {
              step({ ...cue, focus: count - 1 }, 0.5);
              step(cue, 0.5);
            }
          }
        }
        motion.push(changeOfSize(place, id, w, h, limit, readingGroups));
      } finally {
        place.dispose();
      }
    }
    report.push({ id, place: spec.place, states: checked, motion });
  }
  for (const file of files) if (!Object.hasOwn(catalog, file.slice(0, -3))) throw Error('Unregistered look ' + file);
  return {
    scenes: report,
    scope:
      'Geometry, selection and group changes at simulated 60 Hz. Check shaders, actual frame times and text in the browser.',
  };
}
