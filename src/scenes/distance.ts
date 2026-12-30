// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { MotionFrame } from './ensemble';

/** Draw one distant mark for each item outside the foreground group.
 * Keep geometry bounded by the service's limit. The instance order never contains record identifiers. */
export function distantLayer(parent: T.Object3D, locate: string, paint: string) {
  const limit = 100;
  const weights = new T.BufferAttribute(new Float32Array(limit), 1).setUsage(T.DynamicDrawUsage);
  const points = new Float32Array(limit * 3);
  let seed = 17385;
  for (let i = 0; i < points.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    points[i] = seed / 4294967296;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(points, 3));
  geo.setAttribute('opacity', weights);
  const uniforms = { time: { value: 0 }, walk: { value: 0 }, pixels: { value: 1 }, crowd: { value: 0 } };
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float opacity;
      uniform float time,walk,pixels,crowd;
      varying vec3 tone;varying float light,phase;
      void main(){
        vec3 s=position;
        phase=s.z*6.28319;
        float size=1.;
        vec3 point=vec3(0.);
        tone=vec3(1.);light=1.;
        ${locate}
        vec4 mv=modelViewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp(size*pixels*projectionMatrix[1][1]/max(.1,-mv.z),1.,27.);
        light*=opacity*smoothstep(.36,2.,-mv.z)*mix(1.,.758,crowd);
      }`,
    fragmentShader: `
      uniform float time,walk;
      varying vec3 tone;varying float light,phase;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        float r=length(q);
        float alpha=exp(-4.31*r*r);
        vec3 rgb=tone;
        ${paint}
        gl_FragColor=vec4(rgb,light*alpha);
      }`,
  });
  const cloud = new T.Points(geo, mat);
  cloud.name = 'collection-distance';
  cloud.frustumCulled = false;
  cloud.renderOrder = 1;
  cloud.visible = false;
  parent.add(cloud);
  cloud.onBeforeRender = (renderer) => {
    uniforms.pixels.value = renderer.domElement.height * 0.5;
  };
  let outstanding = 0;
  return (frame: MotionFrame) => {
    const { total = 0, start = 0, count = 0 } = frame.cue ?? {};
    const n = Math.min(total, limit);
    if (n <= count) {
      if (outstanding > 0) weights.array.fill(0);
      outstanding = 0;
      cloud.visible = false;
      geo.setDrawRange(0, 0);
      return;
    }
    cloud.visible = true;
    geo.setDrawRange(0, n);
    uniforms.time.value = frame.time;
    uniforms.walk.value = frame.walk;
    uniforms.crowd.value = n / limit;
    const step = frame.reduced ? 1 : 1 - Math.exp(-frame.dt * 3.9);
    let changed = outstanding !== n;
    for (let i = 0; i < n; i++) {
      const target = Number(i < start || i >= start + count);
      const delta = target - weights.getX(i);
      if (!delta) continue;
      weights.setX(i, Math.abs(delta) < 0.002 ? target : weights.getX(i) + delta * step);
      changed = true;
    }
    if (changed) weights.needsUpdate = true;
    outstanding = n;
  };
}
