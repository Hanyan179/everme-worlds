// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, sky, disposeScene, type Place } from './common';
import { starCloud, starLight } from '../starlight';
import { cometBearing } from './orbitalSun';
import { calendar } from './calendar';
import { stellarNotes } from './resonance';
import { iceNotes } from './farObjects';

const skyglow = `
vec3 paintSky(vec3 d,vec2 uv){
  float a=evFbm2(uv*2.34+.9);
  float f=evFbm2(uv*7.6+.77*a);
  vec3 blue=mix(vec3(.003,.007,.018),vec3(.047,.084,.183),a*f*.73);
  float cold=stars(uv,182.,.46)+stars(uv,66.,.7);
  return blue+vec3(.61,.78,1.)*cold+vec3(1.,.76,.57)*stars(uv,38.,.53);
}`;

// Glowing filaments sit in the same tilted plane as the orbiting stars.
// The inner gap keeps a view of the night beyond as the camera enters.
const halo =
  gl +
  `
  uniform float opacity;
  uniform vec4 lightArc;
  varying vec2 point;
  void main(){
    vec2 p=point;
    float r=length(p);
    if(r>1.)discard;
    float a=atan(p.y,p.x)-.019*time;
    float rip=.021*cos(3.*a-.42)+.014*sin(5.*a+.82);
    float band=.546+rip;
    float dist=r-band;
    float billow=evFbm2(p*8.4+vec2(.1,-.8));
    vec2 q=p+.038*vec2(billow,evFbm2(p*11.23));
    float cloud=evFbm2(16.*q+.67*billow);
    float grit=evFbm2(q*74.+billow*3.);
    float mist=evNoise2(q*380.+cloud*9.);
    float wisp=dist+.078*(billow-.54)+.096*(cloud-.5)+.027*(grit-.47);
    float weave=sin(7.*a+54.*wisp+1.1);
    float fold=.022*weave+.054*cos(a*2.+.56);
    float bank=bell(8.45*wisp);
    float vein=bell(38.*(wisp+.025*weave+fold));
    float rim=bell(85.*(wisp-fold+.092));
    float eclipse=bell((wisp+.04*sin(a*4.)-.062)*30.);
    float light=.725+.214*cos(4.*a+10.*dist)+.19*sin(7.*a)+.12*cos(13.*a-1.45);
    float filaments=.19+.72*grit+.27*cloud+.12*mist;
    float flux=pow(filaments,2.)*max(.08,light);
    float dust=.32+.68*smoothstep(.17,.68,1.-cloud+.6*(billow-.5)+.26*(grit-.5)-eclipse*.32);
    vec3 warm=vec3(1.47,.824,.441);
    vec3 blue=vec3(.17,.493,.942);
    vec3 gas=mix(blue,vec3(.435,.229,.826),billow*1.043);
    gas+=vec3(.91,.126,.294)*pow(smoothstep(.55,.92,cloud+.158*mist),2.)*.87;
    vec3 fire=mix(warm,vec3(.685,.836,1.),smoothstep(-.15,.029,wisp));
    vec3 col=gas*(.21*bell(wisp*4.53)+.83*bank+.242*vein)*flux*dust;
    col+=fire*(.63*vein+.96*rim+.146*bank)*flux*(.49+.68*mist);
    col+=warm*(.52*bell(26.*(wisp+.095+fold))+.097*bell((wisp+.12)*9.))*grit*light;
    col+=vec3(.135,.073,.152)*(.17+.52*cloud)*bell(r*2.5);
    col+=warm*bell(r*9.95)*(.071+.17*cloud)+vec3(1.,.9,.71)*.433*bell(r*42.);
    // The light grazes the filaments in their own plane. The diffuse
    // reflection follows the dial hand, never inventing a date marker.
    vec2 radius=p/max(.0001,r);
    float sun=dot(radius,vec2(cos(lightArc.x),sin(lightArc.x)));
    float pointer=dot(radius,vec2(cos(lightArc.y),sin(lightArc.y)));
    float arc=exp(-8.*max(.0,1.-sun));
    float moving=exp(-47.*max(.0,1.-pointer));
    float reflected=lightArc.w*mix(.483*arc,moving,lightArc.z);
    float crest=bell(31.*(wisp+.022*weave));
    vec3 prism=mix(vec3(.489,.648,1.),vec3(1.,.542,.198),smoothstep(-.06,.014,wisp));
    col+=prism*reflected*(.117*bank+.361*crest+.538*vein+.21*rim)*(.51+.844*grit);
    col=1.-exp(-col*1.19);
    gl_FragColor=vec4(col,(1.-smoothstep(.76,1.,r))*opacity);
  }`;

