// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { disposeScene, type SceneView } from '../scene';
import { panels } from '../crosswind/spread';
import { brushGull } from '../crosswind/crossing';
import { stubs } from '../crosswind/tickets';

// The small red train printed on the desk book runs along a hand-inked
// viaduct. A single bird crosses the gutter as the paper turns.
export default function crosswind(): SceneView {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 1, 0.04, 130);
  const turn = panels(scene, camera),
    gull = brushGull(scene, camera),
    tickets = stubs(scene, camera);
  let gust = 0;
  return {
    scene,
    camera,
    targets: tickets.targets,
    press() {
      gust = 1;
    },
    update(f) {
      gust = f.reduced ? 0 : Math.max(0, gust - 0.62 * f.dt);
      const wind = Math.sin(gust * Math.PI);
      camera.position.set(0, 0, 10);
      camera.quaternion.identity();
      turn(f, wind);
      gull(f, wind);
      tickets.update(f, wind);
    },
    dispose: () => disposeScene(scene),
  };
}
