// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { RoomFurniture } from './roomGeometry';
import { GLSL_NOISE } from './climate';
import { contactShade } from './roomSurfaces';
import { cushion, weave } from './salon';
import { oarTurns } from '../voyage';

// These objects sit beside the approach, away from the desk camera. The
// writing surface, glass of tea and window remain the original ones.
export function readingCorner() {
  const rig = new RoomFurniture();
  const shadow = contactShade(rig);
  const walnut = rig.finish(0x895138, 0.52);
  const frame = rig.finish(0x433830, 0.61);
  const upholstery = rig.finish(0xbba079, 0.91);
  upholstery.emissive.setRGB(0.047, 0.024, 0.011);
  const cream = rig.finish(0xede3d7, 0.92);
  const amber = rig.finish(0x945432, 0.91);
  amber.emissive.setRGB(0.081, 0.023, 0.006);
  const thread = weave(721);
  upholstery.map = cream.map = amber.map = thread;
  upholstery.addEventListener('dispose', () => thread.dispose());
  const bronze = rig.finish(0x966743, 0.39, 0.57);
  const light = rig.own(
    new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: `varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 q;void main(){
      float crease=sin(q.x*6.283185*74.);
      float trim=smoothstep(.0,.034,min(q.y,1.-q.y));
      float shade=.481+.51*sin(3.041*q.y)+.076*crease;
      vec3 col=vec3(1.981,1.198,.592)*shade*(.41+.59*trim);
      gl_FragColor=vec4(col,1.);
    }`,
    }),
  );
  const area = rig.own(
    new T.ShaderMaterial({
      vertexShader: `varying vec2 st;void main(){
     st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
      fragmentShader: `varying vec2 st;void main(){
     vec2 q=min(st,1.-st);
     float open=min(q.x,q.y);
     float thread=sin(st.x*782.)+cos(st.y*366.);
     float stripe=step(.522,sin(open*274.))*(1.-step(.051,open));
     float warmth=exp(-length((st-vec2(.16,.54))*vec2(4.,2.16)));
     vec3 col=vec3(.05,.033,.027)+vec3(.101,.059,.031)*warmth;
     gl_FragColor=vec4(col*(.69+.174*stripe+.052*thread),1.);
   }`,
    }),
  );
  const rug = rig.mesh(new T.PlaneGeometry(7.23, 4.52), area, [-4.468, -0.023, 0.886]);
  rug.rotation.x = -Math.PI / 2;
  rug.castShadow = false;
  const couch = new T.Group();
  couch.position.set(-5.796, 0.004, 0.449);
  couch.rotation.y = 0.68;
  rig.group.add(couch);
  // Woven seat, edge seam, two cushions, gently swept arms.
  for (const i of [-1, 1]) {
    for (const j of [-1, 1]) {
      rig.rod([i * 1.546, -0.024, j * 0.661], [i * 1.481, 0.321, j * 0.51], 0.064, frame, couch);
    }
    rig.box([i * 1.631, 0.623, 0.05], [0.197, 0.684, 1.52], walnut, 0.061, couch);
    rig.box([i * 1.632, 0.988, 0.063], [0.25, 0.098, 1.497], upholstery, 0.036, couch);
    rig.mesh(cushion(1.53, 0.32, 1.427, 0.391), upholstery, [i * 0.752, 0.492, 0.083], couch);
    rig.mesh(cushion(1.548, 0.916, 0.393, 0.447), upholstery, [i * 0.752, 0.951, -0.479], couch).rotation.x = -0.217;
    rig.wire(
      [
        [i * 0.124, 0.501, 0.777],
        [i * 0.642, 0.511, 0.795],
        [i * 1.261, 0.501, 0.783],
        [i * 1.463, 0.513, 0.692],
      ],
      0.008,
      cream,
      couch,
    );
  }
  rig.box([0, 0.302, 0], [3.342, 0.173, 1.518], walnut, 0.034, couch);
  rig.box([0, 0.827, -0.727], [3.358, 1.009, 0.164], walnut, 0.028, couch).rotation.x = -0.18;
  const throwPillow = rig.mesh(cushion(0.689, 0.714, 0.314, 0.52), amber, [1.116, 0.914, 0.027], couch);
  throwPillow.rotation.set(-0.348, -0.53, -0.307);
  rig
    .mesh(cushion(0.788, 0.743, 0.321, 0.573), cream, [-1.047, 0.946, -0.106], couch)
    .rotation.set(-0.24, 0.591, 0.171);
  rig
    .mesh(cushion(0.747, 0.442, 0.297, 0.381), rig.finish(0x637761, 0.871), [-0.744, 0.789, 0.087], couch)
    .rotation.set(-0.317, 0.113, -0.135);
  shadow(-5.786, -0.018, 0.449, 4.591, 2.21, 0.68);
  const oak = rig.mesh(new T.CylinderGeometry(0.887, 0.916, 0.129, 45), walnut, [-3.538, 0.493, 1.498]);
  oak.scale.z = 0.837;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    rig.rod(
      [-3.538 + 0.552 * Math.cos(a), -0.04, 1.498 + 0.542 * Math.sin(a)],
      [-3.538 + 0.418 * Math.cos(a), 0.481, 1.498 + 0.384 * Math.sin(a)],
      0.048,
      frame,
    );
  }
  for (let i = 0; i < 3; i++)
    rig.box([-3.711, 0.592 + i * 0.068, 1.564], [0.557, 0.061, 0.344], i === 1 ? bronze : cream, 0.012).rotation.y =
      i * 0.183;
  shadow(-3.538, -0.017, 1.498, 2.38, 1.78);
  const x = -7.469,
    z = 1.473;
  rig.rod([x, 0.016, z], [x, 2.311, z], 0.036, bronze);
  rig.mesh(new T.CylinderGeometry(0.376, 0.429, 0.067, 28), frame, [x, 0.025, z]);
  rig.mesh(new T.CylinderGeometry(0.289, 0.401, 0.633, 82, 1, true), light, [x, 2.014, z]);
  rig.turned(
    [
      [0.0, -0.057],
      [0.061, -0.011],
      [0.051, 0.038],
      [0.008, 0.081],
      [0, 0.081],
    ],
    bronze,
    [x, 2.353, z],
  );
  const illumination = new T.PointLight(0xffc182, 4.661, 4.682, 1.924);
  illumination.position.set(x, 1.964, z);
  rig.group.add(illumination);
  rig.box([-1.863, -0.024, 0.757], [0.203, 0.041, 3.13], frame, 0.019);
  rig.batch();
  return rig.group;
}

export function pitchAtSea(boat: T.Group, seconds: number) {
  boat.rotation.set(
    0.054 * Math.cos(seconds * 0.684),
    0.243 + 0.034 * Math.sin(seconds * 0.423),
    0.034 * Math.cos(seconds * 1.26),
  );
}

// Both waterfronts use this point on the starboard side, ahead of the
// furled sail. The same bow rail and forestay bridge the change of light.
export function passenger(
  time: number,
  x: number,
  y: number,
  z: number,
  eye: T.Vector3,
  aim: T.Vector3,
  sailing: number,
) {
  const heave = Math.sin(time * 1.52);
  const effort = Math.sin(oarTurns(sailing) * Math.PI * 2);
  const bearing = 0.243 + 0.032 * Math.sin(time * 0.423);
  const lift = 0.038 * Math.cos(time * 1.26);
  eye.set(x - 0.076 + effort * 0.06, y + 1.616 + 0.019 * heave + 0.018 * effort, z + 0.213);
  aim.set(x + 4.227, y + 0.608 + 0.113 * lift + 0.028 * heave, z - 4.25 * Math.sin(bearing) - 0.134);
}

// A single furled cloth around the boom. Narrow ties compress the folds
// at intervals while the underside sags between them.
function rolledCanvas(rig: RoomFurniture, strap: T.Material) {
  const lathe = new T.CylinderGeometry(1, 1, 1, 22, 93, true);
  const v = lathe.attributes.position,
    st = lathe.attributes.uv;
  const pigment = new Float32Array(v.count * 3);
  const ties = [0.062, 0.239, 0.419, 0.597, 0.769, 0.938];
  const profile = (t: number) => {
    const x = -0.39 - 1.783 * t,
      y = 1.367 + 0.065 * t;
    let drop = 1;
    for (const tie of ties) drop = Math.min(drop, Math.abs(t - tie));
    const radius = 0.123 - 0.045 * t - 0.021 * t * t;
    const waist = Math.exp(-((drop / 0.019) ** 2));
    const hem = T.MathUtils.smoothstep(t, 0, 0.027) * (1 - T.MathUtils.smoothstep(t, 0.969, 1));
    return { x, y, radius: (0.874 + 0.126 * hem) * radius * (1 - 0.159 * waist), waist };
  };
  for (let i = 0; i < v.count; i++) {
    const t = 1 - st.getY(i),
      theta = st.getX(i) * Math.PI * 2;
    const { x, y, radius, waist } = profile(t);
    const rib = Math.sin(7 * theta + 2.46 * Math.sin(t * 2.17) + 0.62 * Math.sin(32 * t + theta));
    const fine = Math.sin(theta * 12.13 - 0.312 * Math.sin(t * 24));
    const w = radius * (1 + 0.067 * rib + 0.047 * fine);
    v.setXYZ(i, x, y + Math.cos(theta) * w - 0.012 * (1 - waist), Math.sin(theta) * w * 0.95);
    const c = (0.884 + 0.103 * rib + 0.08 * fine) * (0.72 + 0.28 * (1 - waist));
    pigment.set([0.729 * c, 0.634 * c, 0.484 * c], i * 3);
  }
  lathe.setAttribute('color', new T.BufferAttribute(pigment, 3));
  lathe.computeVertexNormals();
  const linen = rig.own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, side: T.DoubleSide }));
  rig.mesh(lathe, linen, [0, 0, 0]);
  for (const t of ties) {
    const { x, y, radius } = profile(t);
    const tie = rig.mesh(new T.CylinderGeometry(radius + 0.008, radius + 0.009, 0.029, 22, 1, true), strap, [x, y, 0]);
    tie.rotation.z = Math.PI / 2;
    tie.scale.z = 0.982;
    rig.rod([x, y - 0.028, -radius], [x, y - 0.113, -radius * 0.71], 0.009, strap, rig.group, 7);
  }
}

// The same double-ended telltale can be seen from the deck, the water
// and the pier. Its root stays tied to the post as the boat pitches.
function telltale(clock: T.IUniform<number>) {
  const cloth = new T.Mesh(
    new T.PlaneGeometry(1, 1, 38, 6),
    new T.ShaderMaterial({
      uniforms: { clock },
      side: T.DoubleSide,
      vertexShader: `uniform float clock;centroid varying vec2 stitch;centroid varying vec3 fold;
        void main(){
          float t=clock;
          float gust=.5+.5*sin(1.567*t+.834*sin(.636*t));
          float u=uv.x;
          float strand=uv.y-.5;
          float phase=9.48*u-6.48*t-.692*gust;
          float pulse=sin(phase)+.21*sin(1.98*phase-.311*t);
          float twist=.398*sin(phase*.632+.874*t)+.184*u;
          float hem=.078*strand*(.828+.467*sin(3.14159*u));
          float span=u*(.358+.061*gust);
          vec3 p=vec3(-span*(.54-.229*gust),-.104*u*u+.091*gust*u,span);
          p.y+=hem*cos(twist)+(.041+.012*strand)*u*pulse;
          p.x+=hem*sin(twist)+.047*u*cos(.78*phase+.147*t);
          fold=vec3(sin(phase),cos(phase),gust);
          stitch=uv;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
        }`,
      fragmentShader: `centroid varying vec2 stitch;centroid varying vec3 fold;
        void main(){
          float u=stitch.x;
          float edge=abs(stitch.y-.5);
          if(u>.728+.548*edge)discard;
          float binding=smoothstep(.428,.461,edge)+1.-smoothstep(.0,.051,u);
          float tooth=sin(201.*stitch.y);
          float weave=sin(u*108.)*.042+.028*tooth;
          float glint=.633+.211*fold.x+.155*fold.z+.106*fold.y+weave;
          float stripe=1.-smoothstep(.006,.015,abs(u-.138));
          vec3 cloth=mix(vec3(.753,.084,.043),vec3(.268,.031,.024),min(1.,binding));
          cloth=mix(cloth,vec3(1.09,.613,.284),stripe);
          vec3 sun=vec3(.117,.057,.044)*smoothstep(.283,.538,stitch.y)*(.68+.291*fold.y);
          gl_FragColor=vec4(cloth*glint+sun+vec3(.046,.023,.021),1.);
        }`,
    }),
  );
  cloth.name = 'harbor-telltale';
  cloth.position.set(2.391, 0.824, 0.014);
  return cloth;
}

// A launch moored under the apartment lights is the link to the coast.
// The gunwale, boot stripe and keel all follow the same swept cross-section.
export function harborLaunch(clock: T.IUniform<number>) {
  const rig = new RoomFurniture();
  const sea = rig.finish(0x154469, 0.46, 0.14);
  const deck = rig.finish(0x926040, 0.66);
  const hull = rig.finish(0xe0d4bc, 0.48);
  hull.emissive.setRGB(0.087, 0.079, 0.072);
  const trim = rig.finish(0x29343c, 0.49, 0.49);
  trim.emissive.setRGB(0.017, 0.022, 0.028);
  const red = rig.finish(0x863e38, 0.61);
  const warm = rig.own(new T.MeshBasicMaterial({ color: 0xffc77c }));
  const rope = rig.finish(0xc2b399, 0.72);
  const sail = rig.finish(0xd2c19d, 0.86);
  const brass = rig.finish(0xc09954, 0.329, 0.681);
  const leather = rig.finish(0x955132, 0.684);
  const canvas = rig.finish(0x446273, 0.864);
  const glass = rig.finish(0x1c3841, 0.238, 0.251);
  const shape = (t: number, u: number) => {
    const section = Math.pow(Math.max(0, 1 - t ** 2.1), 0.718) * (0.708 + 0.26 * Math.sin(t * 4.021));
    const bow = 0.273 * t * t * t;
    const y = [-0.285, 0.086, 0.332, 0.409, 0.47];
    const width = [0.16, 0.736, 0.978, 1, 0.924];
    return new T.Vector3(4.879 * (t - 0.5), y[u] + bow, width[u] * section);
  };
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const v: number[] = [],
        faces: number[] = [];
      for (let k = 0; k <= 31; k++) {
        for (let l = j; l <= j + 1; l++) {
          const at = shape(k / 31, l);
          v.push(at.x, at.y, sign * at.z);
        }
        if (k) faces.push(2 * k - 2, 2 * k - 1, 2 * k, 2 * k, 2 * k - 1, 2 * k + 1);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
      geo.setIndex(faces);
      geo.computeVertexNormals();
      const finish = [sea, hull, red, deck][j];
      finish.side = T.DoubleSide;
      rig.mesh(geo, finish, [0, 0, 0]);
    }
    const points: [number, number, number][] = [];
    for (let j = 0; j <= 6; j++) {
      const p = shape(0.06 + (0.94 * j) / 6, 4);
      const h = 0.231 + (0.041 * j) / 6;
      rig.rod([p.x, p.y, p.z * sign], [p.x, p.y + h, p.z * sign], 0.012, trim);
      points.push([p.x, p.y + h, p.z * sign]);
    }
    rig.wire(points, 0.011, rope);
    const bead = Array.from({ length: 27 }, (_, i) => {
      const at = shape(i / 26, 3);
      return [at.x, at.y + 0.002, sign * (at.z + 0.005)] as [number, number, number];
    });
    rig.wire(bead, 0.011, brass);
    const lower = Array.from({ length: 27 }, (_, i) => {
      const at = shape(i / 26, 2);
      return [at.x, at.y - 0.017, sign * at.z] as [number, number, number];
    });
    rig.wire(lower, 0.009, deck);
    for (let j = 0; j < 3; j++) {
      const x = -0.387 + 0.411 * j;
      rig.box([x, 0.594, 0.513 * sign], [0.332, 0.127, 0.049], trim, 0.025);
      rig.box([x, 0.598, 0.541 * sign], [0.282, 0.076, 0.021], warm, 0.018);
      rig.box([x + 0.046, 0.598, 0.555 * sign], [0.011, 0.079, 0.009], brass);
      rig.box([x, 0.679, 0.516 * sign], [0.367, 0.012, 0.017], deck);
    }
    rig.box([-1.594, 0.469, 0.41 * sign], [1.403, 0.122, 0.341], deck, 0.037);
    for (let i = 0; i < 2; i++) {
      const dx = -1.936 + 0.684 * i;
      rig.box([dx, 0.556, 0.411 * sign], [0.675, 0.121, 0.337], canvas, 0.056);
      rig.box([dx, 0.553, 0.411 * sign], [0.678, 0.012, 0.34], sail, 0.005);
      rig.box([dx, 0.632, 0.574 * sign], [0.655, 0.166, 0.087], canvas, 0.039).rotation.x = sign * 0.251;
    }
    rig.box([-1.376, 0.517, sign * 0.679], [0.438, 0.039, 0.056], brass, 0.009);
    const support = shape(0.141, 4);
    rig.rod([support.x - 0.107, 0.474, sign * support.z], [support.x + 0.107, 0.474, sign * support.z], 0.012, brass);
    rig.rod([-0.436, 3.42, 0], [-0.829, 0.493, 0.716 * sign], 0.009, rope);
  }
  // Follow the sheer line all the way to the tip instead of leaving the
  // deck square at the bow.
  const transom = new T.BufferGeometry();
  const trimVerts: number[] = [];
  for (let i = 0; i < 4; i++) {
    const a = shape(0, i),
      b = shape(0, i + 1);
    trimVerts.push(a.x, a.y, -a.z, b.x, b.y, -b.z, b.x, b.y, b.z, a.x, a.y, -a.z, b.x, b.y, b.z, a.x, a.y, a.z);
  }
  transom.setAttribute('position', new T.Float32BufferAttribute(trimVerts, 3));
  transom.computeVertexNormals();
  rig.mesh(transom, deck, [0, 0, 0]);
  rig.box([-2.443, 0.266, 0], [0.041, 0.154, 0.671], trim, 0.011);
  rig.box([-2.467, 0.267, 0], [0.019, 0.091, 0.278], brass, 0.008);
  const deckPoints: number[] = [];
  for (let i = 0; i < 31; i++) {
    const a = shape(i / 31, 4),
      b = shape((i + 1) / 31, 4);
    deckPoints.push(a.x, a.y, a.z, b.x, b.y, b.z, a.x, a.y, -a.z, a.x, a.y, -a.z, b.x, b.y, b.z, b.x, b.y, -b.z);
  }
  const teak = new T.BufferGeometry();
  teak.setAttribute('position', new T.Float32BufferAttribute(deckPoints, 3));
  teak.computeVertexNormals();
  // Oiled battens sweep with the bow. The salt bleaches alternate seams.
  const planks = rig.own(
    new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: `varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader:
        GLSL_NOISE +
        `varying vec3 p;void main(){
      float u=p.z*12.46+.037*sin(p.x*1.56);
      float d=abs(fract(u)-.5);
      float seam=smoothstep(.0,.016+min(.1,fwidth(u)*.39),d);
      float board=fract(sin(floor(u+.5)*733.39)*316.781);
      float grain=evNoise2(vec2(p.x*2.147,u*6.932+.316*sin(p.x*8.27)));
      float fibre=evNoise2(vec2(p.x*4.322,u*27.531+.69*grain));
      float peg=length(vec2(abs(fract(p.x+.314*board)-.5)*11.1,fract(u+.51)-.5));
      vec3 tone=mix(vec3(.102,.051,.019),vec3(.437,.273,.123),.341*grain+.211*fibre+.449*board);
      float coil=length((p.xz-vec2(1.572,-.071))*vec2(.747,1.));
      float rim=exp(-max(.0,abs(p.x)-.71)*3.41)*exp(-max(.0,abs(p.z)-.41)*12.77);
      tone*=1.-.512*exp(-abs(coil-.117)*18.)-.513*rim;
      tone=mix(tone,vec3(.526,.369,.152),1.-smoothstep(.0,.064,peg));
      gl_FragColor=vec4(tone*(.324+.676*seam),1.);
    }`,
    }),
  );
  rig.mesh(teak, planks, [0, 0, 0]);
  const steel = rig.finish(0xefe4d3, 0.27, 0.711);
  const redRing = rig.finish(0xd66334, 0.616);
  for (const sign of [-1, 1]) {
    const line: [number, number, number][] = [];
    for (let j = 0; j < 23; j++) {
      const p = shape((0.977 * j) / 22, 4);
      line.push([p.x, p.y + 0.008, p.z * sign]);
    }
    rig.wire(line, 0.022, deck);
    const cleat = shape(0.876, 4);
    const z = sign * cleat.z * 0.61;
    rig.rod([cleat.x, cleat.y - 0.018, z], [cleat.x, cleat.y + 0.054, z], 0.021, steel);
    rig.rod([cleat.x - 0.064, cleat.y + 0.054, z], [cleat.x + 0.064, cleat.y + 0.054, z], 0.018, steel);
    const ring = rig.mesh(new T.TorusGeometry(0.179, 0.037, 9, 38), redRing, [-1.204, 0.669, sign * 0.796]);
    ring.rotation.y = sign * 0.139;
    for (let i = 0; i < 4; i++) {
      const a = i * 1.571 + 0.433;
      const band = rig.mesh(new T.TorusGeometry(0.179, 0.039, 7, 4, 0.273), hull, [-1.204, 0.669, sign * 0.797]);
      band.rotation.order = 'YXZ';
      band.rotation.set(0, sign * 0.139, a);
    }
  }
  // One continuous coil, including the loose end over the bow cleat.
  const coil: [number, number, number][] = [];
  for (let i = 0; i <= 134; i++) {
    const u = i / 134,
      theta = 5.271 + u * 6.291 * 5.697;
    const r = 0.047 + u * 0.123,
      x = 1.572 + 1.35 * r * Math.cos(theta),
      z = -0.071 + r * Math.sin(theta);
    const at = shape(x / 4.879 + 0.5, 4);
    coil.push([x, at.y + 0.012 + 0.004 * Math.sin(5.3 * theta), z]);
  }
  coil.push([1.852, 0.678, -0.168], [1.829, 0.712, -0.116], [1.777, 0.683, -0.057]);
  rig.wire(coil, 0.0092, rope, rig.group, 247);
  rig.rod([2.391, 0.72, 0], [2.391, 0.883, 0], 0.032, steel);
  rig.mesh(new T.SphereGeometry(0.032, 10, 7), warm, [2.391, 0.901, 0]);
  rig.box([0.021, 0.539, 0], [1.76, 0.311, 1.033], hull, 0.136);
  rig.box([0.013, 0.724, 0], [1.516, 0.154, 0.903], sail, 0.074);
  rig.box([-0.777, 0.603, 0], [0.173, 0.209, 0.406], trim, 0.018);
  rig.box([0.192, 0.817, 0], [0.566, 0.08, 0.607], leather, 0.038);
  rig.box([0.192, 0.86, 0], [0.499, 0.024, 0.545], brass, 0.011);
  rig.box([0.192, 0.878, 0], [0.448, 0.015, 0.491], glass, 0.007);
  for (const z of [-0.174, 0.174]) {
    rig.rod([-0.063, 0.866, z - 0.033], [-0.063, 0.866, z + 0.033], 0.023, brass);
    rig.rod([0.561, 0.779, z * 1.932], [0.738, 0.779, z * 1.932], 0.012, brass);
  }
  for (const x of [-0.36, 0.72]) rig.box([x, 0.785, 0], [0.019, 0.021, 0.865], rope, 0.008);
  for (const y of [1.219, 1.343, 2.248, 2.314, 3.493])
    rig.rod([-0.349 - (y - 0.614) * 0.028, y, 0], [-0.349 - (y - 0.614) * 0.028, y + 0.041, 0], 0.038, brass);
  // Sloop at anchor. The mainsail is furled on its boom.
  rig.rod([-0.346, 0.619, 0], [-0.432, 3.673, 0], 0.031, trim);
  rig.rod([-0.403, 2.279, -0.388], [-0.403, 2.279, 0.388], 0.021, trim);
  for (const side of [-1, 1]) rig.rod([-0.427, 3.476, 0], [1.32, 0.614, side * 0.575], 0.007, rope);
  rig.rod([-0.427, 3.523, 0], [-2.297, 0.541, 0], 0.008, trim);
  rig.rod([-0.352, 1.267, 0], [-2.131, 1.347, 0], 0.044, trim);
  rolledCanvas(rig, canvas);
  rig.mesh(new T.SphereGeometry(0.052, 12, 8), warm, [-0.431, 3.694, 0]);
  rig.rod([2.391, 0.782, 0], [2.391, 0.865, 0], 0.035, redRing);
  rig.batch();
  rig.group.add(telltale(clock));
  return rig.group;
}
