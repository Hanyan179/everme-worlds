// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, random } from './common';

// A pad is a split disk. Lift the two lips of its notch separately and
// let the edge ripple, so that even the reflection has a broken contour.
function padGeometry() {
  const shape = new T.PlaneGeometry(1, 1, 64, 8);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = uv.getX(i),
      r = uv.getY(i);
    const angle = 0.148 + 5.988 * t;
    const delta = Math.min(t, 1 - t);
    const lip = Math.exp(-delta * 44);
    const arc = Math.sin(angle * 7.3) + 0.38 * Math.sin(angle * 17);
    const radius = r * (0.923 + 0.047 * Math.cos(angle * 3) + 0.016 * arc - 0.169 * lip);
    position.setXYZ(
      i,
      Math.sin(angle) * radius,
      0.013 + 0.031 * r + (0.016 * arc + 0.074 * lip) * r ** 5,
      (Math.cos(angle) * 1.061 - 0.16) * radius,
    );
  }
  return shape;
}

// The leaf clusters occupy fixed pockets of the shallows. They stay in
// place when changing a collection, entering a chapter or reversing time.
export function lilyPads(scene: T.Scene, time: T.IUniform<number>, year: T.IUniform<number>) {
  const pads = [
    [2.158, 0.169, 0.253, 1.84],
    [2.486, -0.269, 0.219, 0.761],
    [2.789, -0.513, 0.143, -0.36],
    [2.951, 0.285, 0.147, -1.12],
    [3.246, 0.129, 0.242, 1.16],
    [2.998, 0.491, 0.111, -1.46],
    [2.042, -0.146, 0.236, 0.32],
    [1.938, 0.412, 0.214, 0.89],
    [2.442, 0.527, 0.128, -0.74],
    [2.033, 0.741, 0.249, 0.842],
    [2.217, -0.465, 0.192, 2.71],
    [3.59, 0.617, 0.329, 1.35],
    [2.641, -0.783, 0.222, -0.361],
    [2.293, -1.15, 0.183, 3.496],
    [3.45, -0.928, 0.352, 0.648],
  ];
  const randomValue = random(61262);
  for (const [cx, cz, count] of [
    [1.13, 0.402, 13],
    [3.846, -1.526, 18],
    [1.307, -2.032, 13],
    [-2.784, -1.623, 14],
    [-3.21, -5.833, 18],
    [1.816, -4.36, 22],
    [3.31, 2.127, 9],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = i * 2.4;
      const reach = 0.314 * Math.sqrt(i);
      const x = cx + Math.cos(a) * reach;
      const z = cz + Math.sin(a) * reach * 0.782;
      if (x > 1.51 && x < 3.601 && z > -1.98 && z < 1.49) continue;
      pads.push([x, z, 0.114 + 0.175 * randomValue(), 6.28 * randomValue()]);
    }
  }
  const blade = new T.ShaderMaterial({
    uniforms: { time, year },
    side: T.DoubleSide,
    vertexShader: `
      uniform float time,year;
      varying vec2 v;
      varying float tone;
      varying vec3 P;
      void main(){
        v=uv;
        tone=fract(float(gl_InstanceID)*.618034+.439);
        float age=smoothstep(.57+tone*.122,.846+tone*.091,year);
        vec3 p=position*age;
        p.y+=.012*sin(time*1.461+tone*18.17)*uv.y;
        vec4 q=instanceMatrix*vec4(p,1.);
        q.y-=.049*(1.-age);
        P=q.xyz;
        gl_Position=projectionMatrix*modelViewMatrix*q;
      }`,
    fragmentShader:
      gl +
      `
      varying vec2 v;
      varying float tone;
      varying vec3 P;
      void main(){
        float a=v.x, r=v.y;
        vec2 p=P.xz;
        float speck=evNoise2(p*345.);
        float skin=evNoise2(p*92.+.91*speck);
        float pigment=evFbm2(p*18.+.36*skin);
        float light=evFbm2(p*vec2(1.71,2.43)+.12*skin+.017*time);
        float shade=smoothstep(.366,.626,light+.14*tone);
        float b=a*17.+.142*sin(23.*a+2.7*r)+.089*sin(7.6*r+tone*21.)+.035*skin;
        float fork=abs(fract(b)-.5);
        float central=bell(fork*(17.+29.*r));
        float lateral=abs(fract(9.6*r-1.24*fork+.19*pigment+.19*sin(21.*a+10.*r))-.5);
        float veins=central+.52*bell(lateral*15.)*smoothstep(.26,.66,r);
        float age=smoothstep(.61,.837,pigment+.113*tone);
        float margin=smoothstep(.958,.999,r);
        vec3 green=mix(vec3(.059,.186,.123),vec3(.453,.579,.122),tone*.68+.41*pigment);
        green=mix(green,vec3(.533,.412,.119),age*.53);
        green*=.73+.23*skin+.18*speck;
        green+=vec3(.106,.135,.049)*veins;
        green+=vec3(.235,.183,.072)*margin;
        float wet=smoothstep(.36,.742,skin*.29+pigment*.69+.19*speck);
        vec3 ray=normalize(cameraPosition-P);
        vec3 normal=normalize(cross(dFdx(P),dFdy(P)));
        float grazing=pow(1.-abs(dot(normal,ray)),3.);
        float rim=pow(max(.0,dot(normalize(ray+normalize(vec3(.42,.43,-.81))),normal)),44.);
        green*=.546+.617*shade;
        green+=vec3(.13,.219,.228)*(.24+grazing*.81+wet*.27);
        green+=vec3(1.,.932,.712)*rim*wet*.443;
        green*=.67+.33*smoothstep(.0,.37,r);
        green*=.61+.39*smoothstep(.15,.343,distance(p,vec2(2.618,.111)));
        gl_FragColor=vec4(green,1.);
      }`,
  });
  const mesh = new T.InstancedMesh(padGeometry(), blade, pads.length);
  mesh.name = 'lily-pads';
  const stamp = new T.Object3D();
  pads.forEach(([x, z, r, angle], i) => {
    stamp.position.set(x, 0.0018 + 0.0034 * randomValue(), z);
    stamp.rotation.y = angle;
    stamp.scale.setScalar(r);
    stamp.updateMatrix();
    mesh.setMatrixAt(i, stamp.matrix);
  });
  scene.add(mesh);
  return mesh;
}
