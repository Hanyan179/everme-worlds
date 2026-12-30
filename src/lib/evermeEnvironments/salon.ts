// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { type RoomFurniture, type XYZ } from './roomGeometry';
import { inkPanel } from './framedInk';
import { contactShade } from './roomSurfaces';
import { random } from './landscapes/common';

// A curved linen cover has a full centre and a slightly compressed seam.
// Normals follow the actual cushion rather than the faces of a rigid box.
export function cushion(width: number, height: number, depth: number, round = 0.34) {
  const g = new T.SphereGeometry(1, 40, 22);
  const p = g.getAttribute('position');
  const pull = (k: number) => Math.sign(k) * Math.pow(Math.abs(k), round);
  for (let i = 0; i < p.count; i++) {
    const x = pull(p.getX(i)),
      y = pull(p.getY(i)),
      z = pull(p.getZ(i));
    const tuck = 0.968 + 0.032 * Math.tanh(13 * Math.abs(y));
    const pleat = 0.009 * Math.sin(34 * x + 3 * z) * Math.max(0, Math.abs(z) - 0.65) * 2;
    p.setXYZ(i, width * 0.5 * x * tuck, height * 0.5 * (y + pleat), depth * 0.5 * z * tuck);
  }
  g.computeVertexNormals();
  return g;
}

export function weave(seed = 617) {
  const rng = random(seed),
    n = 128,
    buf = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const fibre = y % 4 <= 1 === (x % 5 === 0);
      const v = 192 + (fibre ? 15 : -13) + rng() * 32;
      const q = 4 * (y * n + x);
      buf[q] = v;
      buf[q + 1] = v;
      buf[q + 2] = v;
      buf[q + 3] = 255;
    }
  const cloth = new T.DataTexture(buf, n, n, T.RGBAFormat);
  cloth.repeat.set(3, 3);
  cloth.wrapS = cloth.wrapT = T.RepeatWrapping;
  cloth.magFilter = T.LinearFilter;
  cloth.minFilter = T.LinearMipMapLinearFilter;
  cloth.generateMipmaps = true;
  cloth.needsUpdate = true;
  return cloth;
}

// Soft curved slats follow the two edges of the opening. The inner hem
// bows towards the ocean and picks up the light of the room from behind.
function drapes(rig: RoomFurniture) {
  const { group } = rig;
  const clock = { value: 0 };
  const fabric = rig.own(
    new T.ShaderMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      uniforms: { clock },
      // A moving fold can be thinner than a multisample pixel. Interpolate
      // inside the fabric so a grazing edge cannot magnify the hem light.
      vertexShader: `uniform float clock;centroid varying vec2 st;centroid varying float crest;
  void main(){
    st=uv;
    float flutter=sin(clock*.71+uv.x*5.+uv.y*3.8)*pow(1.-uv.y,2.);
    float theta=uv.x*48.+.58*sin(uv.x*11.7)+.22*uv.y+.49*flutter;
    float fold=sin(theta)+.261*cos(theta*2.+.5);
    vec3 p=position;
    p.z+=fold*.118+.073*flutter;
    p.x+=.138*flutter;
    p.y+=.014*fold*(1.-uv.y);
    crest=.56+.37*fold-.146*cos(theta);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`,
      fragmentShader: `centroid varying float crest;centroid varying vec2 st;
  void main(){
    float height=clamp(st.y,0.,1.);
    float fold=clamp(crest,-.12,1.18);
    float hem=smoothstep(.484,.49,abs(height-.5));
    float softness=.873+.072*sin(st.x*1243.)+.022*cos(st.y*1788.);
    vec3 ocean=vec3(.194,.23,.297),room=vec3(.764,.583,.405);
    vec3 light=mix(ocean,room,.545+.28*height+.119*sin(3.9*st.x));
    light*=softness*(.181+.913*max(.0,fold));
    light+=vec3(.788,.477,.293)*exp(-8.*(1.-height));
    gl_FragColor=vec4(light,.556+.157*hem+.129*fold);
  }`,
    }),
  );
  for (const [x, width] of [
    [-5.731, 2.43],
    [7.567, 2.807],
  ]) {
    const panel = rig.mesh(new T.PlaneGeometry(width, 5.18, 137, 24), fabric, [x, 2.605, -4.161], group);
    panel.castShadow = false;
    panel.renderOrder = 3;
  }
  return clock;
}

