// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { RoomFurniture, type XYZ } from './roomGeometry';

// Centres of the two glass lenses on harborLaunch. Both ends of the
// voyage use the same fittings. The wet lens uses these points too.
export const bowLight: XYZ = [2.391, 0.901, 0];
export const mastLight: XYZ = [-0.431, 3.694, 0];

export function launchLights(boat: T.Group) {
  const frame = new RoomFurniture();
  const bronze = frame.finish(0xb57c3f, 0.28, 0.67);
  const iron = frame.finish(0x24333b, 0.36, 0.47);
  const bulb = frame.own(new T.MeshBasicMaterial({ color: new T.Color(2.23, 1.136, 0.357) }));
  const position: number[] = [];
  for (const [i, [x, y, z]] of [bowLight, mastLight].entries()) {
    const r = i ? 0.062 : 0.047;
    frame.rod([x, y - r * 0.76, z], [x, y + r * 0.76, z], r * 0.76, bulb, undefined, 18);
    for (const side of [-1, 1]) {
      const edge = y + side * 0.8 * r;
      frame.rod([x, edge, z], [x, edge + side * 0.184 * r, z], r, bronze, undefined, 20);
    }
    frame.rod([x, y + r * 0.977, z], [x, y + r * 1.227, z], 0.831 * r, iron, undefined, 16);
    for (let j = 0; j < 6; j++) {
      const u = x + r * 0.814 * Math.cos((j * Math.PI) / 3);
      const v = z + r * 0.814 * Math.sin((j * Math.PI) / 3);
      frame.rod([u, y - 0.84 * r, v], [u, y + 0.84 * r, v], 0.003, iron, undefined, 5);
    }
    position.push(x, y, z);
  }
  frame.batch();
  frame.group.name = 'launch-lights';
  boat.add(frame.group);
  const optics = new T.BufferGeometry();
  optics.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  const lights = new T.Points(
    optics,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { pixels: { value: 700 } },
      vertexShader: `uniform float pixels;varying float amount;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        float range=max(.1,-p.z);
        amount=smoothstep(.39,1.52,range)*(1.-smoothstep(18.,48.,range));
        p.xyz*=max(.08,range-.084)/range;
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(pixels*(.026+.526/range),5.,168.);
      }`,
      fragmentShader: `varying float amount;
      void main(){
        vec2 p=abs(gl_PointCoord-.5);
        float r=length(p);
        float glare=.381*exp(-r*9.1)+.67*exp(-r*21.);
        glare+=.13*exp(-p.x*8.2-p.y*168.);
        gl_FragColor=vec4(1.391,.611,.181,glare*amount*(1.-smoothstep(.31,.49,r)));
      }`,
    }),
  );
  lights.onBeforeRender = (renderer) => {
    lights.material.uniforms.pixels.value = renderer.domElement.height;
  };
  lights.renderOrder = 5;
  frame.group.add(lights);
}
