// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { starCloud } from '../starlight';
import { gl, smooth } from './common';

// The far side of the disc is a series of long, folded sheets. The dust
// and the illuminated gas use the very same coordinates in world space.
// Distance along the folds never advances on a timer. Only eddies drift.
const flow = `
  float lane=p.z;
  float d=p.x;
  float side=p.y;
  float wave=.51*sin(d*.468+lane*1.42+time*.093)+.31*cos(d*.281-lane*2.47);
  float twist=.366*d/(1.+.0046*d)+.432*sin(.178*d+.371)+.319*wave;
  float width=.871+.326*sin(d*.297+lane*3.1)+.16*cos(d*.612+lane);
  float radius=2.917+.524*cos(d*.321+lane*2.27)+.241*sin(.692*d-.73*lane+time*.173);
  float theta=twist+2.718*lane+(.493+1.04*width)*side-1.176;
  radius+=side*(.932*wave+.578*sin(.33*d+lane-.31))+side*side*.415;
  if(lane>1.5){
    radius*=1.472;
    theta-=.121*d+.326;
  }
  radius*=1.+.063*max(0.,d-57.);
  vec2 off=vec2(.376*sin(d*.283)+.117*cos(.497*d),.363*cos(d*.324-.16));
  off*=smoothstep(1.,6.,d);
  vec2 dir=vec2(cos(theta),sin(theta));
  p=vec3(off+dir*radius,-d);
`;

const gas = `
  varying vec3 fold;
  varying float eye;
  uniform float power;
  uniform vec2 reading;
  void main(){
    float d=fold.x;
    float v=fold.y;
    float lane=fold.z;
    float seed=lane*31.7;
    float i=seed+.436*d+time*.045;
    float dust=evNoise2(vec2(i,v*4.09));
    float stream=v+.21*(dust-.5)+.05*sin(d*1.56+seed+time*.23);
    float broad=evNoise2(vec2(i*.68,stream*9.-seed));
    float eddy=evNoise2(vec2(1.37*i,stream*38.+.78*broad));
    float silk=evNoise2(vec2(2.1*i,stream*136.+1.74*eddy));
    float flecks=evNoise2(vec2(d*49.,v*281.+seed));
    float low=bell(stream*2.47);
    float veins=bell((stream+.16+.123*broad)*14.)+.686*bell((stream-.02-.171*broad)*22.);
    float froth=smoothstep(.2,.9,eddy*.71+silk*.394);
    float shape=.547*low*(.53+2.77*broad*broad)+veins*(.412+.573*broad);
    float light=shape*(.15+1.29*froth*froth+.28*silk*silk+.29*flecks*flecks);
    light+=.241*low*(.17+dust)+.29*bell(stream*5.29)*dust;
    float curtain=.48+.31*cos(d*.506+lane*1.513)+.21*sin(d*.77-.43*lane);
    float ice=smoothstep(.01,.91,broad+.14*sin(.49*d));
    vec3 hue=mix(vec3(.241,.165,.546),vec3(.232,.628,1.),ice);
    if(lane>.5) hue=mix(vec3(.368,.161,.743),vec3(.675,.643,1.),ice);
    if(lane>1.5) hue=mix(vec3(.169,.296,.686),vec3(.996,.553,.613),ice);
    hue=mix(hue,vec3(.811,.914,1.),min(.88,.46*light*light));
    float depth=smoothstep(.84,2.29,eye)*(1.-smoothstep(13.,29.,eye));
    float gate=smoothstep(.0,5.,d)*(1.-smoothstep(64.,87.,d));
    float flux=(.227+.483*curtain)*light*(1.-smoothstep(.59,.99,abs(v)));
    // One amber seam keeps the reader's place on a real folded sheet.
    if(reading.x>.001&&lane<.5){
      float page=stream-.439*(reading.y-.5)+.014*(broad-.5);
      float glint=(bell(page*71.)+.441*bell(page*14.))*(.43+1.22*silk);
      float warm=glint*reading.x;
      hue=mix(hue,vec3(1.,.652,.272),min(1.,warm*1.48));
      flux+=warm*.672;
    }
    gl_FragColor=vec4(hue,power*flux*depth*gate*(lane>1.5?.527:1.));
  }
`;

function silk(scene: T.Scene, time: T.IUniform<number>, power: T.IUniform<number>, reading: T.IUniform<T.Vector2>) {
  const mesh = new T.PlaneGeometry(1, 1, 384, 38);
  const geometry = new T.InstancedBufferGeometry();
  geometry.index = mesh.index;
  geometry.setAttribute('position', mesh.attributes.position);
  geometry.setAttribute('channel', new T.InstancedBufferAttribute(new Float32Array([0, 1, 2]), 1));
  geometry.instanceCount = 3;
  const curtain = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: { time, power, reading },
      vertexShader: `
      attribute float channel;
      uniform float time;
      varying vec3 fold;
      varying float eye;
      void main(){
        vec3 p=vec3((position.x+.5)*87.,position.y*2.,channel);
        fold=p;
        ${flow}
        vec4 pos=modelViewMatrix*vec4(p,1.);
        eye=-pos.z;
        gl_Position=projectionMatrix*pos;
      }`,
      fragmentShader: gl + gas,
    }),
  );
  curtain.material.forceSinglePass = true;
  curtain.frustumCulled = false;
  scene.add(curtain);
  return curtain;
}

const whorl = `
   float a0=.728*sin(.23*p.z)+time*.036;
   p.xy=mat2(cos(a0),sin(a0),-sin(a0),cos(a0))*p.xy;
`;