function taskChair(rig: RoomFurniture) {
  const { group } = rig;
  const chair = new T.Group();
  chair.position.set(-2.13, 0, 1.941);
  chair.rotation.y = -0.747;
  group.add(chair);
  const dark = rig.finish(0x181e21, 0.416, 0.303),
    steel = rig.finish(0xbac4c3, 0.288, 0.756);
  const hide = rig.finish(0x785144, 0.59, 0.08),
    seat = rig.finish(0x34414a, 0.849, 0.12);
  seat.emissive.setRGB(0.014, 0.019, 0.028);
  hide.emissive.setRGB(0.028, 0.015, 0.009);
  // Five swivel casters, a gas lift, a fork supporting the back and
  // independent elbow pads. The chair is turned away from the walkway.
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 0.4,
      x = 0.568 * Math.cos(a),
      z = 0.568 * Math.sin(a);
    rig.rod([0, 0.258, 0], [x, 0.135, z], 0.036, steel, chair, 9);
    rig.rod([x, 0.158, z], [x, 0.064, z], 0.041, dark, chair, 9);
    const w = rig.mesh(new T.CylinderGeometry(0.084, 0.084, 0.088, 12), dark, [x, 0.062, z], chair);
    w.rotation.z = Math.PI / 2;
  }
  rig.rod([0, 0.176, 0], [0, 0.533, 0], 0.066, steel, chair);
  rig.rod([0, 0.184, 0], [0, 0.362, 0], 0.093, dark, chair);
  rig.mesh(cushion(0.986, 0.166, 0.951), hide, [0, 0.489, 0.013], chair);
  rig.mesh(cushion(1.038, 0.183, 1.06), seat, [0, 0.59, -0.048], chair);
  for (let i = 0; i < 3; i++) {
    const h = 0.863 + 0.324 * i;
    const pad = rig.mesh(cushion(1.003 + 0.023 * i, 0.374, 0.195, 0.44), seat, [0, h, 0.417 + i * 0.046], chair);
    pad.rotation.x = 0.123;
    rig.mesh(cushion(0.989, 0.332, 0.113), hide, [0, h, 0.507 + i * 0.046], chair).rotation.x = 0.123;
  }
  for (const side of [-1, 1]) {
    const x = side * 0.509;
    rig.rod([x * 0.69, 0.464, 0.28], [x, 0.965, 0.112], 0.036, steel, chair, 10);
    rig.rod([x, 0.965, 0.112], [x, 0.925, -0.226], 0.033, steel, chair, 10);
    rig.box([x, 0.959, -0.052], [0.124, 0.071, 0.601], dark, 0.029, chair);
    rig.rod([0, 0.527, 0.402], [x * 0.73, 1.22, 0.678], 0.031, steel, chair, 10);
    rig.rod([x * 0.73, 1.22, 0.678], [x * 0.7, 1.581, 0.642], 0.025, steel, chair, 10);
  }
}

