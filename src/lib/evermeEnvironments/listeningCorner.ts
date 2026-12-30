// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { RoomFurniture } from './roomGeometry';

// A small hi-fi, built into the gap between the long bookcase and the
// glass. A record is a way into the listening notes, never a claim to
// have a recording. The sleeves in the close-up come from the same set.
export function listeningCorner(rig: RoomFurniture, oak: T.Material) {
  const deck = new T.Group();
  deck.position.set(-7.413, 0, -1.278);
  deck.rotation.y = 0.633;
  rig.group.add(deck);
  const black = rig.finish(0x1e2225, 0.392, 0.181),
    edge = rig.finish(0xc18a53, 0.271, 0.74);
  const wool = rig.finish(0x3a3734, 0.84),
    foam = rig.finish(0x252224, 0.63);
  const cloth = rig.finish(0x365456, 0.472, 0.153);
  const label = rig.finish(0xd66227, 0.493);
  const silver = rig.finish(0xe3d8be, 0.217, 0.614);
  const green = rig.own(new T.MeshBasicMaterial({ color: new T.Color().setRGB(0.314, 1.427, 0.734) }));
  const disc = (x: number, y: number, z: number, r: number, depth: number, material: T.Material, front = false) => {
    const circle = rig.mesh(new T.CylinderGeometry(r, r, depth, 64), material, [x, y, z], deck);
    if (front) circle.rotation.x = Math.PI / 2;
  };
  // Cabinet and loudspeakers.
  rig.box([0, 0.619, 0], [3.6, 1.098, 1.126], oak, 0.057, deck);
  rig.box([0, 0.059, 0], [3.26, 0.179, 0.92], black, 0.033, deck);
  rig.box([0, 0.772, 0.572], [2.747, 0.536, 0.018], black, 0, deck);
  rig.box([0, 0.814, 0.619], [1.412, 0.291, 0.113], wool, 0.025, deck);
  for (const side of [-1, 1]) {
    const x = 1.321 * side;
    rig.box([x, 1.682, -0.081], [0.669, 1.043, 0.77], oak, 0.054, deck);
    rig.box([x, 1.682, 0.318], [0.632, 1.014, 0.064], black, 0.022, deck);
    for (const h of [1.498, 1.936]) {
      const f = h < 1.6 ? 0.237 : 0.112;
      disc(x, h, 0.36, f, 0.039, foam, true);
      disc(x, h, 0.384, f * 0.778, 0.017, wool, true);
      disc(x, h, 0.396, f * 0.411, 0.017, h < 1.6 ? black : edge, true);
      const surround = rig.mesh(new T.TorusGeometry(f, 0.011, 6, 39), edge, [x, h, 0.378], deck);
      surround.castShadow = false;
    }
    disc(side * 0.558, 0.828, 0.689, 0.087, 0.059, silver, true);
    for (let i = 0; i < 19; i++)
      rig.box([side * (0.724 + 0.056 * i), 0.616, 0.599], [0.03, 0.963, 0.071], oak, 0.008, deck);
  }
  for (let i = 0; i < 9; i++)
    rig.box([-0.234 + 0.049 * i, 0.801, 0.688], [0.021, 0.036 + 0.011 * (i % 4), 0.014], green, 0, deck);
  // The platter has real thickness. Only small specular bands move along
  // the grooves. The amber paper label stays readable in the shadow.
  rig.box([0, 1.268, 0], [1.558, 0.172, 1.051], oak, 0.038, deck);
  rig.box([0, 1.357, 0], [1.549, 0.036, 1.039], cloth, 0.023, deck);
  disc(-0.143, 1.405, 0, 0.487, 0.065, black);
  disc(-0.143, 1.438, 0, 0.481, 0.012, edge);
  disc(-0.143, 1.452, 0, 0.464, 0.021, black);
  const clock = { value: 0 };
  const vinyl = rig.own(
    new T.ShaderMaterial({
      uniforms: { clock },
      vertexShader: `varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform float clock;varying vec2 q;
     void main(){
       float a=atan(q.y,q.x);
       float r=length(q);
       float band=.5+.5*sin(793.*r+.84*sin(83.*r));
       float beam=pow(.5+.5*cos(a*2.+.781+.047*sin(clock*.826)),7.);
       float shine=pow(.5+.5*cos(a*3.+clock*1.34),17.);
       vec3 c=vec3(.014,.018,.025)+vec3(.056,.064,.094)*(beam*1.653+.62*band+.327*shine);
       gl_FragColor=vec4(c,1.);
     }`,
    }),
  );
  const record = rig.mesh(new T.CircleGeometry(0.459, 94), vinyl, [-0.143, 1.464, 0], deck);
  record.rotation.x = -Math.PI / 2;
  disc(-0.143, 1.471, 0, 0.121, 0.009, label);
  disc(-0.143, 1.486, 0, 0.017, 0.044, silver);
  disc(0.593, 1.421, -0.304, 0.104, 0.122, black);
  disc(0.593, 1.491, -0.304, 0.082, 0.049, edge);
  rig.rod([0.593, 1.518, -0.302], [0.356, 1.535, 0.231], 0.017, silver, deck);
  rig.box([0.343, 1.512, 0.239], [0.061, 0.079, 0.109], edge, 0.009, deck).rotation.y = -0.376;
  for (const x of [0.559, 0.676]) rig.box([x, 1.397, 0.419], [0.102, 0.052, 0.116], edge, 0.011, deck);
  const target = rig.mesh(new T.PlaneGeometry(1.964, 1.006), black, [0, 1.391, 0.211], deck);
  target.rotation.x = -0.627;
  target.castShadow = false;
  target.visible = false;
  return { target, clock };
}
