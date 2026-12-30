import { orbitalSun } from './orbitalSun';
import { lightFlight } from './farObjects';
import * as T from 'three';
import { createCometBody } from '../cometBody';
import { createProjectShuttle, projectSeed } from '../projectWake';
import { lightSail, sailCloth } from './lightSail';
import { disposeScene, sky, type Place } from './common';
import { starCloud } from '../starlight';
import { createEnsemble } from '@/scenes/ensemble';

const sunrise = `
uniform float dusk;
uniform vec4 disc;
uniform vec3 direct;
float cloud(vec2 p) {
  return evFbm2(p*1.36+.43*evFbm2(p*1.93));
}
vec3 paintSky(vec3 d,vec2 uv){
  float x=uv.x;
  float hill=uv.y+.238-.22*x+.244*x*x+.038*dusk;
  float dawn=bell((x-disc.x)*3.91);
  float entering=smoothstep(-.014,.019,disc.z);
  float edge=max(.00019,.53*fwidth(hill));
  vec2 mist=vec2(uv.x*.84,uv.y+.34*x);
  float dust=evFbm2(mist*4.3+1.7*evFbm2(mist*2.1));
  float speck=evFbm2(mist*vec2(27.,59.)+dust*4.6);
  float veil=bell((mist.y-.187)*4.);
  vec3 starscape=mix(vec3(.002,.008,.026),vec3(.038,.042,.105),dust*.68);
  starscape+=vec3(.051,.033,.09)*pow(dust,2.)+.34*vec3(.136,.37,.716)*veil*speck*dust;
  float flakes=stars(uv,42.,.7)+stars(uv,137.,.484)+stars(uv,294.,.28);
  starscape+=mix(vec3(.569,.848,1.),vec3(1.,.832,.731),speck)*flakes;
  // The cold outer atmosphere stays visible before the sun clears
  // the limb. The lower, warmer arc brightens as the disc rises.
  vec3 air=mix(vec3(.124,.427,.974),vec3(1.,.408,.137),dawn*(.31+.69*entering));
  float altitude=max(0.,hill);
  vec3 outLight=starscape*(1.-.31*entering*dawn)
       +air*(.459*exp(-altitude*42.)+.118*exp(-altitude*8.));
  if(hill<0.){
    float view=sqrt(max(.00001,-hill));
    vec2 q=vec2(x*6.7+time*.023-view*.41,view*14.8);
    float shade=cloud(q+vec2(.022,.145));
    float cloudMass=cloud(q);
    float land=evFbm2(q*.81+2.4);
    float continent=smoothstep(.47,.55,land+.016*speck);
    vec3 deep=mix(vec3(.022,.057,.149),vec3(.072,.098,.181),continent);
    float reflection=.77*bell((x-disc.x+(cloudMass-.48)*.24)*14.);
    float morning=smoothstep(-.28,.83,entering+hill*2.46+.32*dawn);
    deep*=.537+.463*morning;
    deep+=direct*vec3(.772,.374,.124)*reflection*dawn*(1.-continent);
    vec3 twilight=mix(vec3(.145,.264,.564),vec3(.91,.418,.426),dawn*.73);
    vec3 litCloud=mix(twilight,vec3(.951,.881,1.),clamp(.076+4.8*(shade-cloudMass)+.49*dawn,.0,1.));
    float cloudy=smoothstep(.45,.74,cloudMass+.081*evNoise2(q*24.));
    float city=pow(evNoise2(q*69.),9.)*smoothstep(.56,.72,evNoise2(q*7.))*(1.-cloudy)*continent;
    litCloud*=.173+.827*morning;
    vec3 earth=mix(deep,litCloud,cloudy)+vec3(1.,.62,.26)*city*(1.83-1.28*morning);
    outLight=mix(.667*air+.073,earth,smoothstep(.0,.247,view));
    outLight+=air*.14*bell(view*3.3)+vec3(.217,.216,.39)*cloudy*.039;
  }
  vec2 q=uv-disc.xy;
  float shine=length(q);
  float core=(1.-smoothstep(disc.w-edge,disc.w+edge,shine))*smoothstep(-edge,edge,hill);
  float width=.0014+edge;
  float thread=bell(hill/width)*.0014/width;
  float veilLight=bell((hill-.007)*119.);
  outLight+=vec3(.242,.619,1.)*(.319+.18*entering)*veilLight;
  outLight+=mix(vec3(.493,.635,1.),vec3(1.,.754,.461),dawn)*thread*(.583+.571*entering);
  vec3 scatter=mix(vec3(.537,.192,.118),vec3(1.,.541,.244),entering);
  outLight+=scatter*(.21*bell(shine*10.1)+.32*bell(shine*34.));
  float graze=bell((hill-.002)*197.)*bell(q.x*12.)*bell(disc.z*92.);
  outLight+=vec3(.94,.471,.173)*graze;
  outLight+=direct*(core*2.8+.684*bell(shine*75.)+.235*bell(q.y*301.)*bell(q.x*16.));
  return outLight;
}`;

