import * as T from 'three';
import { addTerrain, grid } from './terrain';
import { nearFirs } from './spruce';
import { frostFlowers } from './frostFlowers';
import { polarNight, frozenLake } from './polarLight';
import { snowDrifts } from './rime';
import { bankGarden } from './bankGarden';
import { meadow, meadowStems } from './meadow';
import { createEnsemble, groupFraming } from '@/scenes/ensemble';
import { streamBlossom } from './keepsakes';
import { byTheBank, overBank, flyingRange } from './meadowFlight';
import { lilyPads } from './lilyPads';
import { springLight } from './springLight';
import { seasonalLens } from './seasonalLens';
import { snowPath } from './farObjects';
import {
  gl,
  surfaceVS,
  sky,
  noise,
  ridges,
  ranges,
  random,
  smooth,
  terrainHeight,
  flecks,
  disposeScene,
  type Place,
} from './common';

function shore(z: number, sign: number) {
  // The open water narrows into a bend. Leave the right-hand
  // shallows clear for the same first flower after the snow melts.
  const old = 4.67 - 0.146 * z + sign * (1.73 * Math.sin(0.36 * z - 0.64) + 0.63) + 1.36 * noise(0.54 * z, 4);
  const inlet =
    3.934 + 0.631 * noise(z * 0.662, 3.7) + 0.482 * Math.sin(z * 0.418 + 0.69) - 0.169 * Math.cos(z * 0.973);
  const bend = sign * (0.948 * Math.sin(z * 0.295 - 0.271) - 1.31 * Math.sin(z * 0.172 - 0.378));
  const reach = smooth(-1.4, -6.74, z);
  return T.MathUtils.lerp(old, inlet + bend + 2.84 * smooth(-11.9, -18.7, z), reach);
}
function height(x: number, z: number) {
  const offset = Math.abs(x) - shore(z, Math.sign(x));
  const bank = smooth(-1.28, 3.74, offset);
  const beyond = smooth(-19.8, -24.1, z);
  const lee = 0.56 * noise(0.25 * x, 0.42 * z) + 0.238 * Math.sin(z * 0.39 + x * 0.22);
  const shelf = 0.16 * noise(x * 0.83 + 4, z * 0.817);
  return (
    -0.374 +
    shelf +
    (1.28 + lee) * bank +
    (0.64 + 0.76 * lee) * beyond +
    Math.min(0.391, smooth(0.54, 4.72, offset) * 0.39) +
    0.346 * smooth(3.6, 6.2, z)
  );
}
export function winterTerrain() {
  const hills = ridges('winter');
  // Keep the lunar crescent above the highest ridge.
  for (const [j, hill] of hills.entries()) {
    const a = hill.position;
    for (let i = 0; i < a.length; i += 3) {
      a[i + 1] *= j === 2 ? 0.81 : 0.57 + 0.25 * smooth(4, 48, Math.abs(a[i]));
    }
  }
  const grass = meadowStems(false, (r) => {
    const meadow = r() < 0.785;
    const z = meadow ? 1.737 - r() * 5.869 : 5.4 - r() * 18;
    const x = meadow ? 3.94 + r() * 4.133 : (r() < 0.68 ? 1 : -1) * (3.46 + r() ** 1.395 * 8.61);
    const h = height(x, z);
    return h > 0.004 ? [x, h, z] : null;
  });
  return { hills, snow: grid(102, 12, -53, 280, 198, height), grass };
}

function woods(
  scene: T.Scene,
  time: T.IUniform<number>,
  plane: T.PlaneGeometry,
  lamps: T.IUniform<T.Vector4[]>,
  year: T.IUniform<number>,
) {
  const r = random(883);
  const coords: number[][] = [];
  function plant(x: number, z: number, h: number) {
    coords.push([x, terrainHeight(plane, x, z) - 0.04, z, h]);
  }
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 34; i++) {
      const z = -4 - r() * 30;
      plant(sign * (shore(z, sign) + 1.08 + r() * 5.74), z, 1.08 + r() ** 1.32 * 3.54);
    }
  }
  for (let i = 0; i < 25; i++) {
    const z = -21.71 - r() * 11.614;
    const x = (r() - 0.5) * 18.3;
    if (terrainHeight(plane, x, z) > 0.086) plant(x, z, 0.811 + Math.pow(r(), 1.67) * 3.13);
  }
  plant(-6.72, -1.94, 5.31);
  plant(-6.54, -3.04, 3.81);
  plant(7.49, -4.93, 6.31);
  plant(7.91, -7.9, 3.28);
  for (let i = 0; i < 25; i++) plant((r() - 0.5) * 25, -39 - r() * 6, 1.23 + r() * 1.92);
  return nearFirs(scene, time, coords, lamps, year);
}