export function createGalaxy(
  time: T.IUniform<number>,
  opacity: T.IUniform<number> = { value: 1 },
  far = false,
  lightArc = { value: new T.Vector4(0, 0, 0, 0) },
) {
  const system = new T.Group();
  system.rotation.order = 'ZXY';
  system.rotation.set(-1.065, 0, 0.365, 'ZXY');
  const mist = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { opacity, time, lightArc },
      vertexShader: `varying vec2 point;
      void main(){point=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: halo,
    }),
  );
  system.add(mist);
  const light = starCloud(
    far ? 5400 : 47200,
    448720,
    time,
    (i, rng, p, c) => {
      const angle = rng() * Math.PI * 2;
      const lane = i % 6;
      const outlier = i % 10 === 0;
      const spread = rng() + rng() + rng() - 1.5;
      const ripple = 0.021 * Math.cos(3 * angle - 0.42) + 0.014 * Math.sin(5 * angle + 0.82);
      const loop =
        lane === 0 ? -0.116 + 0.031 * Math.cos(2 * angle + 0.47) : lane === 1 ? 0.085 + 0.049 * Math.sin(3 * angle) : 0;
      const r = 0.546 + ripple + loop + spread * (outlier ? 0.448 : lane <= 1 ? 0.038 : 0.142);
      const depth = (rng() + rng() + rng() - 1.5) * (outlier ? 0.228 : 0.064) + 0.023 * Math.sin(4 * angle + 0.24);
      p.set(Math.cos(angle) * r, Math.sin(angle) * r, depth);
      const cool = rng();
      if (r < 0.468 + 0.05 * rng() || cool < 0.106) c.set(1, 0.802, 0.593);
      else if (cool > 0.94) c.set(1, 0.49, 0.62);
      else c.set(0.359 + 0.31 * rng(), 0.632 + 0.22 * rng(), 1);
      c.multiplyScalar((0.21 + 0.59 * rng()) * (1 - T.MathUtils.smoothstep(r, 0.72, 0.955)));
    },
    `
    float rot=.019*time;
    p.xy=mat2(cos(rot),sin(rot),-sin(rot),cos(rot))*p.xy;
  `,
    far ? 38 : 12,
  );
  light.cloud.material.uniforms.strength = opacity;
  light.spread.value = far ? 0.59 : 0.916;
  system.add(light.cloud);
  const central = starLight(
    { u_time: time, u_opacity: opacity, u_pixelRatio: { value: 1 } },
    new T.Vector3(1, 0.711, 0.392),
    0.42,
  );
  central.lamp.scale.setScalar(0.429);
  central.uniforms.power.value = 0.418;
  system.add(central.lamp);
  return system;
}

// The old location key remains stable for saved collections and links.
export function saturn(): Place {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(44, 1, 0.02, 430);
  const time = { value: 0 };
  sky(scene, time, skyglow);
  const orbitTime = { value: 0 };
  const lightArc = { value: new T.Vector4() };
  const stars = createGalaxy(orbitTime, undefined, false, lightArc);
  // The material lives in XY. SceneRing uses a horizontal X,-Z plane.
  const track = new T.Object3D();
  track.rotation.x = Math.PI * 0.5;
  stars.add(track);
  const foreground = starCloud(
    4160,
    12973,
    time,
    (_, rng, p, c) => {
      p.set(rng() * 27 - 13.5, rng() * 18 - 9, rng() * 18 - 3);
      c.set(0.51, 0.73, 1);
      if (rng() > 0.85) c.set(1, 0.737, 0.52);
    },
    `
    p.z+=drift*.85;
    energy=.63;
 `,
    4.15,
  );
  scene.add(stars, foreground.cloud);
  const distanceMarks = iceNotes(stars);
  const years = calendar(stars, time);
  const notes = stellarNotes(scene, camera, time);
  const loc = new T.Vector3(),
    ray = new T.Raycaster(),
    plane = new T.Plane();
  let pulse = 0;
  return {
    scene,
    camera,
    anchor: stars,
    ring: { frame: track, radius: 0.546 },
    targets: notes.targets,
    press(pointer) {
      years.choose(pointer, camera);
      ray.setFromCamera(pointer, camera);
      plane.setFromNormalAndCoplanarPoint(new T.Vector3(0, 0, 1).applyQuaternion(stars.quaternion), stars.position);
      if (ray.ray.intersectPlane(plane, loc) && loc.distanceTo(stars.position) < stars.scale.x) pulse = 1;
    },
    update(f) {
      const aspect = camera.aspect;
      time.value = f.time;
      const dive = T.MathUtils.smootherstep(f.walk, 0, 1);
      const tall = 1 - T.MathUtils.smoothstep(aspect, 0.468, 1.21);
      pulse = f.reduced ? 0 : Math.max(0, pulse - f.dt * 0.562);
      foreground.drift.value = dive;
      const air = f.crossing === 'clock' ? f.enter : 0;
      const bank = T.MathUtils.smootherstep(air, 0, 0.793);
      // The calendar edge tilts into the accretion disc. Only its dust
      // gains angular speed. The stars at infinity keep their own time.
      orbitTime.value = f.time + 28.7 * bank * bank;
      stars.position.y = 0;
      stars.position.x = 0;
      stars.scale.setScalar(7.36 - 3.871 * bank);
      stars.rotation.set(
        -1.13 + 0.618 * dive + 0.048 * f.tilt - 0.676 * bank,
        0,
        T.MathUtils.lerp(0.372 + 0.541 * tall - 0.272 * dive + 0.034 * f.pan, 0.167, bank),
        'ZXY',
      );
      const z =
        (13.4 + Math.max(0, 1 / aspect - 1.062) * 6.41) * (1 - 0.377 * dive) + 4.6 * (f.enter - air) - 0.933 * bank;
      camera.position.set(f.pan * 0.834 - 1.73 * dive, 0.53 * f.tilt + 0.77 * dive, z);
      camera.lookAt(
        (1 - tall) * (-0.746 + 0.611 * dive) + 0.13 * f.pan,
        -0.42 + 0.16 * f.tilt - 0.12 * tall + 0.323 * air,
        0,
      );
      if (f.crossing === 'cluster') {
        camera.translateZ(-4.631 * T.MathUtils.smootherstep(f.enter, 0, 0.981));
        camera.rotateX(0.145 * f.enter);
      }
      distanceMarks(f);
      notes.frame(f, pulse);
      const visible = 1 - T.MathUtils.smootherstep(f.enter, 0.012, 0.512);
      const hand = years.frame(visible, camera, !!f.reduced);
      const flight = f.crossing === 'orbit' ? 1 - f.enter : 1;
      const angle = cometBearing(flight) - 0.68 * dive;
      lightArc.value.set(
        angle,
        hand ? Math.atan2(hand.y, hand.x) : angle,
        hand ? visible : 0,
        (1 - bank) * (0.89 + 0.34 * pulse),
      );
    },
    dispose: () => disposeScene(scene),
  };
}
