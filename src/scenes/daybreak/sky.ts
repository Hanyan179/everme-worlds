// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { MotionFrame } from '../scene';

// The same continuous wind field shapes the high cirrus, cloud rims, water and fields.
export function daylight() {
  const pixels = new Uint8Array(256 * 256 * 4);
  let seed = 50739;
  for (let i = 0; i < pixels.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    pixels[i] = seed >>> 24;
  }
  const noise = new T.DataTexture(pixels, 256, 256);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.magFilter = T.LinearFilter;
  noise.minFilter = T.LinearMipMapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  const sun = { value: new T.Vector3() };
  const wind = { value: 0 };
  const climb = { value: 0 };
  const noon = { value: 1 };
  return {
    uniforms: { sun, wind, climb, noon, field: { value: noise } },
    update(f: MotionFrame, aspect: number) {
      // The cloud tops start in the same afternoon light as the hill.
      // The sun travels only as the visitor crosses the valley.
      const entering = f.crossing === 'rise' ? f.enter : 0;
      noon.value = 1 - T.MathUtils.smootherstep(f.walk, 0.071, 0.824);
      const sunward = T.MathUtils.smootherstep(f.walk, 0.034, 0.83);
      const edge = Math.min(1.29, aspect * 0.703);
      sun.value.set((0.242 - 0.491 * sunward) * edge, 0.057 + 0.308 * noon.value + 0.173 * entering, -1).normalize();
      wind.value = f.reduced ? 0 : f.time;
      climb.value = f.walk;
    },
    dispose: () => noise.dispose(),
  };
}
export type Light = ReturnType<typeof daylight>['uniforms'];

export const air = `
  uniform sampler2D field;
  uniform vec3 sun;
  uniform float wind,climb,noon;
  float n(vec2 p){return texture2D(field,(p+.5)/256.).r;}
  vec2 polar(vec2 p){return texture2D(field,(p+.5)/256.).gb-.5;}
  float brush(vec2 p){
    mat2 r=mat2(1.64,1.274,-1.274,1.64);
    float a=.52*n(p); p=r*p;
    a+=.267*n(p); p=r*p;
    a+=.141*n(p); p=r*p;
    return a+.072*n(p);
  }
  float powder(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))))-.5;}
  vec3 horizon(vec3 d){
    float west=pow(max(0.,dot(sun,d)),6.);
    return mix(mix(vec3(.968,.698,.685),vec3(1.,.878,.615),west),vec3(.733,.893,.996),noon);
  }
  float dawn(vec3 d,float k){return exp(-k*length(d-sun));}
`;

export function sky(scene: T.Scene, uniforms: Light) {
  const dome = new T.Mesh(
    new T.SphereGeometry(424, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `
        varying vec3 v;
        void main(){
          v=position;
          gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
        }`,
      fragmentShader:
        air +
        `
        varying vec3 v;
        void main(){
          vec3 d=normalize(v);
          float h=max(.0,d.y);
          float e=length(d-sun);
          vec3 col=mix(horizon(d),vec3(.985,.604,.586),smoothstep(.02,.137,h));
          col=mix(col,vec3(.272,.526,.796),smoothstep(.05,.3,h));
          col=mix(col,vec3(.076,.283,.568),smoothstep(.231,.72,h));
          vec3 day=mix(vec3(.756,.899,.998),vec3(.083,.546,.898),smoothstep(.01,.527,h));
          day=mix(day,vec3(.032,.282,.655),smoothstep(.49,.946,h));
          col=mix(col,day,noon);
          vec2 p=d.xz/max(.042,h+.02);
          p.x-=wind*.026;
          vec2 c=p*vec2(.66,1.46);
          c.x+=.08*c.y;
          float dust=brush(c+vec2(.0,1.82*brush(c*1.18)));
          float white=smoothstep(.485,.714,dust+.285*(n(c*vec2(.9,10.))-.5));
          float edge=smoothstep(.472,.545,dust);
          vec3 rose=mix(vec3(1.,.681,.579),vec3(1.,.937,.791),white);
          rose=mix(rose,vec3(.926,.964,.996),noon);
          col=mix(col,rose,(.117*edge+.259*white)*smoothstep(.017,.176,h));
          col+=mix(vec3(.283,.118,.024),vec3(.063,.099,.164),noon)*exp(-3.12*e);
          col=mix(col,mix(vec3(1.,.941,.691),vec3(.868,.961,1.),noon),.704*exp(-9.2*e));
          col+=vec3(1.,.883,.491)*(.28*exp(-44.*e)+.096*exp(-156.*abs(e-.026)));
          col=mix(col,vec3(1.,1.,.934),1.-smoothstep(.0258,.0272,e));
          col+=powder(gl_FragCoord.xy)/240.;
          gl_FragColor=vec4(col,1.);
        }`,
    }),
  );
  dome.name = 'morning-sky';
  dome.frustumCulled = false;
  dome.renderOrder = -100;
  scene.add(dome);
}