const snow =
  gl +
  `
 varying vec3 P,N;
 uniform vec4 lamps[8];uniform float year;
 void main(){
   vec3 n=normalize(N);
   float d=distance(cameraPosition,P);
   float powder=evFbm2(P.xz*vec2(2.78,4.3));
   float ground=evNoise2(P.xz*13.65);
   float slope=dot(n,normalize(vec3(-.79,.4,.19)));
   float shadow=evFbm2(P.xz*vec2(.5,2.)+.636*powder);
   float high=smoothstep(.03,.862,.524+.38*slope+.221*(powder-.45)+.195*shadow);
   vec3 col=mix(vec3(.136,.236,.448),vec3(.741,.861,.998),high);
   col+=vec3(.026,.103,.075)*powder+.041*(ground-.5);
   float silt=evFbm2(P.xz*vec2(1.8,3.17)+1.82*shadow);
   float wave=evNoise2(vec2(P.z*3.,P.x*27.)+.45*silt+1.33*shadow);
   float shelf=(1.-smoothstep(.0,.479,P.y))*(1.-.713*powder);
   col*=.613+.243*shadow+.108*silt-.216*shelf;
   col+=vec3(.21,.233,.237)*(.119+.881*high)*(.519*silt+.181*wave)*smoothstep(.067,.497,P.y);
   float shadeLine=bell((P.y-.066+.072*(silt-.519))*41.);
   col*=1.-shadeLine*.234;
   col+=vec3(.036,.074,.097)*bell(P.y*8.7);
   float glitter=evHash21(floor(P.xz*134.));
   col+=vec3(.67,.89,1.)*smoothstep(.991,1.,glitter)*(1.-smoothstep(2.,11.,d));
   for(int i=0;i<8;i++) {
    vec4 lamp=lamps[i];
    col+=vec3(.173,.61,.838)*lamp.w*exp(-2.*length(lamp.xz-P.xz));
   }
   col=mix(col,vec3(.118,.228,.394),haze(d,.033)*.85);
   float sunrise=bell((year-.318)*7.);
   col+=vec3(.706,.32,.156)*(.248+.68*high)*sunrise;
   float bank=evFbm2(P.xz*1.96+powder*.45);
   float clear=year+.163*(bank-.417)+.141*shadow-.071*P.y+.071*abs(P.x)/6.;
   float soil=smoothstep(.437,.593,clear);
   float shoots=smoothstep(.573,.827,clear);
   col=mix(col,vec3(.65,.761,.816)+.185*high,smoothstep(.296,.514,year)*.86);
   vec3 green=mix(vec3(.062,.239,.151),vec3(.262,.474,.137),smoothstep(.213,.764,bank*.741+.41*high));
   vec3 earth=mix(vec3(.195,.154,.144),vec3(.394,.324,.237),bank);
   vec3 grass=mix(earth,green,shoots)*(.616+.582*high+.151*ground);
   grass*=mix(.57,1.,smoothstep(.0,.173,P.y));
   float leaves=evFbm2(P.xz*vec2(.791,1.686)+.217*powder+.045*sin(time*.613));
   float shade=.85+.15*smoothstep(.29,.651,leaves);
   shade-=.39*bell(length((P.xz-vec2(5.91,-3.23))*vec2(.424,.737)))*(.44+leaves);
   shade-=.427*bell(length((P.xz-vec2(6.601,2.313))*vec2(.394,.751)))*(.39+bank);
   grass*=max(.263,shade);
   grass=mix(grass,vec3(.684,.843,.811),.77*haze(d,.044));
   col=mix(col,grass,soil);
   gl_FragColor=vec4(col+.019*grain(),1.);
 }`;
