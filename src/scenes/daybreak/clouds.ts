// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { air, type Light } from './sky';

// Back to front. Each row describes a bank in world space, including the clear paths
// between the ridges. The last two banks pass below the viewer during the ascent.
const banks = [
  // x, y, range, horizontal radius, height, density, turbulence seed
  [-34, 1, 159, 42, 6, 0.72, 1.34],
  [45, -1, 137, 41, 9, 0.56, 9.53],
  [16, -1.5, 116, 19, 4.2, 0.81, 17.72],
  [-30, -3, 103, 22, 4.6, 0.84, 25.91],
  [44, 4.7, 88, 27, 13, 0.94, 34.1],
  [-6, -8.4, 86, 37, 4.9, 0.87, 50.48],
  [8, -8.48, 82, 27, 3.8, 0.912, 58.67],
  [-50, 12.5, 81, 29, 17, 0.96, 42.29],
  [-14, -1.8, 78, 10, 3.1, 0.75, 50.48],
  [-37, -4.2, 69, 18, 8.8, 0.96, 58.67],
  [31, -5.6, 58, 24, 7.3, 0.91, 66.86],
  [11, -3.3, 51, 9, 3.3, 0.94, 75.05],
  [-18, -3, 46, 16, 8.3, 0.993, 83.24],
  [22, 1, 41, 13, 8.9, 1, 91.43],
  [-17.4, 5, 32, 11, 6.4, 1, 99.62],
  [14.2, 2, 28, 10, 6, 1, 107.81],
  [-9.7, 0.9, 21, 9.34, 4.36, 1, 116],
  [7.2, 2.84, 16.8, 6.9, 4.68, 1, 124.19],
  // Lower streamers pass under the flight path at staggered distances.
  [-1, -4.16, 11, 5.56, 2.17, 0.67, 158.11],
  [1, -3.73, 10, 4.36, 1.94, 0.61, 161.46],
  [-1, -3.69, 9, 3.31, 1.34, 0.46, 167.81],
];