export function* furnishSalon(rig: RoomFurniture, wood: T.Material) {
  const group = rig.group,
    rng = random(828263),
    shade = contactShade(rig);
  const material = (color: T.ColorRepresentation, emission: number, roughness = 0.86, metalness = 0.02) => {
    const m = rig.finish(color, roughness, metalness);
    m.emissive.copy(m.color).multiplyScalar(emission);
    return m;
  };
  const linen = material(0xe1d1bc, 0.077),
    flax = material(0xc1ae9b, 0.055),
    sienna = material(0xa45f38, 0.055),
    petrol = material(0x3a5961, 0.144),
    wheat = material(0xe0bc94, 0.16);
  const fabric = rig.own(weave());
  for (const cover of [linen, flax, sienna, petrol, wheat]) cover.map = fabric;
  const stone = material(0xceb799, 0.113, 0.423),
    teak = material(0x704832, 0.217, 0.492),
    bronze = material(0xb17642, 0.125, 0.312, 0.74),
    charcoal = material(0x25262a, 0.081, 0.471, 0.44),
    clay = material(0x9d4939, 0.14, 0.68),
    paper = material(0xffedcc, 0.185);
  const trace = rig.own(new T.MeshBasicMaterial({ color: new T.Color().setRGB(1.65, 0.786, 0.318) }));
  const glow = rig.own(new T.MeshBasicMaterial({ color: new T.Color().setRGB(2.28, 1.195, 0.53) }));
  const green = material(0x516345, 0.136),
    sage = material(0x8b9865, 0.127);
  const covers = [teak, petrol, linen, bronze, sienna, flax, charcoal, paper];
  const recessed = rig.own(new T.MeshBasicMaterial({ color: new T.Color(0.62, 0.318, 0.128) }));
  const lamp = (where: XYZ, power: number, reach: number) => {
    const lamp = new T.PointLight(0xffc185, power, reach, 1.83);
    lamp.position.set(...where);
    group.add(lamp);
  };
  taskChair(rig);
  shade(-2.13, -0.018, 1.941, 1.53, 1.45);
  // Gallery cabinet left of the desk supports the full depth of the slab.
  for (const x of [-1.661, 4.125]) {
    rig.box([x, 0.354, -0.432], [0.824, 0.698, 3.081], wood, 0.043);
    rig.box([x, 0.079, -0.432], [0.711, 0.162, 2.93], charcoal, 0.019);
    for (let i = 0; i < 16; i++) rig.box([x - 0.367 + 0.049 * i, 0.397, 1.12], [0.024, 0.622, 0.053], teak);
    rig.box([x, 0.694, 1.123], [0.78, 0.019, 0.068], bronze);
    shade(x, -0.019, -0.432, 1.362, 3.783);
  }
  rig.box([1.35, 0.685, 1.091], [6.357, 0.089, 0.118], wood, 0.019);
  rig.box([1.35, 0.679, 1.152], [6.239, 0.013, 0.025], bronze);
  rig.box([1.35, 0.727, -0.551], [6.832, 0.091, 3.61], teak, 0.029);
  yield;
  // Open sitting area faces the sea. Keep the book and desk in the same
  // frame, with a low rug and a gap where a person can walk to the glass.
  const mat = rig.own(
    new T.ShaderMaterial({
      vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 st;
 void main(){
   vec2 p=st*2.-1.;
   vec2 uv=p*vec2(3.517,2.292);
   float edge=min(1.-abs(p.x),1.-abs(p.y));
   float thread=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
   float dye=.664+.046*sin(421.*uv.y)+.04*cos(367.*uv.x)+.201*thread;
   float light=exp(-length(uv-vec2(.24,.52))*.714);
   float arc=length((uv+vec2(2.09,-.93))*vec2(.93,.806));
   float curve=abs(fract((arc+.062*sin(uv.x*.73))*3.17)-.5);
   float weave=.54+.229*sin(1.82*arc)+.183*smoothstep(.012,.124,curve);
   vec3 hue=mix(vec3(.081,.068,.057),vec3(.184,.149,.125),weave);
   vec2 shift=(uv+vec2(1.,-.097))*vec2(.946,1.2);
   float dark=1.-.874*exp(-1.3*dot(shift,shift));
   dark*=1.-.844*smoothstep(.101,.399,p.x);
   dark*=1.-.83*smoothstep(.375,.653,p.y)*smoothstep(-.77,-.216,p.x);
   float rim=1.-.66*smoothstep(.01,.034,edge)*(1.-smoothstep(.061,.079,edge));
   gl_FragColor=vec4((hue*dye+vec3(.302,.171,.088)*light)*dark*rim,1.);
 }`,
    }),
  );
  const rug = rig.mesh(new T.PlaneGeometry(7.33, 5.333), mat, [5.321, 0.002, 3.43]);
  rug.rotation.x = -Math.PI / 2;
  rug.castShadow = false;
  const couch = new T.Group();
  couch.position.set(7.171, 0.018, 3.863);
  couch.rotation.y = -Math.PI * 0.5;
  group.add(couch);
  const cover = (at: XYZ, size: XYZ, m: T.Material, angle: XYZ = [0, 0, 0]) => {
    const seat = rig.mesh(cushion(...size), m, at, couch);
    seat.rotation.set(...angle);
  };
  rig.box([0, 0.165, 0.06], [4.862, 0.186, 1.632], teak, 0.072, couch);
  for (let i = -1; i <= 1; i++) {
    yield;
    const x = i * 1.556;
    cover([x, 0.322, 0.08], [1.556, 0.294, 1.778], flax);
    cover([x, 0.545, 0.16], [1.542, 0.294, 1.518], linen);
    cover([x, 0.949, -0.552], [1.584, 1.043, 0.526], flax, [-0.146, 0, 0]);
    cover([x, 1.036, -0.251], [1.57, 0.867, 0.368], linen, [-0.311, 0, 0.028 * Math.sin(i)]);
  }
  for (const k of [-1, 1]) cover([k * 2.469, 0.723, 0.097], [0.407, 0.898, 1.712], flax);
  cover([1.617, 0.428, 1.957], [1.731, 0.558, 2.363], flax);
  cover([1.616, 0.613, 1.965], [1.691, 0.236, 2.321], linen);
  cover([-1.727, 0.992, 0.27], [0.794, 0.817, 0.289], sienna, [-0.4, 0.498, 0.287]);
  cover([-0.974, 0.948, 0.138], [0.899, 0.601, 0.246], wheat, [-0.277, 0.09, -0.115]);
  cover([1.827, 1.016, 0.311], [0.844, 0.819, 0.278], petrol, [-0.293, -0.677, -0.198]);
  cover([1.137, 0.913, 0.268], [0.842, 0.514, 0.216], flax, [-0.451, -0.171, 0.287]);
  shade(7.13, 0.014, 3.84, 2.361, 5.67);
  shade(5.351, 0.017, 5.421, 3.1, 2.118);
  yield;
  // Through the curved opening in the coffee table the shadow stays dark.
  const ellipse = (r: number, h: number, y: number, x: number, z: number, s: number, m: T.Material) => {
    const item = rig.mesh(new T.CylinderGeometry(r, r, h, 52), m, [x, y, z]);
    item.scale.z = s;
    item.rotation.y = -0.23;
    return item;
  };
  const tx = 4.308,
    tz = 3.343;
  ellipse(1.067, 0.092, 0.492, tx, tz, 0.784, stone);
  ellipse(0.989, 0.052, 0.429, tx, tz, 0.786, bronze);
  ellipse(0.664, 0.422, 0.223, tx, tz, 0.661, teak);
  shade(tx, 0.019, tz, 2.643, 2.238, -0.23);
  for (let i = 0; i < 3; i++) {
    rig.box([tx - 0.368, 0.568 + i * 0.065, tz + 0.054], [0.558, 0.063, 0.393], covers[2 + i], 0.013).rotation.y =
      0.26 - i * 0.114;
  }
  rig.turned(
    [
      [0.03, 0],
      [0.18, 0.017],
      [0.205, 0.11],
      [0.194, 0.25],
      [0.141, 0.29],
      [0.069, 0.355],
      [0.069, 0.415],
      [0.052, 0.416],
    ],
    clay,
    [tx + 0.251, 0.543, tz - 0.16],
  );
  rig.turned(
    [
      [0, 0],
      [0.153, 0.027],
      [0.227, 0.095],
      [0.24, 0.124],
      [0.219, 0.124],
      [0.169, 0.061],
      [0.096, 0.045],
      [0, 0.05],
    ],
    charcoal,
    [tx + 0.361, 0.541, tz + 0.341],
  );
  for (let i = 0; i < 3; i++)
    rig.mesh(new T.SphereGeometry(0.053, 11, 7), wheat, [
      tx + 0.299 + i * 0.062,
      0.656,
      tz + 0.366 + 0.056 * Math.sin(27 * i),
    ]);
  for (let i = 0; i < 6; i++) {
    const tip: XYZ = [tx - 0.082 + rng() * 0.72, 1.034 + rng() * 0.543, tz - 0.445 + rng() * 0.37];
    rig.rod([tx + 0.251, 0.936, tz - 0.16], tip, 0.006, bronze, group, 6);
    for (let j = 0; j < 4; j++) {
      const leaf = rig.mesh(new T.SphereGeometry(0.047, 8, 4), j % 2 ? sage : green, [
        tip[0] + (j % 2 ? 0.049 : -0.05),
        tip[1] - 0.038 * j,
        tip[2],
      ]);
      leaf.scale.set(1.76, 0.38, 0.543);
      leaf.rotation.z = j % 2 ? 0.37 : -0.39;
    }
  }
  yield;
  // Cantilevered paper lantern. The source lights the sofa and rug, not
  // the entire house. The spun brass lip catches the window light.
  const a = 8.692,
    b = 1.917;
  ellipse(0.419, 0.077, 0.038, a, b, 1, charcoal);
  rig.wire(
    [
      [a, 0.04, b],
      [a, 2.132, b],
      [8.51, 2.795, b],
      [7.183, 3.253, 2.21],
      [5.77, 3.01, 2.53],
      [5.561, 2.557, 2.741],
    ],
    0.029,
    bronze,
  );
  rig.turned(
    [
      [0.534, 0],
      [0.53, 0.116],
      [0.441, 0.26],
      [0.238, 0.373],
      [0.087, 0.4],
      [0, 0.403],
    ],
    trace,
    [5.561, 2.069, 2.741],
  );
  ellipse(0.534, 0.028, 2.066, 5.561, 2.741, 1, bronze);
  ellipse(0.447, 0.02, 2.054, 5.561, 2.741, 1, glow);
  rig.rod([5.561, 2.42, 2.741], [5.561, 2.59, 2.741], 0.058, charcoal);
  lamp([5.568, 1.927, 2.739], 5.86, 6.63);
  yield;
  // Light well, edge of the ceiling, depth of the cabinetry.
  for (const z of [1.71, 3.093, 4.476, 5.859, 7.242]) {
    rig.box([0, 5.488, z], [20.825, 0.039, 0.118], teak);
  }
  rig.box([0.63, 5.216, -4.228], [17.241, 0.039, 0.083], recessed);
  rig.box([9.889, 5.308, 1.93], [0.072, 0.034, 12.176], trace);
  for (let i = 0; i < 51; i++) rig.box([10.282, 2.823, -4.277 + i * 0.237], [0.128, 5.591, 0.107], teak);
  for (const x of [-9.997]) {
    const side = Math.sign(x);
    // Deep teak veneer catches the recessed light behind the books.
    const back = rig.own(
      new T.ShaderMaterial({
        vertexShader: `varying vec3 p;void main(){
        p=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
        fragmentShader: `varying vec3 p;void main(){
        float q=fract((p.y-.981)/.806);
        float z=fract((p.z+3.964)/1.914);
        float shade=smoothstep(.0,.127,min(z,1.-z));
        float light=.134+.167*q+.873*pow(q,3.7);
        float line=sin(164.*p.z+.62*sin(24.*p.z+.94*p.y)+.624*cos(p.y*1.29));
        vec3 tone=mix(vec3(.049,.024,.013),vec3(.272,.137,.056),light);
        gl_FragColor=vec4(tone*(.422+.578*shade)*(.962+.041*line),1.);
      }`,
      }),
    );
    rig.box([x + side * 0.437, 2.866, 1.771], [0.034, 4.014, 11.567], back);
    rig.box([x, 0.961, 1.762], [1.037, 0.081, 11.594], wood);
    rig.box([x, 5.021, 1.762], [1.041, 0.118, 11.627], teak, 0.017);
    rig.box([x - side * 0.243, 4.936, 1.78], [0.043, 0.021, 11.517], recessed);
    for (let j = 0; j < 8; j++) {
      const z = -3.281 + 1.441 * j;
      rig.box([x - side * 0.514, 0.463, z], [0.026, 0.826, 1.426], wood, 0.006);
      rig.box([x - side * 0.533, 0.694, z + 0.531], [0.014, 0.127, 0.017], bronze, 0.004);
    }
    rig.box([x, 0.453, 1.756], [1.02, 0.95, 11.479], teak, 0.041);
    for (let i = 0; i < 5; i++) {
      yield;
      const y = 0.981 + i * 0.806;
      rig.box([x, y, 1.762], [1.028, 0.084, 11.531], wood);
      rig.box([x - 0.379 * side, y - 0.056, 1.761], [0.043, 0.017, 11.421], recessed);
      for (let j = 0; j < 6; j++) {
        const start = -3.964 + j * 1.914;
        rig.box([x + 0.05 * side, y + 0.396, start], [0.921, 0.813, 0.068], teak);
        if ((j + 2 * i) % 5 === 0) {
          const at: XYZ = [x - 0.091 * side, y + 0.051, start + 0.841];
          rig.turned(
            [
              [0.057, 0],
              [0.173, 0.014],
              [0.213, 0.142],
              [0.214, 0.261],
              [0.167, 0.337],
              [0.094, 0.403],
              [0.085, 0.472],
              [0.08, 0.531],
              [0.065, 0.526],
            ],
            rng() < 0.5 ? stone : clay,
            at,
            group,
            19,
          );
          continue;
        }
        if ((i + j) % 3 === 1) {
          for (let k = 0; k <= 4; k++)
            rig.box(
              [x - 0.089 * side, y + 0.086 + k * 0.067, start + 1.02 + rng() * 0.089],
              [0.473, 0.059, 0.587],
              covers[(k + i * 3) % 8],
            ).rotation.y = 0.097 * Math.cos(k * 4.6);
          continue;
        }
        let inner = 0.098;
        const numbers = 5 + Math.floor(7 * rng());
        for (let k = 0; k < numbers; k++) {
          const h = 0.247 + rng() * 0.411,
            thickness = 0.045 + 0.096 * rng();
          const material = covers[Math.floor(rng() * 8)];
          const xx = x - side * (0.028 + rng() * 0.086),
            zz = start + inner;
          rig.box([xx, y + 0.05 + h * 0.5, zz], [0.416, h, thickness], material);
          const outward = xx - side * 0.207;
          if (k % 3 !== 1)
            rig.box([outward, y + h * 0.796, zz], [0.009, 0.013, thickness * 0.731], k % 2 ? bronze : stone);
          if (k % 2 === 0) rig.box([outward, y + 0.093, zz], [0.008, 0.007, thickness * 0.894], bronze);
          if (rng() > 0.42)
            rig.box(
              [xx - side * 0.211, y + 0.094 + h * 0.52, zz],
              [0.008, h * 0.14, thickness * 0.619],
              rng() < 0.4 ? bronze : paper,
            );
          inner += thickness + 0.016;
        }
      }
    }
  }
  yield;
  // A matted ink landscape hangs under the warm wall washer.
  const chalk = material(0xd5cab9, 0.081, 0.963);
  rig.box([10.074, 2.795, 2.662], [0.24, 5.516, 8.113], chalk);
  rig.box([9.889, 5.339, 2.681], [0.141, 0.091, 8.167], charcoal, 0.013);
  rig.box([9.816, 5.284, 2.681], [0.031, 0.023, 8.134], recessed);
  rig.box([9.881, 2.916, 3.573], [0.146, 2.762, 4.316], teak, 0.016);
  rig.box([9.792, 2.916, 3.573], [0.056, 2.692, 4.238], paper, 0.01);
  const landscape = inkPanel(rig);
  rig.box([9.484, 0.538, 2.501], [0.891, 0.647, 7.422], teak, 0.047);
  rig.box([9.474, 0.896, 2.501], [0.961, 0.072, 7.484], stone, 0.018);
  for (let k = 0; k < 7; k++) rig.box([9.036, 0.563, -0.625 + k * 1.043], [0.043, 0.621, 1.027], wood, 0.01);
  rig.box([9.176, 0.151, 2.511], [0.297, 0.209, 6.881], charcoal, 0.019);
  // Three small wheel-thrown vessels catch the light from the terrace.
  for (const [i, h] of [0.443, 0.729, 0.268].entries()) {
    const at: XYZ = [9.374, 0.932, 0.811 + 0.426 * i];
    rig.turned(
      [
        [0.078, 0],
        [0.142, 0.038],
        [0.193, h * 0.4],
        [0.185, h * 0.601],
        [0.091, h * 0.78],
        [0.084, h],
        [0.066, h],
        [0.063, h * 0.82],
      ],
      [petrol, stone, clay][i],
      at,
    );
  }
  lamp([8.259, 4.347, 3.821], 4.142, 5.412);
  lamp([9.532, 4.914, 2.939], 1.627, 3.454);
  // A small olive tree divides the reading corner from the glass without
  // screening the harbour. Branches and leaves grow from the same joints.
  for (const [x, z, k] of [
    [6.852, -2.561, 1],
    [-4.411, -2.845, 0.83],
  ]) {
    const plant = new T.Group();
    plant.position.set(x, 0.004, z);
    plant.scale.setScalar(k);
    group.add(plant);
    rig.turned(
      [
        [0.011, 0.002],
        [0.367, 0.003],
        [0.438, 0.063],
        [0.506, 0.654],
        [0.506, 0.733],
        [0.467, 0.751],
        [0.451, 0.613],
        [0.002, 0.616],
      ],
      stone,
      [0, 0, 0],
      plant,
    );
    rig.rod([0, 0.61, 0], [0, 0.63, 0], 0.437, charcoal, plant, 29);
    shade(x, -0.016, z, 1.511 * k, 1.52 * k);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.3999;
      const bx = Math.sin(a),
        bz = Math.cos(a);
      const by = 1.83 + 1.88 * rng();
      const r = 0.49 + 0.62 * rng();
      const base: XYZ = [0.142 * bx, 0.644, 0.151 * bz];
      const knee: XYZ = [0.233 * bx, by * 0.716, 0.268 * bz];
      const tip: XYZ = [r * bx, by, r * bz];
      rig.rod(base, knee, 0.022, teak, plant, 6);
      rig.rod(knee, tip, 0.014, teak, plant, 6);
      for (let j = 0; j < 16; j++) {
        const u = rng() * 0.889 + 0.111;
        const root = new T.Vector3(...knee).lerp(new T.Vector3(...tip), u);
        const b = j * 2.3999;
        const end = root.clone().add(new T.Vector3(0.42 * Math.cos(b), 0.09 + 0.168 * rng(), 0.395 * Math.sin(b)));
        const mid = root.lerp(end, 0.48);
        const g = new T.SphereGeometry(1, 7, 4);
        const leaf = rig.mesh(g, rng() > 0.41 ? green : sage, [mid.x, mid.y, mid.z], plant);
        leaf.scale.set(0.24, 0.026, 0.051 + 0.044 * rng());
        leaf.rotation.set(0.34, -b, 0.343 + 0.21 * rng());
      }
    }
  }
  return { cloth: drapes(rig), landscape };
}
