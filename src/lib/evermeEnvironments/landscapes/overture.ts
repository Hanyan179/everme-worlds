// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { currentTheme, onTheme } from '@/lib/theme';
import { projectArrival, takeTurn } from '@/store/arrivalLens';
import { getEarthHomeCoords } from '@/store/evermeStage';
import { createObsidianEarth, OBSIDIAN_EARTH_RADIUS } from '../obsidianEarth';
import { starCloud, starLight } from '../starlight';
import { disposeScene, sky, smooth, type Place } from './common';

const midnight = `
uniform float dusk;
vec3 paintSky(vec3 d,vec2 uv) {
  vec2 v=mat2(.918,-.396,.396,.918)*uv;
  v.x+=time*.00061;
  v.y+=.031*sin(v.x*7.3)+.092*dusk;
  float pool=evFbm2(3.46*v+vec2(2.01,.53));
  vec2 p=v*vec2(4.,9.);
  float thread=evFbm2(p+.88*evFbm2(p+.53*pool));
  float fold=evFbm2(p*3.81-.319*thread+pool);
  float veil=bell((v.y-.071+.141*(thread-.5))*6.1);
  float silk=pow(.54*thread+.71*fold,3.);
  float dark=smoothstep(.18,.595,evFbm2(v*vec2(9.,37.)+.61*fold));
  vec3 blue=mix(vec3(.005,.013,.036),vec3(.021,.076,.151),pool);
  vec3 purple=mix(vec3(.416,.188,.242),vec3(.139,.32,.633),smoothstep(-.69,.71,v.x+pool*.51));
  float duskLight=bell((v.x+.12)*1.7)*bell(v.y*2.14);
  vec3 color=blue*.51+veil*(.41*silk+.075*pool)*purple*dark;
  color+=vec3(.014,.029,.051)*duskLight+.013*silk;
  float points=stars(v,64.,.54)+stars(v+2.,174.,.381)+stars(v,331.,.16);
  color+=points*mix(vec3(.576,.812,1.),vec3(1.,.764,.514),pool);
  color+=vec3(.043,.021,.054)*bell(length(uv-vec2(.294,-.174))*3.)*pool;
  return color;
}`;

function current(scene: T.Scene, time: T.IUniform<number>) {
  const stream = starCloud(
    21300,
    87213,
    time,
    (i, r, p, c) => {
      const x = (r() - 0.5) * 39;
      const fleck = Math.pow(r(), 1.86);
      const z = (r() - 0.5) * 17 - 6;
      const haze = (r() - 0.5) * (0.791 + 10.31 * fleck);
      const y = 0.341 * x + 0.35 * Math.sin(x * 0.42 + z * 0.117) + haze + (i % 5 === 0 ? 1.8 : 0);
      p.set(x, y, z);
      if (r() < 0.17) c.set(1, 0.768, 0.539);
      else c.set(0.439 + r() * 0.26, 0.718, 0.997);
      c.multiplyScalar((0.21 + 0.548 * r()) * (0.824 + 0.248 * Math.cos(x * 0.692 + z * 0.667)));
    },
    `
     p.z+=drift*(7.+b*5.);
     p.y+=.18*sin(time*.063+position.x*.24)+.92*drift;
     p.x-=.547*drift;
  `,
    18,
  );
  const field = starCloud(
    6300,
    57281,
    time,
    (_, r, p, c) => {
      p.set((r() - 0.5) * 36, (r() - 0.5) * 21, (r() - 0.5) * 22);
      c.set(0.523, 0.741, 1);
      if (r() < 0.22) c.set(1, 0.747, 0.433);
    },
    `p.z+=drift*5.8;energy=.796;`,
    11,
  );
  scene.add(stream.cloud, field.cloud);
  return (travel: number, exposure: number) => {
    stream.drift.value = field.drift.value = travel;
    stream.strength.value =
      exposure * (0.783 + 0.537 * smooth(0, 0.47, travel)) * (1 - 0.86 * smooth(0.42, 0.76, travel));
    field.strength.value = exposure * (1 - 0.817 * smooth(0.42, 0.79, travel));
    stream.spread.value = 1.52;
    field.spread.value = 1.14;
  };
}

