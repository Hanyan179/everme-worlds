// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { disposeScene, type SceneView } from '../scene';
import { daylight, sky } from '../daybreak/sky';
import { flightFov } from '../daybreak/passage';
import { migration } from '../daybreak/flight';
import { distantFlights } from '../daybreak/distant';
import { cloudSea } from '../daybreak/clouds';
import { cloudPass } from '../daybreak/arrival';
import { valley } from '../daybreak/land';

export default function createScene(): SceneView {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(flightFov, 1, 0.04, 520);
  const light = daylight();
  sky(scene, light.uniforms);
  valley(scene, light.uniforms);
  cloudSea(scene, light.uniforms);
  const cast = migration(scene, camera, light.uniforms);
  const distant = distantFlights(scene, light.uniforms);
  const ride = cloudPass(scene, camera, light.uniforms);
  return {
    scene,
    camera,
    windowView: ride.landscape,
    targets: cast.targets,
    press(pointer) {
      cast.bank(pointer);
    },
    update(f) {
      const w = f.walk;
      const drift = T.MathUtils.smoothstep(camera.aspect, 0.5, 1.48);
      const arc = Math.sin(Math.PI * w);
      const slide = -0.503 * Math.sin(2 * Math.PI * w);
      const dx = f.pan * (0.205 + 0.64 * drift) + slide * drift;
      const pitch = 0.071 + 0.063 * w + arc * (0.15 * w - 0.062) - 0.038 * f.tilt;
      const z = 18 - w * 11 - 1.583 * arc;
      const y = 11 + w * 9.5 + 1.78 * arc * arc;
      camera.position.set(dx, y, z);
      camera.lookAt(dx + f.pan * (0.13 + 0.28 * drift), y - 18 * pitch, z - 18);
      light.update(f, camera.aspect);
      distant(f);
      ride.frame(f);

      if (f.crossing === 'rise') {
        camera.translateY(-2.49 * f.enter);
        camera.translateZ(2.08 * f.enter);
        camera.rotateX(0.097 * f.enter);
      } else if (f.crossing === 'dawn') {
        // Bank away from the formation. Look down the river, then
        // float through a low cloud bank before arriving at the sea.
        const low = T.MathUtils.smootherstep(f.enter, 0, 0.813);
        camera.translateZ(-6.72 * low);
        camera.translateY(-7.86 * low);
        camera.rotateX(-0.374 * low);
      } else if (f.crossing !== 'descent') camera.translateZ(1.14 * f.enter);
      cast.move(f);
    },
    dispose() {
      disposeScene(scene);
      light.dispose();
    },
  };
}