// A stream seen obliquely from below. Stars on the near side cross the camera
// first. A cooler dust lane and a much fainter, warmer echo wind around it.
function milkyWay(scene: T.Scene, time: T.IUniform<number>) {
  const dust = starCloud(
    21300,
    33267,
    time,
    (i, rng, p, color) => {
      const u = (rng() - 0.5) * 2;
      const w = Math.pow(rng(), 1.84);
      const x = u * 17.3;
      const z = (rng() - 0.5) * 9.6 - 2.6 + w * (rng() - 0.5) * 12;
      const spiral = x * 0.5 + w * 0.26 + z * 0.19;
      const y = 0.298 * x - 0.43 - 0.02 * x * x + 0.44 * Math.sin(spiral) + 0.12 * z;
      const band = i % 5 === 2;
      const thickness = (rng() - 0.5) * (w * 6.85 + 0.3);
      p.set(x, y + thickness + (band ? 1.68 + 0.37 * Math.sin(x * 0.26) : 0), z);
      const warm = rng() < 0.147;
      if (warm) color.set(1.03, 0.72, 0.477);
      else color.set(0.44, 0.7, 1);
      color.multiplyScalar(
        (0.58 + 0.48 * rng()) * (band ? 0.54 : 1) * (0.58 + 0.42 * Math.pow(Math.cos(x * 0.27 - z * 0.72), 2)),
      );
    },
    `
    p.x+=.33*sin(time*.177+position.z*.15)+drift*(.75+.17*position.z);
    p.y+=.11*sin(.23*time+position.x*.36);
    p.z+=drift*(1.74+1.39*sin(1.1*position.y));
    energy=1.-smoothstep(9.,17.,abs(position.x));
  `,
    15,
  );
  scene.add(dust.cloud);
  const near = starCloud(
    2400,
    46893,
    time,
    (_, rng, p, c) => {
      p.set(rng() * 24 - 12, rng() * 14 - 7, rng() * 11);
      c.set(0.528, 0.76, 1).lerp(new T.Vector3(0.981, 0.74, 0.51), Math.pow(rng(), 3));
    },
    `
    p.z=mod(position.z+time*.046+drift*4.7,11.);
    p.x+=.061*sin(.27*time+b);
    energy=.61*sin(3.14159*p.z/11.);
  `,
    6,
  );
  scene.add(near.cloud);
  return (height: number) => {
    near.drift.value = height;
    dust.drift.value = height;
    dust.strength.value = 1.03 + height * 0.26;
    dust.spread.value = 1.38 + 0.12 * height;
    dust.cloud.position.y = height * 1.08;
  };
}