function pair(scene: T.Scene, time: T.IUniform<number>) {
  const tilt = new T.Group();
  const axis = new T.Group();
  tilt.add(axis);
  scene.add(tilt);
  const orbit = starCloud(
    24920,
    15744,
    time,
    (i, r, p, c) => {
      const side = i % 2 === 0;
      const t = r();
      const v = Math.pow(r(), 2.28);
      const spread = (0.054 + v * 1.963) * (0.47 + 0.83 * t);
      const angle = t * 3.84;
      const stream = i % 4 < 2;
      const slip = (r() - 0.5) * spread + Math.sin(4 * angle + v * 3) * 0.201 * t;
      p.set(angle, slip + (stream ? 1 : -1) * 0.48 * Math.sin(t * 2.94), (r() - 0.5) * spread);
      if (side) p.x += 6.283185;
      if (side) c.set(1, 0.609 + 0.256 * r(), 0.363 + 0.27 * r());
      else c.set(0.326 + 0.31 * r(), 0.69 + 0.139 * r(), 1.03);
      c.multiplyScalar((1 - Math.pow(t, 0.74)) * (0.59 + r() * 0.73));
    },
    `
   float side=step(6.,p.x);
   float u=mod(p.x,6.283185);
   float phase=u*4.66+time*.446+b*2.;
   float r=3.81+p.y+.043*sin(phase);
   float theta=side*3.14159265-u;
   p=vec3(r*cos(theta),r*sin(theta),p.z+.104*u*cos(phase*.542));
   p.xy*=1.+.016*sin(phase*1.56);
   energy=.63+.44*pow(.5+.5*cos(u*18.+time*.987),2.);
 `,
    16,
  );
  axis.add(orbit.cloud);
  const warm = new T.Vector3(1.32, 0.649, 0.285);
  const cold = new T.Vector3(0.297, 0.659, 1.384);
  const optics = { u_time: time, u_pixelRatio: { value: 1 }, u_opacity: { value: 1 } };
  const stars = [cold, warm].map((tint, i) => {
    const star = starLight(optics, tint, 0.184 + 0.537 * i);
    const track = new T.Object3D();
    track.position.x = (i ? -1 : 1) * 3.81;
    axis.add(track);
    scene.add(star.lamp);
    return { ...star, track };
  });
  const target = new T.Vector3(),
    root = new T.Vector3(),
    edge = new T.Vector3(-3.49, 2.831, 0.931);
  let impulse = 0;
  return {
    anchor: stars[1].lamp,
    nudge() {
      impulse = 1;
    },
    update(t: number, f: Parameters<Place['update']>[0], aspect: number, center: T.Vector3, home: T.Vector3) {
      const pull = smooth(0.057, 0.665, t);
      const narrow = 1 - smooth(0.49, 1.27, aspect);
      impulse = f.reduced ? 0 : Math.max(0, impulse - f.dt * 0.42);
      const echo = Math.sin(impulse * Math.PI);
      const flight = 1 - smooth(0.569, 0.807, t);
      tilt.rotation.set(
        1.096 - 0.682 * pull - 0.118 * echo + 0.16 * f.tilt,
        0.075 * f.pan,
        0.287 + 0.481 * narrow + 0.162 * t,
        'ZXY',
      );
      const span = T.MathUtils.lerp(Math.min(0.997, aspect * 1.024), Math.min(1.333, aspect * 1.386), pull);
      tilt.scale.setScalar(span * (1 - 0.061 * echo));
      tilt.position.set(0, 0.721 - 0.976 * pull, 0);
      axis.rotation.z = 0.184 + f.time * 0.076 + 3.23 * pull + 0.417 * echo;
      tilt.updateMatrixWorld(true);
      orbit.spread.value = 1.32 + 0.31 * echo + 0.2 * pull;
      orbit.strength.value = (1.24 + 0.54 * echo) * flight;
      orbit.cloud.visible = flight > 0.002;
      for (let i = 0; i < 2; i++) {
        const { lamp, uniforms, track } = stars[i];
        track.getWorldPosition(root);
        const arrive = smooth(0.573, 0.874, t);
        if (i === 1) target.copy(home);
        else target.copy(center).add(edge);
        const curve = Math.sin(arrive * Math.PI);
        lamp.position.lerpVectors(root, target, arrive);
        lamp.position.y += curve * (i ? 0.531 : -0.823);
        lamp.position.z += curve * 3.86;
        const strength = i === 1 ? 1 : 1 - smooth(0.63, 0.981, t);
        uniforms.power.value = (1.17 + 0.49 * echo + 0.26 * curve) * strength;
        lamp.scale.setScalar(
          T.MathUtils.lerp((i === 1 ? 4.38 : 5.19) * (0.99 - 0.35 * narrow), i === 1 ? 0.49 : 3.07, arrive),
        );
        lamp.visible = strength > 0.003;
      }
    },
  };
}

/** Stars, Earth and the light on its surface occupy the same perspective,
 * from the first glint to the last few metres above the coast. */
