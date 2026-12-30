import { groupFraming } from '@/scenes/ensemble';
import { passingGull } from '@/scenes/daybreak/passage';
import { crownPixels } from '../copse';
import { breakers } from './breakers';
import { shoreVillage } from './shoreVillage';
import { seasonalLens } from './seasonalLens';
import { redMaple } from './redMaple';
import { offshore } from './farObjects';
import { grid, addTerrain } from './terrain';
import { eveningFlight, sailboats } from './sloop';
import * as T from 'three';
import { gl, sky, noise, ranges, ridges, disposeScene, surfaceVS, type Place } from './common';
import { addWater } from './water';
import { meadow, meadowStems } from './meadow';

const dusk = `
uniform float dusk;
vec3 paintSky(vec3 d,vec2 uv){
  float h=d.y;
  float lit=bell((uv.x+.32)*1.92);
  vec3 color=mix(vec3(.904,.611,.55),vec3(.99,.681,.332),lit);
  color=mix(color,vec3(.793,.467,.535),smoothstep(.006,.19,h));
  color=mix(color,vec3(.248,.233,.494),smoothstep(.08,.468,h));
  color=mix(color,vec3(.037,.096,.228),smoothstep(.31,.79,h));
  vec2 u=vec2(uv.x-time*.0024,uv.y-.08*uv.x);
  float a=evFbm2(u*vec2(3.,21.)+.14*evNoise2(u*vec2(7.,14.)));
  float b=evFbm2(u*vec2(6.,96.)+a);
  float mask=smoothstep(.493,.74,.74*a+.38*b)*smoothstep(.02,.14,h);
  color=mix(color,mix(vec3(.98,.61,.471),vec3(.423,.324,.501),smoothstep(.38,.768,a+.182*h)),mask*.94);
  // A lingering band of the same sunlit cloud that the gull
  // has just crossed. The gap sits over the mouth of the estuary.
  vec2 line=vec2(atan(d.x,-d.z)*2.3-time*.0087,h*10.);
  float bank=evFbm2(line*1.84+1.337*evFbm2(line*1.47));
  float curls=evFbm2(line*6.734+bank);
  float rise=.178+.137*(bank-.54)+.086*sin(line.x*2.11-.154)+.08*curls;
  float edge=rise-h;
  float mass=smoothstep(-.036,.019,edge)*smoothstep(.06,.172,h);
  vec3 light=mix(vec3(.728,.438,.523),vec3(1.,.88,.61),smoothstep(.47,.823,bank+.173*curls));
  color=mix(color,light,.653*mass);
  color+=vec3(.224,.164,.111)*bell((edge-.014)*54.)*smoothstep(.079,.21,h);
  vec2 p=uv-vec2(-.31,.066-.136*dusk);
  float r=length(p);
  color+=vec3(.33,.196,.084)*exp(-4.75*r)+vec3(.59,.42,.29)*exp(-21.*r);
  vec3 blue=mix(vec3(.913,.494,.399),vec3(.285,.236,.453),smoothstep(-.036,.113,h));
  blue=mix(blue,vec3(.035,.076,.214),smoothstep(.073,.432,h));
  blue+=vec3(.16,.065,.047)*bell((uv.x+.31)*4.)*bell(h*11.);
  blue+=vec3(.28,.128,.12)*mask;
  color=mix(color,blue,smoothstep(.16,1.,dusk));
  color=mix(color,vec3(1.,.986,.865),1.-smoothstep(.023,.0245,r));
  // A layer of humid air catches the last light at the skyline.
  float marine=1.-smoothstep(.0,.054,max(h,0.));
  color=mix(color,mix(vec3(.958,.671,.545),vec3(.683,.36,.437),dusk),.558*marine*(1.-exp(-61.*r)));
  color+=(stars(uv,69.,.648)+stars(uv,118.,.32))*smoothstep(.05,.4,h)*dusk;
  return color;
}`;

function headland(x: number, z: number) {
  const rim = z + x * 0.68 - 1.15 + Math.sin(x * 1.2) * 0.38 + 0.58 * (noise(x * 0.49, z * 0.66) - 0.5);
  return (
    2.34 +
    0.205 * Math.sin(x * 0.61 + z * 0.77) +
    0.32 * noise(x * 0.38, z * 0.4) +
    0.19 * x -
    Math.pow(Math.max(0, 1.5 - rim), 1.72) * 0.815
  );
}