export function cloudSea(scene: T.Scene, uniforms: Light) {
  const geo = new T.InstancedBufferGeometry();
  const grid = new T.PlaneGeometry(1, 1, 16, 7);
  geo.setIndex(grid.index);
  geo.setAttribute('position', grid.attributes.position);
  geo.setAttribute(
    'bank',
    new T.InstancedBufferAttribute(new Float32Array(banks.flatMap(([x, y, z, r]) => [x, y, z, r])), 4),
  );
  geo.setAttribute('crest', new T.InstancedBufferAttribute(new Float32Array(banks.flatMap((b) => b.slice(4))), 3));
  geo.instanceCount = banks.length;
  const vary = `
    varying vec2 q;
    varying vec3 world;
    varying float seed,depth,opacity;
  `;
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader:
      air +
      vary +
      `
      attribute vec4 bank;
      attribute vec3 crest;
      void main(){
        seed=crest.z;
        depth=bank.z;
        opacity=crest.y;
        q=position.xy*vec2(2.51,2.17)+vec2(0.,.21);
        q.x*=sign(sin(seed));
        float bend=1.-smoothstep(0.,1.2,length(q*.92));
        float sway=.076*sin(wind*.044+seed)+.031*sin(wind*.115-seed);
        world=vec3(
          bank.x+(position.x*2.51+sway)*bank.w,
          bank.y+crest.x*(q.y+.053*sin(seed*8.+wind*.051)),
          18.-bank.z+(bend*.27-q.y*.31)*crest.x
        );
        if(bank.z<12.){
          float u=fract(.167*wind+climb*.65+.361*(bank.z-9.));
          float run=14.51-12.26*u;
          float wide=min(1.57,projectionMatrix[1][1]/projectionMatrix[0][0]);
          float across=bank.x*(wide*3.05+bank.w*.304);
          world=cameraPosition+vec3(across+(position.x*2.51+sway)*bank.w,
            bank.y+crest.x*q.y-.068*run,-run+(bend*.27-q.y*.31)*crest.x);
          opacity*=smoothstep(.0,.32,u)*(1.-smoothstep(.64,.94,u));
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:
      air +
      vary +
      `
      float mound(vec2 p,float x,float y,float a,float b){
        return (length((p-vec2(x,y))/vec2(a,b))-1.)*min(a,b);
      }
      float puffs(vec2 p){
        float k=.176*sin(seed*.94);
        float t=mound(p,-.08,.023,.886,.311);
        t=min(t,mound(p,-.739,-.011,.287,.178));
        t=min(t,mound(p,-.47,.16,.347,.292+k*.54));
        t=min(t,mound(p,-.218,.369+k,.325,.431));
        t=min(t,mound(p,.106,.27-k*.35,.306,.326));
        t=min(t,mound(p,.45,.134-k*.62,.294,.264));
        t=min(t,mound(p,.714,.02,.279,.141));
        return t;
      }
      void main(){
        if(abs(q.x) > 1.151 || q.y<-.55)discard;
        vec3 dir=normalize(world-cameraPosition);
        float warmth=dawn(dir,4.1);
        float faraway=smoothstep(19.,141.,depth);
        vec2 st=q*vec2(1.63,1.);
        vec2 a=st*4.73+seed+vec2(-.031*wind,.018*wind);
        float b=brush(a)-.5;
        vec2 c=st*13.65+seed+vec2(-.023*wind,-.029*wind)+b;
        float billow=brush(c)-.5;
        vec2 drift=polar(c*3.2+1.26*billow);
        float grain=n(st*154.+seed)-.5;
        vec2 p=q+vec2(.219*b+.082*billow,.277*b+.153*billow)+.029*drift;
        float curve=puffs(p)+grain*.009;
        if(curve>.09)discard;
        float signX=sign(sin(seed))*(2.*smoothstep(-.18,.18,sun.x-dir.x)-1.);
        float edge=1.-smoothstep(-.023,.024,curve);
        float towards=puffs(p+vec2(.089*signX,.127));
        float glow=smoothstep(-.166,.096,towards);
        float top=smoothstep(-.114,.571,q.y+.146*b-.195*billow);
        float middle=smoothstep(-.39,.073,curve);
        float scatter=.035*grain-.139*billow+.044*drift.y;
        float light=.297*top+.455*glow+.117*middle+.113*warmth+scatter;
        float lit=smoothstep(.496,.676,light);
        vec3 shade=mix(vec3(.232,.363,.563),vec3(.787,.72,.85),clamp(light*1.79+.08,0.,1.));
        vec3 pink=mix(vec3(.952,.677,.654),vec3(1.,.914,.749),clamp(light*2.-.608,0.,1.));
        vec3 col=mix(shade,pink,smoothstep(.369,.512,light));
        col=mix(col,vec3(1.,.961,.843),.471*lit);
        float flash=exp(-29.*abs(curve))*smoothstep(-.127,.058,towards);
        col+=vec3(.421,.312,.196)*flash;
        col=mix(col,horizon(dir),.59*faraway+.346*(1.-smoothstep(-7.9,-3.9,world.y)));
        col+=vec3(.35,.186,.056)*warmth;
        vec3 blue=mix(vec3(.354,.568,.796),vec3(.998,.994,.953),smoothstep(.032,.582,light));
        blue+=vec3(.124,.146,.126)*flash+vec3(.087,.104,.153)*warmth;
        blue=mix(blue,horizon(dir),faraway*.43);
        col=mix(col,blue,noon*.966);
        float base=smoothstep(-.435,-.08,q.y+.16*b);
        float alpha=base*opacity*(edge+.307*(1.-edge)*(1.-smoothstep(-.03,.086,curve)));
        gl_FragColor=vec4(col+powder(gl_FragCoord.xy)/198.,alpha);
      }`,
  });
  const cloud = new T.Mesh(geo, mat);
  cloud.name = 'sunlit-clouds';
  cloud.renderOrder = 2;
  cloud.frustumCulled = false;
  scene.add(cloud);
}
