// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { distantLayer } from '../distance';
import { seededRandom, type InkUniforms } from './paper';

// Small strokes of the same wash linger in the open water. One distant
// petal per entry beyond the boats in this reach of the river.
export function fallenPlum(scene: T.Scene) {
  return distantLayer(
    scene,
    `
   float aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
   float distance=5.9+7.32*s.x;
   float width=min(aspect,1.9);
   point=vec3((s.z-.5)*width*distance*.457+.173*sin(phase+time*.229),.023,11.8-5.66*walk-distance);
   size=(.091+.063*s.y)*(1.-.38*crowd);
   light=.426+.134*sin(time*.48+phase);
   tone=mix(vec3(.61,.094,.064),vec3(.989,.473,.256),s.y);
  `,
    `
   float streak=length(q*vec2(.91,2.46));
   alpha=1.-smoothstep(.47,.83,streak);
  `,
  );
}

export function flurry(scene: T.Scene, uniforms: InkUniforms) {
  const positions = new Float32Array(428 * 3);
  const rnd = seededRandom(1608);
  for (let i = 0; i < positions.length; i++) positions[i] = rnd();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  const height = { value: 1 };
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...uniforms, pixels: height },
    vertexShader: `
      uniform float time,width,pixels;
      varying float ink,light,turn;
      void main(){
        vec3 s=position;
        float wind=sin(time*.47+s.z*11.);
        float u=fract(s.x-time*(.039+s.y*.023));
        float flake=step(.079,s.z);
        float z=-11.+s.y*22.4;
        float x=(s.z-.54)*21.8*width+1.24*sin(.41*time+6.28*s.y)+.57*cos(21.*s.z+.73*time);
        if(flake<.5)x=-2.12*width+sin(time*.39+26.*s.y)*2.82*width;
        vec4 v=modelViewMatrix*vec4(x+wind*.136,7.*u+.03,z,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((.031+.02*s.z+.067*(1.-flake))*pixels/max(1.,-v.z),1.,14.);
        light=smoothstep(1.6,3.46,-v.z)*smoothstep(0.,.13,u)*(1.-smoothstep(.83,.999,u));
        turn=2.2*time+12.*s.z+8.*s.y;
        ink=flake;
      }
    `,
    fragmentShader: `varying float ink,light,turn;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float angle=sin(turn),c=cos(turn);
        vec2 q=mat2(c,angle,-angle,c)*p;
        q.y*=mix(1.82+.36*c,1.,ink);
        float alpha=1.-smoothstep(.24,.89,length(q));
        vec3 pigment=mix(vec3(.82,.176,.08),vec3(1.,.996,.932),ink);
        gl_FragColor=vec4(pigment,light*alpha*(.86-.28*ink));
      }`,
  });
  const snow = new T.Points(geometry, material);
  snow.onBeforeRender = (renderer) => {
    height.value = renderer.domElement.height;
  };
  snow.frustumCulled = false;
  snow.renderOrder = 2;
  scene.add(snow);
}
