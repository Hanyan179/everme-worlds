// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { terrainGeometry, type Grid } from './terrain';
import { gl, random, terrainHeight } from './common';

// Simple curved strips share one draw call. The centre of the first
// flower is also the resting point of the animal that crossed the brook.
function oxeye() {
  const positions: number[] = [],
    colors: number[] = [];
  const sample = new T.Vector3(),
    tint = new T.Color();
  function strip(n: number, form: (t: number, edge: number) => void) {
    for (let i = 0; i < n; i++) {
      for (const k of [0, 1, 3, 0, 3, 2]) {
        form((i + (k >> 1)) / n, (k & 1) * 2 - 1);
        positions.push(sample.x, sample.y, sample.z);
        colors.push(tint.r, tint.g, tint.b);
      }
    }
  }
  for (const side of [-1, 1]) {
    strip(4, (t, s) => {
      sample.set(0.037 * Math.sin(Math.PI * t) + (side > 0 ? s * 0.007 : 0), t, side < 0 ? s * 0.007 : 0);
      tint.setRGB(0.133 + 0.133 * t, 0.28 + 0.282 * t, 0.068);
    });
    strip(6, (t, s) => {
      const a = Math.sin(t * Math.PI);
      sample.set(
        0.037 * Math.sin(Math.PI * (0.38 + 0.137 * side)) + side * 0.217 * t,
        0.38 + 0.137 * side + 0.126 * a + 0.057 * t,
        0.054 * s * a + 0.067 * t,
      );
      tint.setRGB(0.119 + 0.232 * t, 0.337 + 0.21 * t, 0.106 + 0.081 * t);
    });
  }
  // A shallow cup with a small notch in each petal, raised seeds and
  // a warm underside. Keep its axis slightly inclined towards the sun.
  for (let i = 0; i < 17; i++) {
    const a = i * 2.39996,
      c = Math.cos(a),
      b = Math.sin(a);
    for (const side of [-1, 1])
      strip(12, (t, s) => {
        const u = 0.5 - 0.5 * Math.cos(Math.PI * t);
        const spread = Math.pow(Math.sin(Math.PI * u ** 1.579), 0.48);
        const r = 0.023 + u * (0.126 + 0.012 * Math.sin(17 * a)) - 0.0031 * (1 - s) * u ** 5;
        const d = side * (s + 1) * 0.01086 * spread;
        const x = c * r - b * d,
          z = b * r + c * d;
        const cup = 0.007 * s * spread + 0.011 * Math.cos(i * 4.29) * u;
        sample.set(x, 1.014 - 0.075 * u + 0.067 * u * u + cup - 0.25 * z, z);
        const glow = 0.817 + 0.169 * u + 0.023 * Math.cos(a * 4);
        tint.setRGB(1, glow, glow * (0.746 + 0.249 * u));
      });
  }
  for (let i = 0; i < 42; i++) {
    strip(8, (t, s) => {
      const a = (2 * Math.PI * (i + (s + 1) * 0.5)) / 42;
      const x = 0.046 * t * Math.cos(a),
        z = 0.046 * t * Math.sin(a);
      sample.set(x, 1.033 - 0.026 * t ** 2.47 - 0.25 * z, z);
      tint.setRGB(1, 0.792 - 0.218 * t, 0.116 - 0.079 * t);
    });
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('pigment', new T.Float32BufferAttribute(colors, 3));
  return geo;
}

export function flowerBank(parent: T.Object3D, ground: Grid) {
  const r = random(67423);
  const sites = [new T.Vector3(7.654, 0, -6.784)];
  for (const [x, z, amount] of [
    [7.813, -6.882, 19],
    [6.712, -3.383, 12],
    [1.98, 2.113, 14],
    [-1.728, 5.43, 12],
    [-3.614, 3.67, 9],
    [9.12, -8.524, 17],
  ]) {
    for (let i = 0; i < amount; i++) {
      const a = r() * Math.PI * 2,
        d = 0.335 + 1.654 * r();
      sites.push(new T.Vector3(x + d * Math.cos(a), 0, z + d * Math.sin(a)));
    }
  }
  const terrain = terrainGeometry(ground);
  const stems = sites.map((p, i) => {
    p.y = terrainHeight(terrain, p.x, p.z) - 0.012;
    return { p, h: i === 0 ? 1.167 : 0.691 + 0.422 * r(), angle: i === 0 ? 0 : r() * 3.71 };
  });
  terrain.dispose();
  const shade = { value: 0 };
  const flowers = new T.InstancedMesh(
    oxeye(),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { shade },
      vertexShader: `attribute vec3 pigment;varying vec3 P,ink;varying float height;varying vec2 site;varying float hero;
    void main(){
      ink=pigment;height=position.y;site=position.xz;hero=float(gl_InstanceID==0);
      vec4 pos=modelMatrix*instanceMatrix*vec4(position,1.);
      P=pos.xyz;
      gl_Position=projectionMatrix*viewMatrix*pos;
    }`,
      fragmentShader:
        gl +
        `
    varying vec3 P,ink;varying float height;varying vec2 site;varying float hero;
    uniform float shade;
    void main(){
      vec3 N=normalize(cross(dFdx(P),dFdy(P)));
      float sun=abs(dot(N,normalize(vec3(-.4,.773,.417))));
      vec3 lit=ink*(.737+.28*sun)*(.571+.431*smoothstep(.1,.947,height));
      if(height>.865 && ink.r>.71) {
        float grad=length(site);
        float a=atan(site.y,site.x);
        float vein=.021*sin(367.*a+13.*grad)*sin(74.*a-5.*grad);
        lit+=vein+.032*evNoise2(site*793.);
        lit+=vec3(.039,.036,.103)*smoothstep(.02,.14,grad);
        if(grad<.048){
          float seed=evNoise2(site*731.);
          vec2 spiral=vec2(grad*236.-a*.713,a*5.251+grad*63.);
          float radius=length(fract(spiral+seed*.24)-.5);
          lit*=.726+.275*seed+.39*bell(3.2*radius);
          lit+=vec3(.161,.138,.054)*smoothstep(.036,.045,grad);
        }
        vec2 local=(site-vec2(.017,-.014))*vec2(12.,16.);
        float shadow=bell(length(local))+.214*bell(length(local*vec2(.46,1.072)));
        lit*=1.-.534*shadow*hero*shade;
      }
      vec3 col=mix(lit,vec3(.598,.781,.749),haze(distance(cameraPosition,P),.033));
      gl_FragColor=vec4(col,1.);
    }`,
    }),
    sites.length,
  );
  flowers.name = 'crest-flowers';
  flowers.instanceMatrix.setUsage(T.DynamicDrawUsage);
  flowers.frustumCulled = false;
  parent.add(flowers);
  const pose = new T.Object3D(),
    crown = new T.Vector3();
  const landing = new T.Quaternion().setFromEuler(new T.Euler(Math.atan(0.25) - Math.PI / 2, 0, -1.86));
  const head = { crown, attitude: new T.Quaternion(), shade };
  return (time: number) => {
    for (let i = 0; i < stems.length; i++) {
      const { p, h, angle } = stems[i];
      const gust = 0.34 * p.x + 0.22 * p.z - 2.1 * time;
      pose.position.copy(p);
      pose.scale.setScalar(h);
      pose.rotation.set(
        0.036 * Math.cos(gust * 0.76 + angle),
        angle,
        -0.084 * Math.sin(gust) - 0.033 * Math.sin(0.72 * p.x - 3 * time + angle),
        'ZXY',
      );
      pose.updateMatrix();
      flowers.setMatrixAt(i, pose.matrix);
      if (i === 0) {
        crown.set(0, 1.056, 0).applyMatrix4(pose.matrix);
        head.attitude.copy(pose.quaternion).multiply(landing);
      }
    }
    flowers.instanceMatrix.needsUpdate = true;
    return head;
  };
}