// Exposure follows the actual camera, including a reversal. Both ends
// of a trail project the same speck, so it closes up exactly at rest.
function exposure(scene: T.Scene, dust: ReturnType<typeof starCloud>, time: T.IUniform<number>) {
  const geo = new T.InstancedBufferGeometry();
  const strip = new T.PlaneGeometry(1, 1);
  geo.index = strip.index;
  geo.setAttribute('position', strip.attributes.position);
  for (const name of ['position', 'tint', 'magnitude']) {
    const seed = dust.cloud.geometry.getAttribute(name);
    geo.setAttribute(name === 'position' ? 'speck' : name, new T.InstancedBufferAttribute(seed.array, seed.itemSize));
  }
  geo.instanceCount = dust.cloud.geometry.attributes.position.count;
  const last = new T.Matrix4(),
    now = new T.Matrix4();
  const trail = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: { time, earlier: { value: last }, energy: dust.strength },
      depthWrite: false,
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      vertexShader: `
   uniform float time,energy;
   uniform mat4 earlier;
   attribute vec3 speck,tint;
   attribute vec2 magnitude;
   varying vec3 radiance;
   varying vec2 st;
   void main(){
     vec3 p=speck;
     ${whorl}
     vec4 head=projectionMatrix*modelViewMatrix*vec4(p,1.);
     vec4 tail=earlier*vec4(p,1.);
     vec2 ratio=vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.);
     vec2 speed=(head.xy/max(.6,head.w)-tail.xy/max(.6,tail.w))*ratio;
     float reach=length(speed);
     vec2 dir=speed/max(.000001,reach);
     float spark=pow(magnitude.x,3.);
     st=vec2(position.x+.5,2.*position.y);
     vec2 width=vec2(dir.y,-dir.x)*(.0012+.0018*spark);
     vec2 trace=dir*min(.231,reach)*(.714+.61*magnitude.y);
     head.xy+=(st.y*width-st.x*trace)*head.w/ratio;
     float fade=smoothstep(.75,1.78,min(head.w,tail.w))*(1.-smoothstep(6.,15.,head.w));
     radiance=tint*energy*fade*smoothstep(.001,.024,reach)*(.064+.74*spark);
     gl_Position=head;
   }`,
      fragmentShader: `
    varying vec2 st;
    varying vec3 radiance;
    void main(){
      float a=(1.-st.x)*(1.-st.x)*exp(-st.y*st.y*4.3);
      gl_FragColor=vec4(radiance,a);
    }`,
    }),
  );
  trail.material.forceSinglePass = true;
  trail.frustumCulled = false;
  scene.add(trail);
  let ready = false;
  return (camera: T.PerspectiveCamera, dt: number) => {
    camera.updateMatrixWorld();
    now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    trail.visible = ready && dust.cloud.visible && dt > 0;
    if (trail.visible) {
      const weight = 1 - Math.exp(-dt * 11.31);
      for (let i = 0; i < 16; i++) last.elements[i] += weight * (now.elements[i] - last.elements[i]);
    } else last.copy(now);
    ready = dust.cloud.visible;
  };
}

export function tidalLight(scene: T.Scene, time: T.IUniform<number>, reading: T.IUniform<T.Vector2>) {
  const power = { value: 0 };
  const veil = silk(scene, time, power, reading);
  const lights = starCloud(
    47730,
    37235,
    time,
    (i, r, p, c) => {
      const lean = r() - 0.5;
      const fine = i % 5 < 2;
      const seed = r();
      const lane = i % 3;
      p.set(
        87 * r(),
        fine ? (r() - 0.5) * 0.034 + (i % 5 === 0 ? 0.132 : -0.194) : 0.117 * lean + lean * 1.94 * r() ** 1.39,
        lane,
      );
      if (seed < 0.113) c.set(0.998, 0.661, 0.541);
      else if (lane === 1) c.set(0.743, 0.634 + 0.254 * seed, 0.999);
      else c.set(0.366 + 0.441 * seed, 0.674 + 0.291 * r(), 1);
      c.multiplyScalar(0.362 + 0.547 * r());
    },
    `
    p.y+=.063*sin(p.x*.84+time*.219+13.*p.z)+.054*cos(.452*p.x);
    ${flow}
    p.xy+=dir*((b-.5)*(.124+.918*a*a))+.041*vec2(sin(d+time*.33),cos(d*.74+time*.116));
    float dist=cameraPosition.z-p.z;
    energy=smoothstep(.37,3.51,d)*(1.-smoothstep(67.,87.,d))*(1.-smoothstep(12.,25.,dist));
    energy*=.414+.461*b+.174*cos(d*1.143+lane);
 `,
    7.61,
  );
  const haze = starCloud(
    8341,
    8357,
    time,
    (_, r, p, c) => {
      const angle = 6.2831853 * r(),
        radius = 0.21 + 5.62 * r();
      p.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 1 - 85 * r());
      if (r() < 0.096) c.set(1, 0.634, 0.518);
      else c.set(0.68, 0.77, 1);
    },
    `
   float d=cameraPosition.z-p.z;
   ${whorl}
   energy=.684*(1.-smoothstep(14.,25.,d));
 `,
    5.63,
  );
  scene.add(lights.cloud, haze.cloud);
  const trace = exposure(scene, haze, time);
  return (walk: number, exit: number, camera: T.PerspectiveCamera, dt: number) => {
    const inside = smooth(0.335, 0.542, walk) * (1 - smooth(0.31, 0.924, exit));
    veil.visible = lights.cloud.visible = haze.cloud.visible = inside > 0.0001;
    power.value = inside;
    lights.strength.value = inside;
    lights.spread.value = 1.17;
    haze.strength.value = inside;
    haze.spread.value = 1.49;
    trace(camera, dt);
  };
}