export function winter(land = winterTerrain(), spring = false): Place {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(56, 1, 0.047, 410);
  const time = { value: 0 },
    clock = { value: 0 };
  const year = { value: spring ? 1 : 0 };
  const heavens = sky(scene, time, polarNight, clock);
  heavens.uniforms.year = year;
  ranges(scene, 'winter', land.hills, year);
  const powder = new T.ShaderMaterial({ uniforms: { time, year }, vertexShader: surfaceVS, fragmentShader: snow });
  const drift = addTerrain(scene, powder, land.snow);
  drift.name = 'snowfield';
  const lights = frostFlowers(scene, camera, drift.geometry, time);
  const needles = woods(scene, time, drift.geometry, lights.lamps, year);
  const flower = createEnsemble(scene, camera, 5, streamBlossom);
  const guide = spring ? byTheBank(scene) : undefined;
  const air = spring ? springLight(scene, time, year) : undefined;
  const pads = spring ? lilyPads(scene, time, year) : undefined;
  const lens = seasonalLens();
  const cluster = groupFraming(2);
  const turnFromSnow = new T.Quaternion();
  const flurry = new T.Vector3();
  const plants = bankGarden(scene, drift.geometry, year, time);
  const drifts = snowDrifts(scene, drift.geometry, year, time);
  for (let i = 0; i < land.grass.blades.length; i += 3) {
    const p = land.grass.blades;
    p[i + 1] = terrainHeight(drift.geometry, p[i], p[i + 2]) + 0.028;
    land.grass.lengths[i] *= 1.37;
  }
  const grasses = meadow(scene, time, land.grass, undefined, year);
  const lily = [
    [-0.061, -0.032],
    [0.674, -0.416],
    [-0.814, -0.791],
    [0.274, -1.346],
    [-0.449, -1.743],
  ];
  const aim = new T.Vector3();
  const low = new T.Vector3();
  const springEye = new T.Vector3(1.513, 1.357, 3.897);
  const springAim = new T.Vector3(2.398, 0.124, -3.83);
  const lake = frozenLake(scene, time, lights.lamps, guide?.drip);
  const distanceMarks = snowPath(scene);
  powder.uniforms.lamps = lights.lamps;
  const snowfall = flecks(scene, time, true, lights.lamps, year);
  return {
    scene,
    camera,
    targets: spring ? flower.targets : lights.targets,
    guide: guide?.anchor,
    lens,
    press(pointer) {
      lake.tap(pointer, camera);
    },
    update(f) {
      time.value = f.time;
      const thawing = f.crossing === 'thaw';
      const towardGrass = f.crossing === 'meadow' ? f.enter : 0;
      const progress = thawing ? (spring ? 1 - f.enter : f.enter) : spring ? 1 : 0;
      year.value = progress;
      lens.aperture = 0;
      if (air) air.visible = progress > 0.538;
      if (pads) pads.visible = progress > 0.57;
      guide?.frame(f, progress);
      // Before the first sprout all vertices coincide below the bank.
      // Skip those instances in both the lake reflection and the main pass.
      if (grasses) grasses.visible = progress > 0.431;
      plants.blooms.visible = progress > 0.432;
      plants.snow.visible = progress < 0.609;
      drifts.visible = progress < 0.563;
      snowfall.visible = progress < 0.369;
      clock.value = spring ? 1 : f.walk;
      if (!spring) distanceMarks(f);
      const slim = 1 - smooth(0.45, 1.01, camera.aspect);
      const fov = T.MathUtils.lerp(58 + slim * 12, 56 + slim * 13, smooth(0.077, 0.764, progress));
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      const winterWalk = spring ? 1 : f.walk;
      const aimAngle = (0.67 + 0.372 * f.tilt + 1.14 * winterWalk) / 15;
      camera.position.set(
        (1 - 0.76 * slim) * (0.147 + 0.515 * Math.sin(winterWalk * 4.33) + 0.296 * f.pan),
        1.487 + 0.097 * f.tilt - 0.672 * Math.sin(2.61 * winterWalk),
        6.36 - 6.21 * winterWalk,
      );
      aim.set(0.33 * f.pan + 0.21 - 0.361 * winterWalk, camera.position.y + 15 * aimAngle, camera.position.z - 15);

      const thaw = smooth(0.106, 0.887, progress);
      // Let time pass in place before moving towards the cove. The
      // mountains never move relative to the lake's actual reflection.
      camera.position.lerp(springEye, thaw);
      camera.position.y += 0.428 * Math.sin(Math.PI * thaw);
      aim.lerp(springAim, thaw);
      let room = 0;
      if (spring && guide) {
        const spread = cluster(f);
        const glide = T.MathUtils.smootherstep(f.walk, 0.019, 0.766);
        // Equal changes in apparent size on the long dolly. The last
        // few centimetres run sideways, tracing the open flower's rim.
        const walk = (1 - Math.exp(-1.67 * glide)) / (1 - Math.exp(-1.67));
        const dolly = smooth(0.279, 0.997, f.walk);
        const upright = 1 - smooth(0.707, 1.317, camera.aspect);
        const lateral = 0.218 * (1 - dolly) + 0.519 * upright * (1 - spread);
        const narrow = smooth(0.738, 0.421, camera.aspect);
        const fieldAtRest = fov - (17 - 6 * spread - 8 * slim);
        const width = camera.aspect * 2 * Math.tan(T.MathUtils.degToRad(fieldAtRest * 0.5));
        const solo = Math.max(0.176 + 0.163 * slim, 0.674 / width - 0.702);
        const group = 0.988 + 0.38 * slim + 0.781 * (1 - smooth(0.719, 1.365, camera.aspect));
        const back = T.MathUtils.lerp(solo, group, spread);
        camera.position.lerp(
          low.set(
            2.451 - lateral + 0.074 * f.pan,
            0.246 + 0.333 * spread + 0.086 * slim + 0.043 * f.tilt,
            0.749 + back,
          ),
          walk,
        );
        const gaze = 0.031 * slim + 0.017 * (1 - slim) + (0.079 + 0.053 * dolly) * smooth(0.886, 1.78, camera.aspect);
        // Aim at points on the same plane to avoid a late snap down
        // from the horizon as the viewing distance changes.
        if (walk > 0) {
          aim.sub(springEye).multiplyScalar(0.489).add(springEye);
          aim.lerp(
            low.set(
              2.618 + gaze * (1 - spread) + 0.053 * spread,
              0.031 + 0.012 * dolly + 0.03 * (1 - slim) * (1 - smooth(1.399, 1.765, camera.aspect)) * (1 - spread),
              -0.29 * spread + 0.111,
            ),
            walk,
          );
        }
        room =
          narrow *
          spread *
          (0.923 + 0.19 * walk) *
          smooth(0.607, 0.927, progress) *
          (1 - smooth(0, 0.196, towardGrass));
        const perch = guide.anchor.position;
        const pull = T.MathUtils.smootherstep(towardGrass, 0.004, 0.215);
        const launch = smooth(0.231, 0.407, towardGrass);
        const flight = overBank(towardGrass);
        let field = T.MathUtils.lerp(fov, fieldAtRest, glide);
        lens.subject.set(2.618, 0.063, 0.111);
        lens.aperture = (0.023 - 0.016 * spread) * smooth(0.174, 0.746, f.walk);
        if (towardGrass) {
          const bead = smooth(0.167, 0.238, towardGrass) * (1 - smooth(0.251, 0.354, towardGrass));
          camera.position.lerp(
            low.set(
              3.132 + 0.116 * smooth(0.095, 0.32, towardGrass) + 0.029 * f.pan,
              0.46 + 0.073 * slim + 0.128 * launch,
              0.204 + 0.266 * slim + 0.261 * launch + 0.059 * bead,
            ),
            pull,
          );
          aim.lerp(perch, pull);
          // Lead the butterfly through the narrow edge of a phone as
          // the camera moves sideways. Leave the tip in view for the drop.
          aim.x -= (0.043 + 0.042 * slim * bead) * pull;
          aim.x += 0.092 * upright * Math.sin(Math.PI * pull);
          aim.y += 0.043 * pull * (1 - 0.51 * launch) - 0.079 * bead * (1 - 0.451 * slim);
          field = T.MathUtils.lerp(field, 34.71 + 16 * slim + 9 * launch + 5.18 * bead, pull);
          lens.subject.lerp(perch, smooth(0.037, 0.172, towardGrass));
          lens.aperture = T.MathUtils.lerp(lens.aperture, 0.024, smooth(0, 0.177, towardGrass));
          lens.aperture *= (1 - 0.084 * smooth(0, 0.364, flight)) * (1 - smooth(0.541, 0.86, flight));
          if (flight > 0) {
            // Turn from the last bearing, not back towards the twig
            // after it has passed the camera.
            aim.sub(camera.position).normalize();
            const turn = T.MathUtils.smootherstep(flight, 0.0, 0.744);
            const cross = smooth(0, 0.934, flight);
            camera.position.lerp(low.set(7.823, 1.546, -0.796), cross);
            const h = terrainHeight(drift.geometry, camera.position.x, camera.position.z);
            const crest = smooth(0.266, 0.674, flight);
            camera.position.y = Math.max(
              camera.position.y - 0.152 * Math.sin(Math.PI * cross),
              h + 0.491 + 0.302 * crest,
            );
            const dir = low.set(1, 0.092, -0.317).normalize();
            aim.lerp(dir, turn).normalize();
            // The lens moves with the subject once it has left the stem.
            // Nearby blades cross the eye out of focus, rather than
            // dragging sharp blades and their highlights across the wing.
            low.copy(camera.position).addScaledVector(aim, flyingRange(flight, camera.aspect));
            lens.subject.lerp(low, smooth(0.0, 0.195, flight));
            aim.add(camera.position);
            field = T.MathUtils.lerp(field, 45 + 13 * slim, turn);
          }
        }
        camera.fov = field;
        camera.updateProjectionMatrix();
      }
      camera.lookAt(aim);
      if (room) camera.translateZ(room);
      let framing: ReturnType<typeof flower.frame>;
      if (!spring) {
        const group = cluster(f);
        const near =
          T.MathUtils.smootherstep(f.walk, 0.286, 0.962) * (1 - T.MathUtils.smootherstep(progress, 0.118, 0.423));
        framing = lights.frame(f, smooth(0.191, 0.479, progress), (snow) => {
          if (!near || group === 1) return;
          // Follow the last glint in the ice. Leave the crystal before
          // sunrise so both views are back on the very same bank at thaw.
          snow.getWorldPosition(flurry);
          const hold = near * (1 - group);
          const reach = 0.221 + 1.85 * slim + 0.51 * (1 - smooth(0.62, 1.197, camera.aspect));
          const push = hold * (1.479 - 0.479 * hold);
          low.set(flurry.x - 0.517 + 0.146 * f.pan, 0.728 + 0.127 * slim + 0.07 * f.tilt, flurry.z + 1.922 + reach);
          camera.position.lerp(low, push);
          turnFromSnow.copy(camera.quaternion);
          low.copy(flurry);
          low.x -= 0.188 * (1 - slim);
          low.y += 0.074;
          camera.lookAt(low);
          camera.quaternion.slerp(turnFromSnow, 1 - hold);
          camera.fov -= 11.671 * hold;
          camera.updateProjectionMatrix();
          lens.subject.copy(flurry);
          lens.aperture = hold * 0.017;
        });
      } else
        lights.lamps.value.forEach((p) => {
          p.w = 0;
        });
      if (spring || progress > 0.7 || flower.targets.length) {
        const blossom = flower.frame(
          spring ? f : { ...f, cue: undefined },
          (actor, m) => {
            const [x, z] = lily[m.slot] ?? lily[0];
            const point = m.layout(
              x * (1 - 0.549 * slim),
              z + (0.12 + 0.23 * slim) * Math.sin(m.slot * 1.88),
              (m.count === 1 ? 1.227 : 1.121) - 0.032 * m.slot,
            );
            const phase = m.ordinal * 2.399;
            const lift = 0.69 * m.hover + m.focus;
            const presence = T.MathUtils.smootherstep(m.presence, 0, 1);
            const unfold = smooth(0.659 + 0.026 * m.slot, 0.879 + 0.021 * m.slot, progress);
            const size = point.z * presence * (1 + 0.176 * lift) * unfold;
            actor.update(
              f.time,
              2.679 + point.x + 0.022 * Math.sin(0.49 * f.time + phase),
              0.143 + point.y + 0.013 * Math.cos(0.562 * f.time + phase),
              size,
              lift,
              phase,
              unfold,
            );
            return size * 0.18;
          },
          (goal, p, _actor, m) => {
            goal.eye.set(p.x + (m.slot === 4 ? 0.43 : -0.21) + f.pan * 0.089, p.y + 0.58 + f.tilt * 0.064, p.z + 1.114);
            goal.aim.copy(p);
          },
        );
        if (spring) framing = blossom;
      }
      lake.aim(camera, 1, progress);
      if (framing) {
        lens.subject.lerp(framing.subject, framing.weight);
        if (spring) lens.subject.y += 0.053 * framing.weight;
        lens.aperture = T.MathUtils.lerp(lens.aperture, 0.018, framing.weight);
      }
    },
    dispose() {
      lake.dispose();
      needles.dispose();
      disposeScene(scene);
    },
  };
}
