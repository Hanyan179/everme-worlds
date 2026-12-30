import { verge, vergeTerrain } from './verge';
import { seasonalLens } from './seasonalLens';
import { groupFraming } from '@/scenes/ensemble';
import { farButterflies } from './farObjects';
import { flowerBank } from './summerPerch';
import { meadowFlight, overBank, flyingRange } from './meadowFlight';
import { flightFov, passingGull } from '@/scenes/daybreak/passage';
import { highSummer, summerField, summerFieldData } from './highSummer';
import { disposeScene, sky, type Place } from './common';
import * as T from 'three';
import { createPrairieEnvironment, prairieTerrain } from '../earthNature';
import { createSharedClimateUniforms } from '../climate';
import { CLIMATE_ENVS, SEASON_PALETTES } from '@/lib/evermeWorld';

export function summerTerrain() {
  return { prairie: prairieTerrain(true), sprigs: summerFieldData(), verge: vergeTerrain() };
}
export function summer(land = summerTerrain()): Place {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(flightFov, 1, 0.081, 420);
  const uniforms = createSharedClimateUniforms(
    CLIMATE_ENVS.summer,
    SEASON_PALETTES.summer,
    Math.min(devicePixelRatio, 1.5),
    0,
  );
  const prairie = createPrairieEnvironment(uniforms, land.prairie);
  const summer = new T.Group();
  summerField(summer, uniforms.u_time, land.sprigs);
  sky(scene, uniforms.u_time, highSummer);
  const shoulder = verge(scene, land.verge, uniforms.u_time);
  const distanceMarks = farButterflies(scene);
  const perch = flowerBank(summer, land.prairie.hill);
  const flight = meadowFlight(scene, camera, uniforms.u_time);
  const lead = passingGull(scene, camera, 'ridge');
  scene.add(prairie.group, summer);
  const lens = seasonalLens();
  const ensemble = groupFraming(2);
  const orientation = new T.Quaternion();
  const aim = new T.Vector3();
  return {
    scene,
    camera,
    targets: flight.targets,
    lens,
    update(f) {
      distanceMarks(f);
      uniforms.u_time.value = f.time;
      const tight = 1 - T.MathUtils.smoothstep(camera.aspect, 0.49, 1.16);
      const pan = f.pan * (1 - 0.63 * tight);
      const walk = f.walk;
      // Follow the rising shoulder of the hill. The butterfly can now
      // alight on a real flower instead of hanging above the valley.
      const low = 1 - T.MathUtils.smootherstep(walk, 0.062, 0.346);
      shoulder.visible = walk < 0.51;
      const climb = T.MathUtils.smootherstep(walk, 0.113, 0.99);
      const near = Math.sin(Math.PI * walk);
      const z = 13.8 - 12.66 * walk - 4.586 * climb;
      const x = -3 + 0.34 * pan + 3.794 * walk + (5.149 + 0.573 * tight) * climb;
      const rising = f.crossing === 'rise';
      const bank = f.crossing === 'meadow';
      const fromBank = bank ? 1 - overBank(1 - f.enter) : 0;
      const fromStream = T.MathUtils.smootherstep(fromBank, 0.0, 0.956);
      const y =
        0.95 +
        (0.16 - 0.097 * low) * f.tilt +
        (0.41 * walk - (1.181 - 0.81 * low) * near) -
        0.886 * climb +
        (rising || bank ? 0 : f.enter * 3.2);
      camera.position.set(x, y, z);
      camera.lookAt(
        x + 6.4 + pan * 1.05 - 0.286 * walk,
        y +
          1.159 -
          3.06 * low +
          0.641 * f.tilt +
          1.466 * walk * walk -
          2.156 * climb -
          1.45 * near -
          (rising || bank ? 0 : 3.7 * f.enter),
        z - 22.3,
      );
      if (fromStream > 0) {
        const slide = T.MathUtils.smoothstep(fromBank, 0.272, 0.869);
        camera.position.z += 7.143 * fromStream;
        camera.position.x -= 2.352 * fromStream;
        camera.position.y += 0.245 * fromStream;
        camera.rotateY(0.531 * slide);
        camera.rotateX(-0.046 * slide);
      }
      const head = perch(f.time);
      const flower = head.crown;
      const spread = ensemble(f);
      const rise = rising ? f.enter : 0;
      const close = T.MathUtils.smootherstep(walk, 0.582, 0.974);
      const release = T.MathUtils.smootherstep(rise, 0.049, 0.358);
      const hold = close * (1 - release);
      const back = Math.max(0, 1.05 - camera.aspect);
      const nearX = 7.39 + (flower.x - 7.654) * 0.44 + 0.048 * pan;
      const nearY = 0.693 + 0.144 * tight + 0.043 * f.tilt;
      const nearZ = -6.026 + 0.86 * back + 0.374 * spread;
      if (close > 0 && rise < 0.527) {
        const travel = close * (1.574 - 0.574 * close);
        const leaving = T.MathUtils.smootherstep(rise, 0, 0.527);
        camera.position.lerp(aim.set(nearX, nearY, nearZ), travel * (1 - leaving));
        // Hold the flower on the lower third; keep the perspective of
        // the far ridge when the lens lifts to meet the gull.
        orientation.copy(camera.quaternion);
        aim.set(7.61 + 0.043 * tight + (flower.x - 7.654) * (0.46 + 0.271 * tight), 0.488, -6.784);
        camera.lookAt(aim);
        camera.quaternion.slerp(orientation, 1 - hold);
      }
      if (rising) {
        const u = f.enter;
        const slope = T.MathUtils.smootherstep(u, 0, 0.527);
        const lift = T.MathUtils.smootherstep(u, 0.191, 0.816);
        const catchUp = Math.sin(Math.PI * T.MathUtils.smoothstep(u, 0, 0.436));
        camera.translateZ(-6.622 * slope - 14.341 * lift);
        camera.translateX(0.836 * slope - 1.634 * lift);
        camera.translateY(0.456 * catchUp + 7.648 * lift);
        camera.rotateX(
          0.247 * T.MathUtils.smootherstep(u, 0.046, 0.584) - 0.092 * T.MathUtils.smootherstep(u, 0.54, 0.889),
        );
        camera.rotateZ(0.026 * Math.sin(6.28 * lift));
      }
      const framing = flight.frame(f, head, spread);
      const leadWing = flight.targets.at(0);
      lens.aperture = 0;
      if (leadWing) {
        leadWing.anchor.getWorldPosition(lens.subject);
        const follow =
          T.MathUtils.smoothstep(walk, 0.016, 0.218) * (1 - T.MathUtils.smoothstep(walk, 0.248, 0.529)) * (1 - spread);
        lens.aperture =
          (0.0132 - 0.0048 * spread) * low +
          0.008 * follow * (1 - low) +
          (0.023 - 0.009 * spread) * close * (1 - T.MathUtils.smootherstep(rise, 0.006, 0.192));
        if (framing) {
          lens.subject.lerp(framing.subject, framing.weight);
          lens.aperture = T.MathUtils.lerp(lens.aperture, 0.019, framing.weight);
        }
      }
      if (bank) {
        const crossing = 1 - fromBank;
        const blur =
          T.MathUtils.smoothstep(crossing, 0.135, 0.391) * (1 - T.MathUtils.smoothstep(crossing, 0.514, 0.83));
        if (blur > 0) {
          camera
            .getWorldDirection(lens.subject)
            .multiplyScalar(flyingRange(crossing, camera.aspect))
            .add(camera.position);
          lens.aperture = T.MathUtils.lerp(lens.aperture, 0.0151, blur);
        }
      }
      lead(f);
    },
    dispose() {
      scene.remove(prairie.group);
      prairie.dispose();
      disposeScene(scene);
    },
  };
}
