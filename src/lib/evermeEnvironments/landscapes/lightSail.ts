// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { orbitalSun } from './orbitalSun';

// The ribs, translucent panels and short keel share a single draw.
// Fold the panels about the keel, keeping the light in the exact pick position.
export function sailCloth() {
  const positions: number[] = [],
    pattern: number[] = [],
    cells: number[] = [];
  type Vertex = [number, number, number];
  function sheet(n: number, m: number, face: number, at: (u: number, v: number) => Vertex) {
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= m; j++) {
        const index = positions.length / 3;
        const u = i / n,
          v = j / m;
        positions.push(...at(u, v));
        pattern.push(u, v, face);
        if (i && j) {
          const a = index - m - 1;
          cells.push(a - 1, a, index, index, index - 1, a - 1);
        }
      }
  }
  for (const side of [-1, 1]) {
    // A longer leading yard and a smaller split panel aft of it.
    sheet(19, 12, 1, (u, v) => {
      const chord = 0.337 * (1 - 0.954 * u) + 0.017 * Math.sin(3.14159 * u);
      const x = -0.32 + 0.46 * u + 0.139 * u * u + v * chord;
      const y = side * (0.012 + 0.291 * u + 0.036 * Math.sin(3.14159 * u) - 0.046 * v * (1 - u));
      return [x, y, 0.026 + 0.044 * Math.sin(Math.PI * v) * (1 - u) + 0.048 * u - 0.069 * u * u];
    });
    sheet(13, 7, 2, (u, v) => [
      -0.031 + 0.318 * u + 0.117 * (1 - 0.95 * u) * v,
      side * (0.018 + 0.141 * u - 0.012 * v),
      -0.014 - 0.032 * Math.sin(3.142 * v) - 0.02 * u,
    ]);
  }
  sheet(24, 12, 3, (u, v) => {
    const r = 0.047 * Math.pow(Math.max(0, Math.sin(Math.PI * u)), 0.75);
    const theta = 2 * Math.PI * v;
    return [-0.416 + 0.595 * u, r * Math.cos(theta), 0.051 + 0.81 * r * Math.sin(theta)];
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('thread', new T.Float32BufferAttribute(pattern, 3));
  geo.setIndex(cells);
  return geo;
}

export function lightSail(
  geometry: T.BufferGeometry,
  clock: T.IUniform<number>,
  opacity: T.IUniform<number>,
  sun: ReturnType<typeof orbitalSun>['uniforms'],
) {
  const focus = { value: 0 },
    seed = { value: 0 };
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { clock, opacity, focus, seed, ...sun },
    vertexShader: `
      attribute vec3 thread;
      uniform float clock,focus,seed;
      varying vec3 stitching,world;
      void main(){
        vec3 p=position;
        stitching=thread;
        float fold=(.941+.11*seed)*(1.-.947*focus);
        if(thread.z<2.5){
          float wind=.117*sin(clock*1.62+3.4*thread.x+seed*9.74);
          float angle=sign(p.y)*(fold+wind)*(thread.z<1.5?1.:-.48);
          p.y*=.936+.192*seed;
          p.yz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.yz;
          p.z+=.036*thread.x*thread.x*sin(clock*.771+3.14*thread.y+seed*7.3);
        }
        vec4 q=modelMatrix*vec4(p,1.);
        world=q.xyz;
        gl_Position=projectionMatrix*viewMatrix*q;
      }`,
    fragmentShader: `
      uniform float clock,focus,seed,opacity;
      uniform vec3 direct;
      uniform vec4 disc;
      varying vec3 stitching,world;
      float line(float d){return 1.-smoothstep(.0,max(.001,fwidth(d)*1.05),abs(d));}
      void main(){
        float u=stitching.x,v=stitching.y,part=stitching.z;
        vec3 n=normalize(cross(dFdx(world),dFdy(world)));
        vec3 eye=normalize(cameraPosition-world);
        float sheen=pow(1.-abs(dot(n,eye)),2.);
        vec3 sun=normalize(vec3(disc.xy,-1.));
        float glint=pow(max(.0,dot(reflect(-sun,n),eye)),15.);
        float transmission=abs(dot(n,sun));
        vec3 blue=vec3(.139,.712,1.12);
        vec3 frost=vec3(.912,.978,1.11);
        vec3 copper=vec3(1.14,.671,.293);
        float wave=.5+.5*cos(u*8.61+v*2.83+clock*.626+seed*6.28);
        vec3 dye=mix(blue,vec3(.413,.332,.787),.39+.57*wave);
        float alpha=1.;
        if(part<2.5){
          float edge=line(min(min(u,1.-u),min(v,1.-v)));
          float beam=line(v-.073);
          float rib=line(fract(u*(part<1.5?8.:5.))-.5);
          float crossThread=line(fract(v*4.13)-.5);
          float cut=line(v-.581-.25*u);
          float fold=pow(.5+.5*cos(11.*u+2.*v+seed*7.-clock*.735),5.);
          dye=mix(dye,copper*direct,(.39+.42*seed)*fold*(.24+.67*focus)*direct.x);
          dye*=.438+.359*sheen+.426*(1.-v);
          dye+=frost*(.57*edge+.48*beam+.162*rib+.064*crossThread);
          dye+=copper*cut*(.16+.25*direct.x);
          // A moving hinge catches a much narrower highlight than the
          // translucent fabric. Both disappear on the night side.
          float facet=pow(max(.0,1.-abs(transmission-.56-.173*u)),14.);
          vec3 transmitted=direct*vec3(1.16,.699,.473)*(.12+.67*facet);
          dye+=transmitted*(.67*edge+.87*beam+.31*crossThread+.27*rib+.133+.37*focus);
          dye+=direct*(.64*glint+.27*sheen);
          alpha=.414+.29*focus+.486*edge+.262*beam+.174*rib;
        }else{
          if(!gl_FrontFacing)discard;
          float rail=abs(v-.25);
          float slit=line(rail-.082);
          float joint=line(fract(u*6.)-.5);
          dye=mix(vec3(.073,.104,.201),blue,.141+.824*sheen);
          dye+=frost*(.683*slit+.16*joint)+direct*.584*glint;
          dye=mix(dye,copper*(.916+.523*wave),1.-smoothstep(.0,.057,rail));
          dye+=frost*(1.-smoothstep(.0,.273,u));
        }
        gl_FragColor=vec4(dye,min(alpha,1.)*opacity);
      }`,
  });
  material.forceSinglePass = true;
  const fabric = new T.Mesh(geometry, material);
  fabric.renderOrder = 1;
  return { fabric, focus, seed };
}
