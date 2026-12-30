// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

export type Vec = [number, number, number];
export const stable = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
export const paint = `
  float sq(float v){return v*v;}
  float bell(float t){return exp(-t*t);}
  float seed(vec2 p){
    vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
    q+=dot(q,q.yzx+21.36);
    return fract((q.x+q.y)*q.z);
  }
  float noiseP(vec2 p){
    vec2 c=floor(p),q=fract(p);
    q=q*q*(3.-2.*q);
    return mix(mix(seed(c),seed(c+vec2(1.,0.)),q.x),
               mix(seed(c+vec2(0.,1.)),seed(c+1.),q.x),q.y);
  }
  float soft(vec2 p){
    float result=.0,weight=.52;
    for(int i=0;i<5;i++){
      result+=noiseP(p)*weight;
      p=mat2(1.65,1.28,-1.28,1.65)*p+vec2(2.31,4.33);weight*=.493;
    }
    return result;
  }
  float grit(){return seed(gl_FragCoord.xy)-.5;}
  float fill(float d){
    float edge=max(.0001,fwidth(d)*.57);
    return 1.-smoothstep(-edge,edge,d);
  }
  float box(vec2 p,vec2 size,float r){
    vec2 w=abs(p)-size+r;
    return fill(length(max(w,vec2(.0)))+min(max(w.x,w.y),.0)-r);
  }
`;
interface Instance {
  color: number;
  matrix: T.Matrix4;
  light: number;
}
// Small groups of painted parts share a draw. A plain sRGB palette and a
// three-step lighting ramp give the sketchbook its own visual register.
export function kit(night = false) {
  const group = new T.Group();
  const pose = new T.Object3D();
  const batches = new Map<'box' | 'wheel' | 'rod', Instance[]>();
  const point = new T.Vector3(),
    side = new T.Vector3(),
    axis = new T.Vector3(0, 1, 0);
  const push = (kind: 'box' | 'wheel' | 'rod', color: number, light = 0) => {
    pose.updateMatrix();
    const rows = batches.get(kind) ?? [];
    rows.push({ color, matrix: pose.matrix.clone(), light });
    batches.set(kind, rows);
  };
  return {
    block(at: Vec, size: Vec, color: number, yaw = 0, roll = 0, tilt = 0) {
      pose.position.fromArray(at);
      pose.scale.fromArray(size);
      pose.rotation.set(tilt, yaw, roll, 'YXZ');
      push('box', color);
    },
    lamp(at: Vec, size: Vec, color: number, light: number) {
      pose.position.fromArray(at);
      pose.scale.fromArray(size);
      pose.rotation.set(0, 0, 0);
      push('box', color, light);
    },
    wheel(at: Vec, r: number, width: number, color: number) {
      pose.position.fromArray(at);
      pose.rotation.set(Math.PI / 2, 0, 0);
      pose.scale.set(r, width, r);
      push('wheel', color);
    },
    pipe(start: Vec, end: Vec, r: number, color: number) {
      point.fromArray(start);
      side.fromArray(end);
      pose.position.lerpVectors(point, side, 0.5);
      pose.scale.set(r, point.distanceTo(side), r);
      pose.quaternion.setFromUnitVectors(axis, side.sub(point).normalize());
      push('rod', color);
    },
    finish(twilight: T.IUniform<number> = { value: 0 }) {
      for (const [kind, items] of batches) {
        const geo = kind === 'box' ? new T.BoxGeometry() : new T.CylinderGeometry(1, 1, 1, kind === 'rod' ? 6 : 23);
        const material = new T.ShaderMaterial({
          uniforms: { twilight, night: { value: Number(night) } },
          vertexShader: `attribute vec4 hue;varying vec3 col,point,N;varying float lamp;
          void main(){
             vec4 p=modelMatrix*instanceMatrix*vec4(position,1.);
             point=p.xyz;N=normalize(mat3(modelMatrix*instanceMatrix)*normal);
             col=hue.rgb;lamp=hue.a;
             gl_Position=projectionMatrix*viewMatrix*p;
          }`,
          fragmentShader:
            paint +
            `
          uniform float night,twilight;varying vec3 col,point,N;varying float lamp;
          void main(){
            vec3 n=normalize(N);
            float key=dot(n,normalize(vec3(-.62,.76,.27)));
            vec3 light=mix(vec3(.48,.516,.677),vec3(.862,.871,.932),smoothstep(-.136,-.083,key));
            light=mix(light,vec3(1.069,1.02,.932),smoothstep(.37,.416,key));
            vec3 ink=col*light+(key>.4?.047:.013);
            float farAway=smoothstep(31.,116.,length(cameraPosition-point));
            ink=mix(ink,vec3(.434,.722,.819),farAway*.873);
            if(twilight>0.){
              vec3 violet=col*light*vec3(.497,.372,.536)+vec3(.028,.036,.074);
              violet+=vec3(.241,.083,.031)*max(.0,n.y);
              violet=mix(violet,vec3(.131,.123,.24),farAway*.494);
              violet=mix(violet,vec3(1.22,.798,.396),clamp(lamp,0.,1.));
              ink=mix(ink,violet,twilight);
            }
            if(night>.5)ink=ink*ink*vec3(.241,.338,.451);
            gl_FragColor=vec4(ink+grit()*.016*(1.-night),1.);
          }`,
        });
        const hue = new Float32Array(items.length * 4);
        const mesh = new T.InstancedMesh(geo, material, items.length);
        items.forEach(({ matrix, color, light }, i) => {
          hue.set([(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, light], 4 * i);
          mesh.setMatrixAt(i, matrix);
        });
        geo.setAttribute('hue', new T.InstancedBufferAttribute(hue, 4));
        group.add(mesh);
      }
      return group;
    },
  };
}
