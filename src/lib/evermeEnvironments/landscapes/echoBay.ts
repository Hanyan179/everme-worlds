// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { harborLaunch, passenger, pitchAtSea } from '../landingLife';
import { launchWake } from '../launchWake';
import { fitOars } from '../rowing';
import { launchLights } from '../launchLights';
import { diveFloat, floatCenter } from './diveFloat';
import { rayBelowBow, raySight } from '@/scenes/ocean/eagleRay';
import { disposeScene, sky, gl, type Place } from './common';
import { channelX, inletTerrain, archZ } from './seaArch';
import { inletCliffs, noonSky } from './inletCliffs';
import { eveningFlight } from './sloop';
import { addWater } from './water';

// The first strokes belong to the same tiller and oarlocks as at home.
// Coast through the arch, turn to starboard and slip into the water
// beside this boat. There is no trip to the autumn station on this route.
export function echoBay(land = inletTerrain()): Place {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(45, 1, 0.04, 440);
  const time = { value: 0 },
    day = { value: 0 };
  sky(scene, time, noonSky);
  const stone = inletCliffs(scene, time, land);
  const float = diveFloat(scene, time);
  const wake = launchWake();
  const water = addWater(scene, time, false, camera, day, {
    arch: stone,
    wash: wake.strength,
    floatCenter: float.tether,
  });
  const findRay = rayBelowBow(
    scene,
    time,
    gl + 'float hash(vec2 p){return evHash21(p);} float noise2(vec2 p){return evNoise2(p);}',
  );
  eveningFlight(scene, time, day);
  const launch = harborLaunch(time),
    frame = new T.Group();
  frame.add(launch);
  launchLights(launch);
  scene.add(frame);
  const stroke = fitOars(launch, frame, 0);
  // The cove uses display-referred water and rocks. Develop the PBR
  // timber once here whether this is the main or the refracted view.
  frame.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    const mat: unknown = part.material;
    if (!(mat instanceof T.MeshStandardMaterial || mat instanceof T.MeshBasicMaterial)) return;
    mat.toneMapped = false;
    mat.onBeforeCompile = (program) => {
      program.fragmentShader = program.fragmentShader.replace(
        '#include <colorspace_fragment>',
        `
        vec3 c=gl_FragColor.rgb*1.132;
        gl_FragColor.rgb=pow(clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),.0,1.),vec3(.4545));`,
      );
    };
  });
  const sun = new T.DirectionalLight(0xffe3a6, 2.44);
  sun.position.set(4.31, 10, -5.79);
  const fill = new T.HemisphereLight(0xd9f5ff, 0x65bfc2, 1.58);
  scene.add(sun, fill);
  const eye = new T.Vector3(),
    aim = new T.Vector3(),
    tip = new T.Vector3();
  const sight = new T.Vector3();
  const { smootherstep: ease, smoothstep: s, lerp: mix } = T.MathUtils;
  return {
    scene,
    camera,
    targets: [float.target],
    press(pointer) {
      water.press(pointer);
      if (findRay.press(pointer, camera)) return 'dive';
    },
    hull: launch,
    update(f) {
      time.value = f.time;
      const w = f.walk;
      const cruise = f.crossing === 'jetty' ? 1 - f.enter : 1;
      const dive = f.crossing === 'dive' ? f.enter : 0;
      const slim = 1 - s(camera.aspect, 0.491, 1.36);
      // One heading through the arch, one bank toward the school.
      // The stroke eases out before the first fin passes the rail.
      const approach = Math.min(w / 0.89, 1);
      const t = approach < 0.76 ? approach / 0.88 : 1 - (1 - approach) ** 2 / (0.48 * 0.88);
      const turn = ease(approach, 0.669, 1);
      const open = 1 - ease(cruise, 0.208, 0.994);
      const heading = Math.PI * 0.5 - 0.243 - 1.571 * turn;
      const z =
        mix(20.82, -31.142, t) + (24.69 + 22.37 * open) * open + 0.128 * Math.sin(1.34 * f.time) * (1 - 0.875 * turn);
      const x =
        mix(channelX + 0.376 * Math.sin(t * 5.983), -4.37, turn) -
        2.61 * Math.sin(Math.PI * turn) +
        0.056 * Math.cos(f.time * 0.861) * (1 - 0.653 * turn);
      frame.position.set(x, 0, z);
      frame.rotation.y = heading;
      launch.position.y = 0.016 + 0.044 * Math.sin(f.time * 1.52);
      pitchAtSea(launch, f.time);
      const effort = stroke(f.time, cruise, w * ease(cruise, 0.86, 1), f.reduced);
      water.floating.value.set(x, z, heading + launch.rotation.y);
      wake.advance(f.time, x, z, heading + launch.rotation.y, f.reduced);
      water.closeWater.value = 0.353 + 0.647 * ease(dive, 0.06, 0.448);
      const shadow = 1 - s(2.12, 5.14, Math.abs(z - archZ - 1.31));
      sun.intensity = 2.11 - shadow * 1.94;
      fill.intensity = 1.33 - 0.736 * shadow;
      passenger(f.time, 0, launch.position.y, 0, eye, aim, cruise);
      eye.z -= 0.182 * ease(w, 0.29, 0.527) * (1 - ease(w, 0.66, 0.872));
      eye.x += 0.043 * effort;
      eye.y += 0.019 * effort;
      eye.applyQuaternion(frame.quaternion).add(frame.position);
      aim.applyQuaternion(frame.quaternion).add(frame.position);
      const cove = ease(cruise, 0.558, 0.977);
      const tilt = cove * (0.184 + 0.186 * Math.sin(Math.PI * ease(w, 0.018, 0.749)));
      // Follow the underside of the arch overhead. Broaden the field
      // at the same time so the bow light stays in the lower frame.
      const overhead = ease(w, 0.187, 0.387) * (1 - ease(w, 0.404, 0.536)) * cove;
      aim.y += 4.291 * tilt + (0.827 - 0.24 * slim) * overhead - 0.396 * turn + 0.476 * f.tilt * cove;
      aim.x += (0.467 - 0.222 * slim) * f.pan * cove;
      const alongside = ease(w, 0.776, 0.992);
      const glide = 0.56 + 0.178 * ease(w, 0.559, 0.76) + 0.262 * alongside;
      findRay.update(frame, w, glide, dive, slim, aim, tip, !!f.reduced);
      const track = cove * (1 - ease(w, 0.555, 0.746));
      if (track > 0) {
        sight.copy(tip).sub(eye).normalize().multiplyScalar(4.45).add(eye);
        aim.x = T.MathUtils.lerp(aim.x, sight.x, track * (0.24 + 0.28 * slim));
        aim.y = T.MathUtils.lerp(aim.y, sight.y, track * (0.181 + 0.144 * overhead));
      }
      float.update(w, dive, tip, f.cue);
      // Both courses end at the same school. Only a real entry supplies
      // a bell buoy. Nothing interrupts a swim through unbound water.
      const look = ease(w, 0.514, 0.843) * (1 - ease(w, 0.867, 0.993));
      if (look > 0) {
        sight.copy(floatCenter);
        sight.y -= 0.246;
        sight.lerp(tip, 0.25 + 0.135 * slim);
        sight.sub(eye).normalize().multiplyScalar(4.4).add(eye);
        aim.lerp(sight, look);
      }
      // Steer toward the next bank before the ray leaves a narrow lens.
      // Keep the bearing defined when the swimmer pitches forward.
      let yaw = Math.atan2(aim.x - eye.x, eye.z - aim.z);
      const bend = ease(w, 0.46, 0.571) * (1 - ease(w, 0.826, 0.936));
      if (bend > 0) {
        const target = Math.atan2(tip.x - eye.x, eye.z - tip.z);
        const limit = 0.241 * Math.max(0.35, camera.aspect);
        const gap = target - yaw;
        yaw += bend * (gap - limit * Math.tanh(gap / limit));
        const length = Math.hypot(aim.x - eye.x, aim.z - eye.z);
        aim.x = eye.x + length * Math.sin(yaw);
        aim.z = eye.z - length * Math.cos(yaw);
      }
      const pitch = Math.atan2(aim.y - eye.y, Math.hypot(aim.x - eye.x, aim.z - eye.z));
      if (dive > 0) {
        const lean = ease(dive, 0, 0.286);
        const launch = ease(dive, 0.013, 0.442);
        const reach = ease(dive, 0.064, 0.496);
        const heave = 0.027 * Math.sin(f.time * 1.131 + reach * 1.683);
        // Move past the shroud on the starboard side. Keep looking into
        // the water with the mast and bow to the left of the swimmer.
        eye.x += 1.434 * launch + 0.148 * Math.sin(Math.PI * launch) - 1.037 * Math.sin(Math.PI * reach);
        eye.z += (4.211 + 0.176 * slim) * reach;
        eye.y = mix(eye.y + 0.153 * Math.sin(Math.PI * launch), 0.249 + heave, ease(dive, 0.143, 0.496));
        tip.sub(eye);
        const offset = raySight.starboard(f.time) * (1 - 0.488 * slim);
        const heading = Math.atan2(tip.x, -tip.z) - Math.atan(offset);
        const sight = Math.atan2(tip.y, Math.hypot(tip.x, tip.z)) + Math.atan(raySight.below(f.time));
        const bearing = mix(yaw, heading, lean);
        const inclination = mix(pitch, sight, lean);
        aim.set(eye.x + Math.sin(bearing), eye.y + Math.tan(inclination), eye.z - Math.cos(bearing));
      }
      const fov = 45 + (11.17 + 14.21 * slim) * cove + 5.146 * shadow * cove + (14.8 - 4.3 * slim) * overhead;
      const angle = mix(fov, 49, ease(dive, 0.036, 0.438));
      if (camera.fov !== angle) {
        camera.fov = angle;
        camera.updateProjectionMatrix();
      }
      camera.position.copy(eye);
      camera.lookAt(aim);
    },
    dispose: () => disposeScene(scene),
  };
}