export function overture(): Place {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(43, 1, 0.019, 520);
  const time = { value: 0 },
    journey = { value: 0 };
  sky(scene, time, midnight, journey);
  const flow = current(scene, time);
  const binary = pair(scene, time);
  const earth = createObsidianEarth(Math.min(devicePixelRatio, 1.5), currentTheme(), getEarthHomeCoords());
  const off = onTheme((value) => earth.setTheme(value));
  const planet = earth.group,
    home = new T.Vector3();
  scene.add(planet);
  const orbitPose = new T.Matrix4(),
    local = new T.Matrix4();
  const center = new T.Vector3(),
    orientation = new T.Quaternion(),
    size = new T.Vector3();
  let projecting = false;
  let lastHome = getEarthHomeCoords();
  let yaw = 0,
    swipe = 0;
  return {
    scene,
    camera,
    anchor: binary.anchor,
    alignOrbit(target, lens, progress) {
      // Put the orbit's camera-space surface into the opening sky. Undo
      // the local spin first so matching coasts stay together after a drag.
      target.updateWorldMatrix(true, false);
      const k = T.MathUtils.smootherstep(progress, 0.094, 0.741);
      orbitPose
        .copy(camera.matrixWorld)
        .multiply(lens.matrixWorldInverse)
        .multiply(target.matrixWorld)
        .multiply(local.copy(earth.surface.matrix).invert());
      orbitPose.decompose(center, orientation, size);
      planet.position.lerp(center, k);
      planet.quaternion.slerp(orientation, k);
      planet.scale.lerp(size, k);
      // Include the off-axis projection used by the tablet's orbit panel.
      const projection = camera.projectionMatrix.elements;
      for (let i = 0; i < 16; i++)
        projection[i] = T.MathUtils.lerp(projection[i], lens.projectionMatrix.elements[i], k);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      projecting = true;
    },
    press() {
      binary.nudge();
    },
    update(f) {
      if (projecting) {
        camera.updateProjectionMatrix();
        planet.scale.setScalar(1);
        projecting = false;
      }
      const aspect = camera.aspect;
      // The middle part of the gesture is a real orbit. It has a little more
      // travel so that the reader can turn the globe or pick a shore.
      const t =
        f.walk < 0.48
          ? f.walk * 1.31
          : f.walk < 0.769
            ? 0.6288 + (f.walk - 0.48) * 0.413
            : 0.748161 + (f.walk - 0.769) * 1.090212;
      const hand = takeTurn();
      swipe += hand;
      if (f.walk < 0.25 || f.walk > 0.91) swipe = 0;
      yaw = f.reduced ? swipe : T.MathUtils.damp(yaw, swipe, 14, f.dt);
      const narrow = 1 - smooth(0.45, 1.17, aspect);
      const approach = smooth(0.137, 0.703, t),
        land = smooth(0.659, 1, t);
      const through = f.crossing === 'window' ? smooth(0.004, 0.305, f.enter) : 0;
      const zoom = smooth(0.07, 0.978, t);
      time.value = f.time;
      journey.value = t;
      const coords = getEarthHomeCoords();
      if (coords !== lastHome) {
        earth.setHomeCoords(coords);
        earth.resetView();
        lastHome = coords;
      }
      const z = 16.52 - 3.63 * zoom - 1.96 * land;
      const drift = 1 - 0.83 * land;
      camera.position.set(0.68 * f.pan * drift, 0.419 * f.tilt * drift, z);
      camera.lookAt(0.144 * f.pan * drift, 0.116 * f.tilt * drift, 0);
      const radius =
        0.007 + Math.min(0.324, 0.357 * aspect) * approach + (0.302 + 0.137 * narrow) * land + 3.774 * through ** 1.512;
      const tangent = Math.tan((camera.fov * Math.PI) / 360);
      const range = OBSIDIAN_EARTH_RADIUS * Math.hypot(1, 1 / (2 * radius * tangent));
      const u = 0.092 * land * (1 - 0.99 * narrow);
      planet.position.set(
        u * 2 * (range - OBSIDIAN_EARTH_RADIUS) * tangent * aspect,
        0.268 * approach - 0.282 * land,
        z - range,
      );
      planet.rotation.y =
        -1.52 * (1 - zoom) +
        0.065 * Math.sin(0.164 * f.time) * (1 - land) +
        yaw * smooth(0.23, 0.48, f.walk) * (1 - smooth(0.773, 0.976, f.walk));
      planet.rotation.z = -0.241 * (1 - land);
      const lat = ((coords?.lat ?? 23.7) * Math.PI) / 180;
      planet.rotation.x = land * (lat - T.MathUtils.clamp(lat * 0.72, -0.92, 0.92));
      planet.visible = t > 0.118;
      const opacity = smooth(0.118, 0.272, t);
      planet.updateMatrixWorld(true);
      if (planet.visible) earth.update(f.dt, f.time, 'earth-orbit', camera, null, 'home', opacity, !!f.reduced);
      earth.homePoint(home);
      const orbit = f.walk > 0.453 && f.walk < 0.786;
      camera.updateMatrixWorld();
      projectArrival({
        walk: f.walk,
        stage: f.enter > 0.063 ? 'descent' : f.walk > 0.45 ? 'earth' : 'sky',
        marks: orbit ? earth.projectPlaces(camera, 1, 1) : [],
      });
      flow(zoom, 1);
      binary.update(t, f, aspect, planet.position, home);
    },
    dispose() {
      off();
      scene.remove(planet);
      earth.dispose();
      disposeScene(scene);
    },
  };
}
