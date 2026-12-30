// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { bridgeDeck, bridgePath, eastTower } from './baySpan';

// Adapted from the optical study in estuary.js. Both the catenary and
// its hangers need coverage in a 480px mirror as well as on a phone.
// A strip shares its tangent at each joint, so that even the curved
// main cable has neither gaps nor doubled translucent end caps.
export function bridgeCables(visibility: T.IUniform<number>, day: T.IUniform<number>) {
  const points: number[] = [],
    axes: number[] = [],
    sides: number[] = [],
    indices: number[] = [];
  const axis = new T.Vector3();
  function wire(line: T.Vector3[], radius: number) {
    for (let i = 0; i < line.length; i++) {
      const point = line[i];
      axis.subVectors(line[i + 1] ?? point, line[i - 1] ?? point).normalize();
      const k = points.length / 3;
      for (const side of [-1, 1]) {
        points.push(point.x, point.y, point.z);
        axes.push(axis.x, axis.y, axis.z);
        sides.push(side, radius);
      }
      if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  }
  for (const side of [-1, 1]) {
    for (const [a, b] of [
      [-29, 1],
      [1, eastTower],
      [eastTower, 69],
    ]) {
      const line: T.Vector3[] = [];
      for (let i = 0; i <= 36; i++) {
        const u = i / 36;
        const x = a + u * (b - a);
        const rise = a < 0 ? u * u : b > eastTower ? (1 - u) ** 2 : (2 * u - 1) ** 2;
        const y = bridgeDeck(x);
        const z = bridgePath(x);
        const top = new T.Vector3(x, y + 1.02 + 10.075 * rise, z + side * 0.987);
        line.push(top);
        if (i % 2 === 1) wire([top, new T.Vector3(x, y + 0.14, z + side * 0.952)], 0.017);
      }
      wire(line, 0.043);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geometry.setAttribute('axis', new T.Float32BufferAttribute(axes, 3));
  geometry.setAttribute('band', new T.Float32BufferAttribute(sides, 2));
  geometry.setIndex(indices);
  const pixels = { value: 1 };
  const material = new T.ShaderMaterial({
    uniforms: { visibility, day, pixels },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec2 band;
      attribute vec3 axis;
      uniform float pixels;
      varying float offset,radius,range;
      void main(){
        vec4 eye=modelViewMatrix*vec4(position,1.);
        range=length(eye.xyz);
        vec3 width=cross(mat3(modelViewMatrix)*axis,eye.xyz);
        float pixel=max(.00001,-2.*eye.z/(projectionMatrix[1][1]*pixels));
        radius=band.y;
        offset=band.x*(radius+1.32*pixel);
        eye.xyz+=width*(offset/max(.00001,length(width)));
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      uniform float visibility,day;
      varying float offset,radius,range;
      void main(){
        float pixel=max(.00001,length(vec2(dFdx(offset),dFdy(offset))));
        float ink=smoothstep(-.69,.69,(radius-offset)/pixel)
                 -smoothstep(-.69,.69,(-radius-offset)/pixel);
        float rim=smoothstep(.0,.93,offset/(radius+pixel*.31));
        float dawn=smoothstep(.015,.22,day);
        vec3 bronze=mix(vec3(.62,.324,.106),vec3(.134,.046,.031),dawn);
        bronze+=vec3(.323,.147,.054)*rim*min(1.,radius/pixel);
        vec3 haze=mix(vec3(.135,.119,.171),vec3(.262,.377,.476),day);
        gl_FragColor=vec4(mix(bronze,haze,1.-exp(-range*.006)),visibility*ink);
      }`,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.name = 'bay-suspension';
  mesh.renderOrder = -2;
  const viewport = new T.Vector4();
  mesh.onBeforeRender = (renderer) => {
    pixels.value = Math.max(1, renderer.getCurrentViewport(viewport).w);
  };
  return mesh;
}
