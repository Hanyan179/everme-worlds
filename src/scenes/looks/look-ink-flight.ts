// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { disposeScene, type SceneView } from '../scene';
import { createPaper } from '../ink/paper';
import { createShore } from '../ink/shores';
import { flurry, fallenPlum } from '../ink/drift';
import { createPlum } from '../ink/winterPlum';
import { inkBoats } from '../ink/skiffs';

export default function inkFlight(): SceneView {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(42, 1, 0.018, 252);
  const layer = createPaper(scene);
  const land = createShore(scene, layer.uniforms);
  const frame = createPlum(scene, layer.uniforms);
  flurry(scene, layer.uniforms);
  const distant = fallenPlum(scene);
  const fleet = inkBoats(scene, camera, layer.uniforms);
  return {
    scene,
    camera,
    targets: fleet.targets,
    press(pointer) {
      layer.dab(pointer, camera);
    },
    update(frameCue) {
      // The wall shows the opening reach. Let it become still as it
      // returns to the wood frame, including on the way back upstream.
      const panel = frameCue.crossing === 'panel';
      const entering = 1 - frameCue.enter;
      const flow = panel ? T.MathUtils.smootherstep(entering, 0.156, 0.613) : 1;
      const f = panel
        ? { ...frameCue, walk: frameCue.walk * flow, pan: frameCue.pan * flow, tilt: frameCue.tilt * flow }
        : frameCue;
      const approach = panel ? 0 : f.enter;
      const size = (layer.uniforms.width.value = T.MathUtils.clamp(camera.aspect / 1.5, 0.295, 1.61));
      land.scale.x = size;
      frame(size);
      land.scale.y = 0.8 + 0.2 * Math.min(size, 1);
      layer.uniforms.time.value = f.time;
      layer.uniforms.walk.value = f.walk;
      const azimuth = 0.36 * Math.sin(4.1 * f.walk);
      camera.position.set(
        (azimuth + 0.34 * f.pan) * size,
        2.19 + 0.134 * f.tilt + 0.16 * approach,
        11.8 - 5.66 * f.walk + 1.28 * approach,
      );
      camera.lookAt((azimuth + 0.193 * f.pan) * size, 1.72 + 0.106 * f.tilt, -7);
      distant(f);
      fleet.move(f);
    },
    dispose() {
      disposeScene(scene);
    },
  };
}
