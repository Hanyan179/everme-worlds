// SPDX-License-Identifier: AGPL-3.0-only
import { MathUtils, type PerspectiveCamera } from 'three';
import type { EvermeSceneId } from '@/lib/evermeWorld';

// Frame the same live subject in the open margin. On a phone it sits
// above the first line instead. No new render target or frozen snapshot.
export function readingCamera() {
  let amount = 0,
    approach = 0,
    at = 0,
    visible = false;
  let width = 1,
    height = 1;
  let previous: EvermeSceneId | undefined;
  return {
    update(
      id: EvermeSceneId,
      w: number,
      h: number,
      reading: boolean,
      peek: boolean,
      progress: number,
      dt: number,
      reduced: boolean,
    ) {
      const target = Number(reading && !peek);
      if (previous === undefined || reduced || (previous !== id && !reading)) {
        amount = approach = target;
      } else {
        // Lead the lens into the margin. Starting a single exponential
        // at full speed pulled the flower sideways as the paper opened.
        // The second stage keeps the motion continuous on a quick return.
        approach = MathUtils.damp(approach, target, 8.16, dt);
        amount = MathUtils.damp(amount, approach, 7.44, dt);
        if (Math.abs(amount - target) < 0.0007 && Math.abs(approach - target) < 0.0007) amount = approach = target;
      }
      previous = id;
      width = w;
      height = h;
      at = reduced ? 0 : MathUtils.damp(at, progress, 3.82, dt);
      visible = reading;
    },
    get active() {
      return visible;
    },
    // The reader may be pointing at a word on the far left of the
    // window. Keep that gesture from pushing the scene off the page.
    get parallax() {
      return 1 - 0.804 * amount;
    },
    project(camera: PerspectiveCamera, id: EvermeSceneId, walk = 0) {
      if (!amount || previous !== id) return;
      const above = width < 1024;
      const pier = id === 'hearth-ridge';
      const header = MathUtils.clamp(0.331 * height, 191, 341);
      const edge = width < 1241 ? 0.77 : width < 1640 ? 0.72 : Math.min(0.74, 1580 / width);
      const space = 1 - edge;
      const whale =
        id === 'look-night-drift'
          ? MathUtils.smoothstep(walk, 0.19, 0.321) * (1 - MathUtils.smoothstep(walk, 0.47, 0.63))
          : 0;
      const comet = id === 'workshop-orbit' || id === 'comet-orbit';
      const flight = id === 'look-daybreak';
      // Full-width panoramas can run behind the text. Give moving
      // subjects a narrower frustum so their heads clear the outline.
      const span = flight
        ? 1.027
        : comet
          ? 1.08
          : id === 'orbital-cosmos'
            ? 0.969
            : id === 'saturn-orbit'
              ? 1.207
              : MathUtils.lerp(1.596, 0.964, whale);
      const centerX = above
        ? pier
          ? 0.46
          : 0.5
        : edge +
          space *
            (flight ? 0.53 : pier ? 0.495 : comet ? 0.607 : id === 'orbital-cosmos' ? 0.516 : 0.468 + whale * 0.152);
      // The lower right of a phone cover holds the expand control. Leave
      // space for the fluke to lift and fall above it as the whale passes.
      const centerY = above ? (header * (0.523 - 0.127 * whale - (pier ? 0.063 : 0)) + 13) / height : 0.481;
      const horizon = id === 'mirror-bay' || id === 'prairie-aurora' || id === 'cascade-falls' || id === 'alpine-peaks';
      const wide = comet || id === 'orbital-cosmos';
      const distant = id === 'archive-orbit' || id === 'saturn-orbit' || id === 'earth-orbit';
      // The portrait and landscape harbor tracks frame different amounts
      // of sky. Keep the roof below the header and the hull above the grip.
      const size = pier
        ? above
          ? Math.min(0.81, (header - 87) / (height * (width / height < 1.055 ? 0.41 : 0.64)))
          : Math.min(0.91, (width * space * 0.93) / height)
        : above
          ? (header + (horizon ? 91 : 42 - 26 * whale)) / height
          : horizon
            ? 1.04
            : Math.min(
                wide ? 0.796 : distant ? 0.914 : 0.965,
                (width / height) * (wide ? 0.461 : distant ? 0.582 : 0.637),
              );
      const zoom = MathUtils.lerp(1, size * (1 + 0.057 * at), amount);
      const frameW = width * MathUtils.lerp(1, above ? 1 : space * span, amount);
      const frameH = height * zoom;
      const x = width * MathUtils.lerp(0.5, centerX - 0.009 * at, amount);
      const y = height * MathUtils.lerp(0.5, centerY - 0.026 * at, amount);
      camera.setViewOffset(frameW, frameH, frameW * 0.5 - x, frameH * 0.5 - y, width, height);
    },
  };
}
export type ReadingCamera = ReturnType<typeof readingCamera>;