export function autumnTerrain() {
  const coast = grid(58, 14, -27, 208, 157, headland);
  // Three weathered fingers of rock disappearing into the tide.
  const islands = grid(134, -2, -75, 275, 118, (x, z) => {
    const cape = (cx: number, cz: number, w: number, h: number) =>
      Math.exp(-(((x - cx) / w) ** 2 + ((z - cz) / (w * 0.44)) ** 2)) * h;
    const grain = noise(x * 0.48, z * 0.7, 4);
    const extent =
      cape(25, -22, 16, 5.07) +
      cape(3.35, -18.61, 6.31, 2.74) +
      cape(5.2, -15, 4.613, 1.742) +
      cape(13, -36, 8.34, 2.73) +
      cape(-19, -36, 11.6, 3.714) +
      cape(-37, -28, 8.174, 4.027) +
      cape(8, -42, 19.4, 7.764) +
      cape(1, -18, 2.4, 1.83);
    // The tide has cut a navigable channel to the outer mooring.
    // Keep its line of sight open at the waterline, even at low eye level.
    const channel = cape(-2.5, -18.58, 3.77, 1.73);
    return -1.83 + extent * (0.68 + grain * 0.7) + grain * 1.48 - channel;
  });
  const grass = meadowStems(true, (r) => {
    const x = 12.7 * (r() - 0.362),
      z = 8 - r() * 11;
    const h = headland(x, z);
    return h < 1.9 || Math.abs(x + Math.sin(z * 0.74) * 0.44) < 0.128 + 0.084 * r() ? null : [x, h, z];
  });
  return {
    hills: ridges('autumn'),
    coast,
    islands,
    grass,
    crowns: typeof document === 'undefined' ? crownPixels() : undefined,
  };
}
export function autumn(land = autumnTerrain()): Place {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(49, 1, 0.04, 440),
    time = { value: 0 };
  const twilight = { value: 0 };
  sky(scene, time, dusk, twilight);
  ranges(scene, 'autumn', land.hills);
  eveningFlight(scene, time, twilight);
  const lead = passingGull(scene, camera, 'cape');
  const maple = redMaple(scene, time, twilight);
  const lens = seasonalLens();
  const glance = new T.Vector3(),
    aim = new T.Vector3(),
    step = new T.Vector3();
  const framing = groupFraming(2);
  const outerLane = groupFraming(4);
  const distanceMarks = offshore(scene);
  const boats = sailboats(scene, camera, time, twilight);
  let attention = 0;
  const water = addWater(scene, time, false, camera, twilight);
  const soil = new T.ShaderMaterial({
    uniforms: { time, dusk: twilight },
    vertexShader: surfaceVS,
    fragmentShader:
      gl +
      `
    varying vec3 P,N;uniform float dusk;
    void main(){
      float d=distance(P,cameraPosition);
      float rough=evFbm3(P*2.33);
      float lichen=evFbm3(P*8.73+rough);
      float sand=evNoise2(P.xz*41.24+.47*P.y);
      float strata=evNoise2(vec2(P.x+P.z,P.y*5.3+P.x*.47));
      vec2 shoulder=P.xz-vec2(3.35,-18.61);
      float tower=length(shoulder);
      float light=max(0.,dot(normalize(N),vec3(-.85,.29,-.32)));
      float crags=smoothstep(.038,.741,P.y)*(1.-smoothstep(1.51,3.212,P.y));
      float seam=sin(29.4*(P.y+.086*P.x+.138*rough)+2.711*lichen);
      float mineral=smoothstep(.426,.719,rough*.636+.4*lichen);
      vec3 rock=mix(vec3(.096,.087,.144),vec3(.393,.28,.257),rough*.49+light*.43);
      vec3 col=mix(rock,vec3(.453,.237,.102),smoothstep(.61,.95,N.y)*smoothstep(.46,1.34,P.y)*(.47+.51*rough));
      float coast=smoothstep(.27,1.163,P.y)*(1.-smoothstep(1.43,2.647,P.y));
      col=mix(col,vec3(.205,.173,.109),coast*smoothstep(.394,.741,lichen));
      col*=.426+rough*.478+strata*.27+.147*sand+.198*lichen;
      col=mix(col,vec3(.167,.132,.124)+vec3(.11,.083,.038)*mineral,.442*mineral*smoothstep(.16,.667,P.y));
      col*=1.+.143*crags*seam-.33*bell(tower*1.27);
      col+=vec3(.139,.083,.041)*light*crags*(.45+.66*mineral);
      col*=.716+.284*smoothstep(.07,.508,P.y);
      col+=vec3(.28,.186,.142)*(1.-smoothstep(.03,.21,P.y));
      col=mix(col,vec3(.762,.472,.521),haze(d,.012));
      col=mix(col,col*vec3(.277,.391,.576)+vec3(.014,.021,.063),.897*dusk);
      col+=vec3(.141,.042,.011)*exp(-1.3*distance(P,vec3(5.681,2.59,-15.21)))*dusk;
      gl_FragColor=vec4(col+grain()*.033,1.);
    }`,
  });
  const cliff = addTerrain(scene, soil, land.coast);
  breakers(scene, land.islands, time, twilight);
  breakers(scene, land.coast, time, twilight);
  const islands = addTerrain(scene, soil, land.islands);
  const mooring = shoreVillage(scene, islands.geometry, cliff.geometry, time, twilight, land.crowns);
  meadow(scene, time, land.grass, twilight);
  return {
    targets: boats.targets,
    lens,
    scene,
    camera,
    press: water.press,
    update(frame) {
      // Give the leaf time in the plane of focus while the sun keeps
      // its course. Reversing a gesture retraces the very same curve.
      const offset = frame.walk - 0.47;
      const f = {
        ...frame,
        walk: frame.walk - 0.684 * offset * (1 - T.MathUtils.smoothstep(Math.abs(offset), 0, 0.327)),
      };
      distanceMarks(f);
      time.value = f.time;
      const close = (f.cue?.focus ?? -1) >= 0 ? 1 : 0;
      attention = f.reduced ? close : T.MathUtils.damp(attention, close, 3.42, f.dt);
      // Looking at a sail changes the lens, never the hour of the day.
      twilight.value = f.walk;
      const tall = 1 - T.MathUtils.smoothstep(camera.aspect, 0.46, 1.1);
      const spread = framing(f);
      const blend = (alone: number, many: number) => T.MathUtils.lerp(alone, many, spread);
      const falling =
        T.MathUtils.smootherstep(f.walk, 0.158, 0.399) * (1 - T.MathUtils.smootherstep(f.walk, 0.501, 0.638));
      const pan = (1 - 0.68 * tall) * f.pan * (1 - 0.861 * falling);
      const weight = T.MathUtils.smoothstep(camera.aspect, 0.9, 1.48);
      const dive = f.crossing === 'dive' ? f.enter : 0;
      const inbound =
        f.crossing === 'jetty' ||
        f.crossing === 'dive' ||
        f.crossing === 'rail' ||
        f.crossing === 'dawn' ||
        f.crossing === 'descent'
          ? 0
          : f.enter;
      const leaf = maple(f.walk, spread, tall, f.time, dive);
      lens.subject.copy(leaf);
      lens.aperture = 0.021 * falling * (1 - attention) * (1 - T.MathUtils.smoothstep(f.enter, 0, 0.31));
      water.closeWater.value = T.MathUtils.smootherstep(dive, 0.182, 0.51);
      // Stay on the promontory. The changing angle opens the bay from right to left.
      camera.position.set(
        blend(0.36 * pan - 3.79 * f.walk, -1.05 - 1.28 * f.walk + 0.29 * pan),
        4.09 + 0.53 * Math.sin(f.walk * Math.PI) + inbound * 2.3,
        blend(7.5, 6.8) - f.walk * blend(1.82, 1.4) + inbound,
      );
      aim.set(
        blend(
          -1.05 - 2.06 * tall + 1.179 * pan - f.walk * (4.08 + 1.51 * weight - 1.52 * tall),
          -6.35 + 0.58 * tall + 0.9 * pan,
        ),
        blend(3.22 + 0.46 * f.walk + 0.72 * f.tilt, 2.63 + 0.75 * f.walk + 1.33 * f.tilt),
        blend(-5.5, -15.2),
      );
      // A phone needs both the point of arrival on the right and the
      // closest mooring on the left. Only turn away once walking the bank.
      const headland =
        tall * (1 - T.MathUtils.smootherstep(f.walk, 0.069, 0.646)) * (1 - T.MathUtils.smootherstep(dive, 0, 0.436));
      camera.position.y += 0.224 * headland;
      aim.x += blend(1.984, 2.685) * headland;
      // Frame the channel between the port mooring and the lamp. Using
      // bearings keeps both on screen as the eye moves along the cliff.
      // Let the rail take over at the same dusk angle in either direction.
      const moving = f.crossing === 'descent' || f.crossing === 'jetty' || f.crossing === 'dawn';
      const guiding =
        (1 - T.MathUtils.smoothstep(dive, 0.0, 0.31)) * (1 - T.MathUtils.smoothstep(moving ? f.enter : 0, 0, 0.329));
      const outer = outerLane(f);
      const left = Math.atan2(
        T.MathUtils.lerp(blend(-5.67 - 1.34 * f.walk, -7.487), -13.336, outer) - camera.position.x,
        camera.position.z + T.MathUtils.lerp(blend(15.68, 10.79), 14.69, outer),
      );
      const right = Math.atan2(3.35 - camera.position.x, camera.position.z + 18.61);
      const panoramic = T.MathUtils.radToDeg(2 * Math.atan(Math.tan((right - left) * 0.682) / camera.aspect));
      const cloud = f.crossing === 'descent' ? T.MathUtils.smootherstep(f.enter, 0.06, 0.614) : 0;
      const classic =
        49 +
        18.741 * tall * cloud +
        20.17 * headland * (1 - cloud) -
        blend(8, 4.6) * f.walk * (1 - attention) * (1 - T.MathUtils.smoothstep(dive, 0, 0.714));
      const coastLens = T.MathUtils.lerp(classic, Math.max(classic, Math.min(94, panoramic)), guiding);
      const sight = Math.atan2(aim.x - camera.position.x, camera.position.z - aim.z);
      const half = Math.atan(0.756 * camera.aspect * Math.tan(T.MathUtils.degToRad(coastLens * 0.5)));
      const bearing = T.MathUtils.clamp(sight, right - half, left + half);
      aim.x = T.MathUtils.lerp(aim.x, camera.position.x + (camera.position.z - aim.z) * Math.tan(bearing), guiding);
      if (f.crossing === 'descent') {
        // The sailboats, tower and maple are already in the bay when
        // the first break appears. Descend along the channel and settle
        // into the very same eye height as the free walk on the bluff.
        const t = 1 - f.enter;
        const high = 1 - T.MathUtils.smootherstep(t, 0.061, 0.934);
        const pitch = 0.119 + 0.118 * Math.sin(Math.PI * T.MathUtils.smoothstep(t, 0.028, 0.822)) + 0.029 * tall;
        const lift = 1 - T.MathUtils.smootherstep(t, 0.343, 0.991);
        const turn = T.MathUtils.smoothstep(t, 0.13, 0.81);
        // Skirt the seaward side of the maple. Near branches travel to
        // the right of the lighthouse until we are level with the bluff.
        const bank = Math.sin(Math.PI * T.MathUtils.smootherstep(t, 0.348, 1));
        const bend = (3.192 + 0.583 * tall) * bank;
        camera.position.x -= (4.09 - 1.683 * tall) * high + bend;
        camera.position.y += 15.867 * high;
        camera.position.z += 6.17 * high;
        const eyeYaw = -0.012 - 0.064 * turn + tall * (-0.063 + 0.164 * turn);
        const sight = aim.sub(camera.position).normalize();
        const course = glance.set(eyeYaw + bend / 32, -pitch, -1).normalize();
        sight.lerp(course, lift).normalize();
        aim.copy(sight).add(camera.position);
      } else if (f.crossing === 'dawn') {
        const shoreward = T.MathUtils.smootherstep(f.enter, 0.0, 0.577);
        camera.position.lerp(step.set(-4.38, 5.621, -0.518), shoreward);
        aim.lerp(glance.set(-9.731, 3.96, -25.61), shoreward);
      }
      if (dive > 0) {
        // Follow the reflection out into the bay. The hull stays beyond
        // the lens, even with the innermost of the five moorings occupied.
        const run = T.MathUtils.smootherstep(dive, 0, 0.837);
        const skim = T.MathUtils.smootherstep(dive, 0.016, 0.518);
        const tide = Math.sin(f.time * 1.138 + run * 1.61);
        // Pass between the moorings rather than flying through the
        // smaller sloop on the port side in a portrait composition.
        const channel = blend(-4.635 - 1.832 * tall, -5.541);
        const bow = boats.targets[0]?.anchor.parent;
        const shoulder = T.MathUtils.smootherstep(dive, 0.43, 0.797);
        const lane = bow?.visible ? T.MathUtils.lerp(channel, bow.position.x - 0.13, shoulder) : channel;
        const reach = T.MathUtils.smootherstep(dive, 0.314, 0.827);
        step.set(lane + 0.1 * pan, 0.23 + 0.035 * tide, -10.43 - 2.497 * reach);
        const eyeHeight = T.MathUtils.lerp(camera.position.y, step.y, skim);
        camera.position.lerp(step, run);
        camera.position.x += 0.347 * Math.sin(run * Math.PI);
        // Keep the upper camera just clear of the crests. The optical
        // pass traces the actual water surface around the submerged eye.
        camera.position.y = eyeHeight - 0.143 * T.MathUtils.smootherstep(dive, 0.419, 0.66);
        const dip = Math.sin(Math.PI * T.MathUtils.smootherstep(dive, 0.021, 0.619));
        const close = T.MathUtils.smootherstep(dive, 0, 0.447);
        glance.set(lane + 0.16 - 0.14 * tall, 0.125 - 1.34 * dip + 0.071 * tide, -16.72);
        aim.lerp(glance, close);
      }
      mooring(camera, aim, f.crossing === 'jetty' ? 1 - f.enter : 0);
      camera.lookAt(aim);
      const view =
        f.crossing === 'jetty'
          ? T.MathUtils.lerp(coastLens, 45, T.MathUtils.smootherstep(f.enter, 0.0, 0.296))
          : coastLens;
      if (camera.fov !== view) {
        camera.fov = view;
        camera.updateProjectionMatrix();
      }
      water.startFrame();
      boats.frame(f, water.wake);
      lead(f);
    },
    dispose: () => disposeScene(scene),
  };
}