const wide = [
  [-0.154, 0.02, 1.08],
  [0.228, 0.279, 0.67],
  [0.61, 0.073, -0.26],
  [-0.462, -0.327, -0.05],
  [0.174, -0.215, 0.9],
  [0.611, 0.436, -0.46],
];
const slim = [
  [-0.311, -0.186, 0.81],
  [0.315, 0.05, 0.35],
  [0.44, 0.361, -0.31],
];
export function workshop(): Place {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(47, 1, 0.025, 420);
  const time = { value: 0 },
    altitude = { value: 0 };
  const body = createCometBody(time, Math.min(1.5, globalThis.devicePixelRatio || 1));
  const core = body.cometHeadGroup;
  body.cometUniforms.u_opacity.value = 1;
  scene.add(core);
  const sun = orbitalSun();
  const horizon = sky(scene, time, sunrise, altitude);
  Object.assign(horizon.uniforms, sun.uniforms);
  const glow = milkyWay(scene, time);
  const distanceMarks = lightFlight(scene);
  const inverse = new T.Matrix4();
  let sail: T.BufferGeometry | undefined;
  const wake = new T.Vector3();
  const cast = createEnsemble(
    scene,
    camera,
    6,
    (parent, index) => {
      const star = createProjectShuttle(body.cometUniforms, 'flight-' + index);
      const wing = lightSail((sail ??= sailCloth()), time, body.cometUniforms.u_opacity, sun.uniforms);
      const anchor = new T.Group();
      star.group.position.set(0.102, 0, 0.032);
      anchor.add(star.group, wing.fabric);
      parent.add(anchor);
      return { parent, anchor, star, wing, ordinal: -1 };
    },
    false,
  );
  return {
    scene,
    camera,
    anchor: core,
    targets: cast.targets,
    update(f) {
      distanceMarks(f);
      const aspect = Math.min(1.65, camera.aspect);
      const compact = camera.aspect < 0.94;
      const frame = compact ? slim : wide;
      const speed = f.walk;
      const through = f.crossing === 'orbit' ? f.enter : 0;
      const x = aspect * 4.86;
      time.value = f.time;
      altitude.value = speed;
      sun.update(speed, camera.aspect);
      glow(speed);
      camera.position.set(
        f.pan * 0.62 + 0.32 * speed,
        0.34 * f.tilt + 0.75 * speed,
        12.8 - speed * 1.73 + 3.58 * f.enter - through * 6.4,
      );
      camera.lookAt(0.16 * f.pan + 0.12 * speed, 0.12 * f.tilt + speed * 0.34 + through * 1.38, 0);
      core.position.set(-x * 0.52 + 0.084 * Math.sin(0.216 * f.time), 1.94 + 0.136 * Math.sin(0.55 * f.time), 0.36);
      core.rotation.z = 0.48 + 0.047 * Math.sin(0.36 * f.time);
      // The same nucleus recedes into the next star field. Only the flight
      // through the halo bends its path. Normal project views keep both tails.
      core.scale.setScalar((compact ? 0.46 : 0.84) * (1 - 0.97 * T.MathUtils.smoothstep(through, 0.063, 0.671)));
      body.cometUniforms.u_opacity.value = 1 - T.MathUtils.smoothstep(through, 0.28, 0.56);
      body.cometUniforms.u_bend.value = 2.775 * T.MathUtils.smoothstep(through, 0.067, 0.364);
      // The transfer lens moves the real comet head along the projected
      // time ring after this frame. Bring the works into its own frame
      // before that move so they enter and leave along the same tail.
      core.updateMatrixWorld();
      inverse.copy(core.matrixWorld).invert();
      const furl = T.MathUtils.smootherstep(through, 0, 0.236);
      cast.frame(
        f,
        (actor, m, cue) => {
          const row = frame[m.slot] ?? wide[m.slot];
          const { x: lane, y: high, z: depth, w: order } = m.layout(row[0], row[1], row[2], m.slot);
          if (actor.ordinal !== m.ordinal) {
            actor.ordinal = m.ordinal;
            actor.wing.seed.value = projectSeed('sail-' + m.ordinal);
          }
          if (actor.parent.parent !== core) core.add(actor.parent);
          actor.parent.visible = m.presence > 0 && cue.count > 0;
          const phase = actor.wing.seed.value * 6.28318;
          const arrival = T.MathUtils.smootherstep(m.presence, 0, 1);
          const wave = (f.time - 0.42 * order) * 0.583;
          const turn = phase + wave;
          const slide = m.direction * (1 - arrival) * (m.arriving ? 1 : -1);
          const drift = 0.094 * Math.sin(turn) + 0.077 * Math.cos(wave * 0.67);
          actor.anchor.position.set(
            lane * x + 0.119 * Math.cos(0.6 * turn) + slide * 1.9,
            high * 4.76 + drift + 0.26 * slide,
            depth + 0.163 * Math.sin(turn * 0.42) + 0.12 * m.hover,
          );
          wake.set(0.537 + 0.296 * order, 0.027 + 0.044 * Math.sin(phase), 0);
          actor.anchor.position.applyMatrix4(inverse).lerp(wake, furl);
          const size = (compact ? 0.714 : 1.03) * (0.98 + 0.13 * Math.sin(phase)) * (1 - 0.032 * order);
          const held = Math.min(1, 0.57 * m.hover + m.focus);
          const span = size * (1 + 0.332 * held) * (1 - 0.91 * furl) * arrival;
          actor.anchor.scale.setScalar(Math.max(0.0001, span / core.scale.x));
          actor.anchor.rotation.set(
            0.16 * Math.sin(turn) + 0.124 * held,
            0.114 * Math.cos(wave) - 0.193 * held,
            (0.323 + 0.069 * Math.cos(turn) - core.rotation.z) * (1 - furl),
          );
          actor.wing.focus.value = held * (1 - furl);
          actor.wing.fabric.visible = arrival > 0.001 && through < 0.56;
          actor.star.strength.value = 0.891 + 0.141 * held;
          actor.star.arrival.value = arrival;
          return size * 0.397;
        },
        (goal, p) => {
          goal.eye.set(
            p.x - 0.438 + f.pan * 0.29,
            p.y - 0.14 + 0.19 * f.tilt,
            p.z + (compact ? Math.max(4.24, 2.98 / aspect) : 3.47),
          );
          goal.aim.copy(p);
          goal.x = compact ? 0.5 : 0.658;
        },
      );
    },
    dispose: () => disposeScene(scene),
  };
}
