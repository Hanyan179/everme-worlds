import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createEnsemble, type MotionFrame } from '@/scenes/ensemble';
import { gl, random, clamp, smooth } from './common';
import type { flowerBank } from './summerPerch';
import { springReed } from './springReed';

// Two lobes share a root and veins. The slight camber is real geometry, so
// turning edge-on reveals a sliver of reflected sunlight rather than a decal.
function wings() {
  const pos: number[] = [],
    uv: number[] = [],
    tri: number[] = [],
    kind: number[] = [];
  const outline = [
    [
      [0.031, 0.17],
      [0.243, 0.528],
      [0.837, 0.807],
      [0.881, 0.576],
      [0.921, 0.523],
      [0.76, 0.178],
      [0.65, 0.072],
      [0.501, -0.066],
      [0.182, -0.019],
      [0.03, -0.104],
    ],
    [
      [0.029, 0.089],
      [0.264, 0.081],
      [0.531, 0.189],
      [0.672, 0.047],
      [0.721, -0.078],
      [0.531, -0.351],
      [0.365, -0.421],
      [0.143, -0.508],
      [0.089, -0.274],
      [0.024, -0.165],
    ],
  ];
  for (const [wing, cv] of outline.entries()) {
    const start = pos.length / 3;
    const segments = 12,
      side = 63;
    for (let j = 0; j <= side; j++) {
      const v = j / side,
        step = Math.min(2, Math.floor(3 * v)) * 3;
      const t = 3 * v - step / 3,
        u = 1 - t;
      const sample = (k: number) =>
        cv[step][k] * u * u * u +
        3 * cv[step + 1][k] * t * u * u +
        3 * cv[step + 2][k] * t * t * u +
        cv[step + 3][k] * t * t * t;
      const scallop = 1 - (0.5 + 0.5 * Math.cos(v * 54)) * (wing ? 0.021 : 0.009);
      for (let i = 0; i <= segments; i++) {
        const r = i / segments;
        pos.push(
          0.024 + sample(0) * r * scallop,
          (wing ? -0.032 : 0.058) * (1 - r) + sample(1) * r * scallop,
          0.087 * r * Math.sin(v * 3.1) + 0.038 * Math.sin(r * 3.14) - wing * 0.052 * r,
        );
        uv.push(r, v);
        kind.push(wing);
        const k = start + j * (segments + 1) + i;
        if (i && j) tri.push(k, k - 1, k - segments - 2, k, k - segments - 2, k - segments - 1);
      }
    }
  }
  const m = new T.BufferGeometry();
  m.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  m.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  m.setAttribute('lobe', new T.Float32BufferAttribute(kind, 1));
  m.setIndex(tri);
  return m;
}
const surface =
  gl +
  `
varying vec2 st;
varying vec2 point;
varying float hind,sun;
uniform float variety;
void main(){
  float r=st.x,t=st.y;
  float s=8.75*t+.044*sin(t*24.+r*11.)+.06*cos(5.*r);
  float p=fract(s);
  float channel=sin(s*3.14159);
  float vein=exp(-14.*abs(channel));
  float branch=sin(s*6.28318+.142*sin(53.*r));
  vein+=.23*bell(17.*branch)*smoothstep(.463,.711,r);
  float rim=.913+.028*cos(6.28318*s)+.017*sin(t*21.7+r);
  float charred=smoothstep(.814,.933,r+.017*cos(s*6.28318)-.021*hind);
  float edge=smoothstep(rim-.039,rim+.023,r);
  float spot=length(vec2((r-.878)*23.,(p-.51)*4.1));
  float marble=evNoise2(point*67.);
  float scale=.082*(marble-.52)+.026*grain();
  float fiery=smoothstep(.0,1.,variety);
  vec3 ink=vec3(.112,.068,.051);
  vec3 paper=mix(vec3(1.,.756,.277),vec3(.984,.959,.753),smoothstep(.032,.68,r));
  vec3 apricot=mix(vec3(.919,.259,.018),vec3(1.,.768,.177),r+.21*sin(t*14.2));
  vec3 tone=mix(paper,apricot,fiery);
  tone=mix(tone,vec3(.953,.597,.076),.34*step(1.5,variety));
  float dot1=length((point-vec2(.503,.325))*vec2(19.,24.));
  float dot2=length((point-vec2(.311,-.296))*vec2(34.,24.));
  float dots=1.-smoothstep(.63,1.,min(dot1,dot2));
  float cells=abs(r-.718+.013*sin(s*6.28));
  tone-=.049*bell(sin(29.*t+r*.37)*1.8);
  float dust=charred*(.72+.26*fiery)+.56*edge;
  float cap=smoothstep(.61,.92,r-.3*abs(t-.42))*(1.-hind);
  float border=clamp(dust+cap*.83+dots+.3*(1.-smoothstep(.0,.28,r)),0.,1.);
  border+=vein*mix(.421,.79,fiery)*smoothstep(.15,.45,r);
  border+=.57*bell(cells*75.)*fiery;
  border-=.94*(1.-smoothstep(.55,1.,spot));
  tone=mix(tone,ink,clamp(border,0.,1.));
  tone+=vec3(.146,.11,.047)*bell((r-.97)*51.);
  tone*=.861+.139*smoothstep(.04,.457,r);
  tone+=vec3(.107,.055,.004)*smoothstep(.0,.85,r)*sun;
  gl_FragColor=vec4(tone*(.832+.165*sun)+scale+.041*sun,1.);
}`;

// Merge the fine limbs so the close view adds detail without a draw
// call for each segment. All six feet share the same landing plane.
function anatomy() {
  const parts: T.BufferGeometry[] = [];
  function part(g: T.BufferGeometry, kind: number) {
    g.setAttribute('tissue', new T.BufferAttribute(new Float32Array(g.attributes.position.count).fill(kind), 1));
    parts.push(g);
  }
  function bead(x: number, y: number, z: number, width: number, length: number, height: number, kind: number) {
    part(new T.SphereGeometry(1, 14, 9).scale(width, length, height).translate(x, y, z), kind);
  }
  bead(0, 0.029, 0, 0.053, 0.118, 0.049, 0);
  for (let j = 0; j < 8; j++) {
    const r = 0.037 - 0.0027 * j;
    bead(0, -0.076 - 0.029 * j, -0.009 - 0.001 * j, r, 0.026, r, 1);
  }
  bead(0, 0.161, 0.003, 0.056, 0.049, 0.05, 0);
  for (const sign of [-1, 1]) {
    bead(sign * 0.042, 0.176, 0.011, 0.027, 0.033, 0.03, 2);
    const feeler = new T.CatmullRomCurve3([
      new T.Vector3(0.011 * sign, 0.18, 0.015),
      new T.Vector3(0.054 * sign, 0.307, 0.095),
      new T.Vector3(0.166 * sign, 0.413, 0.127),
    ]);
    part(new T.TubeGeometry(feeler, 13, 0.0041, 5, false), 3);
    bead(0.166 * sign, 0.413, 0.127, 0.009, 0.013, 0.009, 3);
    for (const y of [-0.08, 0.028, 0.114]) {
      const bend = new T.CatmullRomCurve3([
        new T.Vector3(0.019 * sign, y * 0.69, -0.016),
        new T.Vector3(0.109 * sign, y * 0.93, -0.07),
        new T.Vector3(0.078 * sign, y * 1.43, -0.151),
        new T.Vector3(0.091 * sign, y * 1.72, -0.158),
      ]);
      part(new T.TubeGeometry(bend, 9, 0.0052, 4, false), 3);
    }
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

function butterfly(parent: T.Object3D, shape: T.BufferGeometry, insect: T.BufferGeometry) {
  const anchor = new T.Group();
  const variety = { value: 0 };
  const pigment = new T.ShaderMaterial({
    uniforms: { variety },
    side: T.DoubleSide,
    vertexShader: `attribute float lobe;varying vec2 point,st;varying float sun,hind;
   void main(){
    point=position.xy;st=uv;hind=lobe;
    vec3 N=normalize(modelMatrix[2].xyz);
    sun=abs(dot(N,normalize(vec3(-.44,.44,.69))));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
    fragmentShader: surface,
  });
  const body = new T.Mesh(
    insect,
    new T.ShaderMaterial({
      vertexShader: `attribute float tissue;varying vec3 n,p;varying float kind;
    void main(){
      n=normalMatrix*normal;p=position;kind=tissue;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader:
        gl +
        `varying vec3 n,p;varying float kind;
    void main(){
      vec3 N=normalize(n);
      vec3 sun=normalize(vec3(.44,.726,.326));
      float light=.5+.5*dot(N,sun);
      float rim=pow(1.-abs(N.z),2.);
      vec3 brown=mix(vec3(.071,.037,.024),vec3(.291,.186,.079),light);
      float dust=evNoise2(p.xy*vec2(519.,343.));
      brown+=vec3(.48,.354,.225)*(rim*.534+dust*.314)*light;
      brown+=vec3(.473,.281,.097)*bell(92.*(abs(p.x)-.034))*smoothstep(-.093,.121,p.y)*dust;
      if(kind>.5) brown*=.694+.351*light;
      if(kind>1.5){
        float bead=pow(max(.0,dot(N,normalize(vec3(.269,.44,.781)))),53.);
        brown=vec3(.069,.046,.033)+vec3(.263,.183,.118)*light*light+.914*bead;
      }
      if(kind>2.5)brown=vec3(.082,.051,.036)+.093*light;
      gl_FragColor=vec4(brown,1.);
    }`,
    }),
  );
  anchor.add(body);
  const lobes = [-1, 1].map((sign) => {
    const half = new T.Mesh(shape, pigment);
    half.scale.x = sign;
    anchor.add(half);
    return half;
  });
  parent.add(anchor);
  return { anchor, lobes, variety };
}

// Pollen rises in little spirals only where wind comes off the ridge.
function down(scene: T.Scene, time: T.IUniform<number>) {
  const rng = random(1595);
  const samples = Float32Array.from({ length: 540 * 3 }, () => rng());
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(samples, 3));
  const cloud = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms: { time },
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform float time;varying float light;
    void main(){
     float seed=position.z;
     float x=fract(position.x+time*(.038+seed*.044));
     float y=fract(position.y+time*(.008+.026*seed));
     vec3 p=vec3(-8.+x*19.,-.32+4.6*y*y+.39*sin(x*8.+seed*16.),-6.+18.4*seed);
     vec4 v=modelViewMatrix*vec4(p,1.);
     gl_Position=projectionMatrix*v;
     gl_PointSize=clamp(24./max(.3,-v.z),1.,12.);
     light=(.3+.43*sin(seed*63.+time*1.75))*sin(y*3.1415)*smoothstep(.64,3.5,-v.z);
    }`,
      fragmentShader: `varying float light;void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(1.,1.,.873,exp(-11.*dot(q,q))*light);}`,
    }),
  );
  cloud.frustumCulled = false;
  scene.add(cloud);
}
function bankStroke(time: number) {
  return 0.606 + 0.41 * Math.sin(13.2 * time) * (0.621 + 0.377 * Math.cos(time * 0.741));
}
// The opening third is still the real stream, including the shadow and
// reflected insect. Start mixing the views only after the feet have lifted.
export const overBank = (t: number) => clamp((t - 0.34) / 0.66);
export function flyingRange(t: number, aspect: number) {
  return (
    0.762 +
    0.532 * (1 - Math.min(1, aspect * 1.247)) +
    0.073 * Math.sin(Math.PI * T.MathUtils.smootherstep(t, 0.015, 0.576))
  );
}
export function byTheBank(scene: T.Scene) {
  const { anchor, lobes } = butterfly(scene, wings(), anatomy());
  const drip = { value: new T.Vector3() };
  const reed = springReed(scene, drip);
  const free = new T.Quaternion().setFromEuler(new T.Euler(-0.941, 0.314, 0.211, 'YXZ'));
  return {
    anchor,
    drip,
    frame(f: MotionFrame, year: number) {
      const t = f.crossing === 'meadow' ? f.enter : 0;
      const launch = smooth(0.257, 0.401, t);
      const beat = smooth(0.216, 0.338, t);
      const wind = 0.741 * f.time;
      const wing = T.MathUtils.lerp(
        0.994 + 0.139 * Math.sin(f.time * 1.683) + 0.089 * Math.cos(wind),
        bankStroke(f.time),
        beat,
      );
      reed(anchor, f.time, year, launch, wing, t);
      anchor.visible = year > 0.834;
      anchor.scale.setScalar(0.143 * smooth(0.834, 0.975, year));
      anchor.position.y += 0.183 * launch;
      anchor.position.x += launch * (0.113 + 0.036 * Math.sin(wind));
      anchor.position.z -= 0.115 * launch;
      anchor.quaternion.slerp(free, smooth(0.263, 0.414, t));
      lobes[0].rotation.y = wing;
      lobes[1].rotation.y = -wing;
    },
  };
}
const wide = [
  [0.126, 0.013, 3.64, 1.17],
  [-0.326, -0.095, 4.42, 0.876],
  [0.467, 0.294, 5.54, 0.85],
  [-0.134, 0.231, 6.21, 0.842],
  [0.674, -0.077, 4.43, 0.78],
  [-0.58, 0.32, 5.53, 0.721],
];
const slim = [
  [0.118, 0.046, 4.36, 1.12],
  [-0.52, 0.263, 5.52, 0.968],
  [0.48, 0.412, 6.12, 0.856],
];
// Angular positions above the lip of the bank. Leave the central flight
// path and the clear sky used by the reader unobstructed.
const crown = [0, -0.299, 0.407, -0.143, 0.653, -0.617];
const shoulder = [
  [-0.026, 0.12, 1.67],
  [-0.393, 0.051, 2.442],
  [0.429, 0.336, 3.041],
  [-0.203, 0.448, 3.318],
  [0.654, 0.042, 2.316],
  [-0.642, 0.301, 2.832],
];
const upright = [
  [0.005, 0.13, 2.16],
  [-0.538, 0.356, 3.092],
  [0.529, 0.037, 2.963],
];
export function meadowFlight(scene: T.Scene, camera: T.PerspectiveCamera, time: T.IUniform<number>) {
  const shape = wings(),
    insect = anatomy();
  const cast = createEnsemble(scene, camera, 6, (parent) => butterfly(parent, shape, insect));
  down(scene, time);
  const view = new T.Vector3();
  // A winding flight over the grass, in the hill's own coordinates.
  // The eye catches up near the second hollow, then falls behind.
  const arcPoint = new T.Vector3();
  const trail = new T.CatmullRomCurve3(
    [
      [-1.46, 1.03, 9.81],
      [-1.62, 0.864, 9.24],
      [-1.841, 0.483, 9.16],
      [-0.58, 0.192, 7.38],
      [0.748, 0.183, 4.49],
      [2.668, 0.122, 1.41],
      [4.117, 0.07, -0.749],
      [5.64, 0.265, -3.73],
      [7.164, 0.651, -6.11],
      [7.591, 0.54, -6.693],
      [7.654, 0.457, -6.784],
    ].map(([x, y, z]) => new T.Vector3(x, y, z)),
  );
  return {
    targets: cast.targets,
    frame(f: MotionFrame, head: ReturnType<ReturnType<typeof flowerBank>>, spread: number) {
      const perch = head.crown;
      head.shade.value = 0;
      const k = Math.min(1.61, camera.aspect),
        portrait = k < 0.94;
      const focus = camera.position;
      const approach = T.MathUtils.smootherstep(f.walk, 0.497, 0.901);
      const arcOverFlowers = Math.sin(Math.PI * T.MathUtils.smootherstep(f.walk, 0.671, 0.957));
      const aboveBank = f.crossing === 'meadow' ? smooth(0.71, 0.979, overBank(1 - f.enter)) : 1;
      return cast.frame(
        f,
        (a, m) => {
          const row = (portrait ? slim : wide)[m.slot] ?? wide[m.slot];
          const { x, y, z, w } = m.layout(row[0], row[1], row[2], row[3]);
          const theta = m.ordinal * 2.39996;
          const t = f.time + theta;
          const arc = Math.sin(t * 0.96);
          // Keep the leading insect close until the camera clears the last wildflowers.
          // The rest of the collection flies on the far side of that same shoulder.
          const low = 1 - T.MathUtils.smootherstep(f.walk, 0.059, 0.323);
          const entry = (portrait ? upright : shoulder)[m.slot] ?? shoulder[m.slot];
          // The hill overtakes a high, distant formation. Bring the
          // other entries over the flower line before the first one lands.
          const hoverOver = m.slot === 0 ? 0 : approach;
          const distance = T.MathUtils.lerp(
            z + 0.297 * Math.sin(0.41 * t) + 0.51 * (1 - f.walk),
            entry[2] + 0.062 * Math.sin(0.69 * t),
            low,
          );
          const z0 = T.MathUtils.lerp(
            distance,
            1.73 + 0.372 * Math.sin(theta + 0.42) + 0.08 * Math.sin(0.63 * t),
            hoverOver,
          );
          const settle = T.MathUtils.smootherstep(f.walk, 0.612, 1);
          const parting = f.crossing === 'rise' ? T.MathUtils.smootherstep(f.enter, 0.004, 0.344) : 0;
          const h = 0.4142 * z0;
          const rise = Math.sin(1.67 * f.walk);
          const sail = (1 - m.presence) * m.direction * (m.arriving ? 1 : -1);
          const ease = 1 - 0.68 * m.focus - 0.49 * m.hover;
          const drift = (0.053 * Math.cos(0.85 * t) + 0.017 * Math.cos(1.61 * t)) * ease;
          const lift = (0.057 * arc + 0.016 * Math.cos(1.654 * t) + 0.019 * Math.sin(t * 4.182)) * ease;
          const highX = portrait ? (m.slot === 1 ? -0.485 : 0.531) : crown[m.slot];
          const passingX = T.MathUtils.lerp(x + 0.081 * Math.sin(f.walk * 3.32 + theta), entry[0], low);
          const shift = T.MathUtils.lerp(passingX, highX, hoverOver) + drift * (1 - 0.46 * hoverOver) + 0.75 * sail;
          const bankLine = portrait ? (m.slot === 1 ? 0.411 : 0.324) : [0, 0.251, 0.454, 0.539, 0.189, 0.438][m.slot];
          const altitude = T.MathUtils.lerp(y - 0.167 + 0.314 * rise - 0.425 * settle, entry[1], low);
          const height =
            T.MathUtils.lerp(altitude, bankLine, hoverOver) +
            lift * (1 - 0.34 * hoverOver) +
            sail * 0.25 +
            (m.slot === 0 ? 0.276 * arcOverFlowers : 0);
          // The insects settle back into the seed heads. Their route
          // stays close to the ground when the gaze leaves the meadow.
          const bank = m.slot === 0 ? 0.516 : 0.219 * Math.cos(theta);
          view.set(
            h * k * (shift + bank * parting) - f.pan * 0.073 * (1 - 0.68 * hoverOver),
            h * (height - parting * (1.102 + 0.237 * Math.sin(theta))) - f.tilt * 0.056,
            -z0,
          );
          a.anchor.position.copy(view).applyQuaternion(camera.quaternion).add(focus);
          const land = m.slot === 0 ? T.MathUtils.smootherstep(f.walk, 0.781, 0.957) * m.presence : 0;
          const crest = Math.sin(Math.PI * T.MathUtils.smootherstep(f.walk, 0.326, 0.945));
          a.anchor.position.y += (m.slot === 0 ? 0.384 : 0.131) * crest;
          if (m.slot === 0) {
            const free = smooth(0.124, 0.337, f.walk) * (1 - spread) * (0.331 + 0.669 * smooth(0.422, 0.874, k));
            trail.getPoint(f.walk, arcPoint);
            arcPoint.y += 0.062 * Math.sin(t * 2.87) + 0.026 * Math.cos(t * 4.54);
            arcPoint.x += 0.133 * Math.sin(t * 1.401);
            arcPoint.z += 0.13 * Math.cos(t * 0.92);
            a.anchor.position.lerp(arcPoint, free);
            if (m.arriving) head.shade.value = smooth(0.26, 0.979, land);
          }
          a.anchor.position.lerp(perch, land);
          const scale =
            w *
            (m.slot === 0 ? 1 : aboveBank * (1 - 0.285 * hoverOver)) *
            0.137 *
            T.MathUtils.lerp(0.714, 1, T.MathUtils.smoothstep(k, 0.35, 1.1)) *
            (1 + 0.18 * m.hover + 0.147 * m.focus) *
            m.presence;
          a.anchor.scale.setScalar(
            T.MathUtils.lerp(scale * (1 - 0.67 * parting) * (1 - 0.16 * settle), 0.182 * m.presence, land),
          );
          a.anchor.rotation.set(
            -0.59 + 0.28 * Math.sin(t * 0.71) - 0.411 * land,
            -0.339 + 0.34 * arc,
            (0.37 + 0.398 * Math.sin(t * 0.64) + 0.194 * lift) * (1 - 0.77 * land),
          );
          if (land > 0) a.anchor.quaternion.slerp(head.attitude, land);
          const joining =
            m.slot === 0 && f.crossing === 'meadow'
              ? T.MathUtils.smootherstep(1 - overBank(1 - f.enter), 0.592, 0.988)
              : 0;
          a.variety.value = [0, 1, 0, 2, 0, 1][m.ordinal % 6] * (1 - joining);
          const rest = T.MathUtils.smoothstep(Math.sin(0.913 * t + theta), 0.27, 0.79);
          const flap =
            0.42 +
            0.47 * parting +
            0.52 * Math.sin(t * (15.41 + 0.327 * (m.ordinal % 5))) * (1 - 0.78 * rest) * (1 - 0.83 * parting);
          const resting = T.MathUtils.lerp(flap, 0.742 + 0.238 * Math.sin(2.306 * t), land);
          const stroke = T.MathUtils.lerp(resting, bankStroke(f.time), joining);
          a.lobes[0].rotation.y = stroke + 0.06 * lift * (1 - joining);
          a.lobes[1].rotation.y = -stroke;
          return 0.83 * a.anchor.scale.x;
        },
        (goal, p, a) => {
          const distance = a.anchor.scale.x * (portrait ? Math.max(5.1, 3.83 / camera.aspect) : 5.42);
          goal.eye.set(
            p.x + distance * (-0.219 + f.pan * 0.076),
            p.y +
              distance *
                (-0.251 +
                  0.351 * (1 - smooth(0.176, 0.397, f.walk)) +
                  0.082 * f.tilt +
                  0.537 * T.MathUtils.smootherstep(f.walk, 0.717, 0.946)),
            p.z + distance,
          );
          goal.aim.copy(p);
        },
      );
    },
  };
}

// Only one butterfly crosses the two lenses. Its starting ray is measured
// on the bending reed, its landing pose is the actual first meadow
// member, including the wingbeat, orientation and group size of this visit.
export function overTheStream(renderer: T.WebGLRenderer) {
  const from = new T.Vector3(),
    destination = new T.Vector3(),
    view = new T.Vector3();
  const saved = new T.Vector3(),
    scale = new T.Vector3(),
    rotation = new T.Quaternion();
  const origin = new T.Quaternion(),
    inverse = new T.Quaternion();
  const bank = new T.Quaternion(),
    tilt = new T.Euler();
  const smooth = T.MathUtils.smootherstep,
    lerp = T.MathUtils.lerp;
  return (
    flower: T.Object3D | undefined,
    stream: T.Camera,
    guide: T.Object3D,
    camera: T.PerspectiveCamera,
    t: number,
    clock: number,
  ) => {
    saved.copy(guide.position);
    scale.copy(guide.scale);
    rotation.copy(guide.quaternion);
    guide.getWorldPosition(destination).project(camera);
    const leave = smooth(t, 0.001, 0.164),
      land = smooth(t, 0.62, 0.994);
    let departure = 0;
    if (flower && leave < 1) {
      flower.getWorldPosition(from);
      const d = Math.max(0.16, -view.copy(from).applyMatrix4(stream.matrixWorldInverse).z);
      departure = (flower.scale.x * stream.projectionMatrix.elements[5]) / d;
      from.project(stream);
      origin.copy(camera.quaternion).multiply(inverse.copy(stream.quaternion).invert()).multiply(flower.quaternion);
    } else from.set(0.017, -0.1, 0);
    const k = Math.sin(Math.PI * t);
    const arc = 5.03 * t + 0.155 * Math.sin(1.173 * clock);
    const aspect = Math.min(1, camera.aspect * 1.247);
    const wingX =
      (0.119 * Math.sin(1.087 * arc) + 0.096 * Math.sin(5.636 * t + 0.422 * clock)) * (1.321 - 0.49 * aspect);
    const wingY =
      -0.137 +
      0.171 * smooth(t, 0.228, 0.598) +
      0.109 * Math.cos(arc - 0.991) +
      0.064 * Math.sin(2.182 * arc + 0.53 * clock);
    const x = lerp(lerp(from.x, wingX, leave), destination.x, land);
    const y = lerp(lerp(from.y, wingY, leave), destination.y, land);
    const distance = -view.copy(saved).applyMatrix4(camera.matrixWorldInverse).z;
    // Keep pace with the wings during the turn. Only the opening of
    // the meadow gives the butterfly room to draw ahead of the camera.
    const swoop = flyingRange(t, camera.aspect);
    const z = lerp(swoop, distance, smooth(t, 0.542, 0.988));
    const halfHeight = z * Math.tan((camera.fov * Math.PI) / 360);
    view.set(x * halfHeight * camera.aspect, y * halfHeight, -z);
    guide.position.copy(view.applyMatrix4(camera.matrixWorld));
    guide.scale.setScalar(lerp(departure * halfHeight, scale.x * lerp(0.691, 1, smooth(t, 0.481, 0.963)), leave));
    tilt.set(0.533 * k, -0.277 * Math.sin(arc) * k, 0.636 * Math.sin(arc * 1.326 + 0.113 * clock) * k);
    guide.quaternion.premultiply(bank.setFromEuler(tilt));
    if (leave < 1) guide.quaternion.slerp(origin, 1 - leave);
    // The main render wrote depth at infinity and color in both directions.
    // Draw the travelling actor above it once, then restore its actual pose.
    const auto = renderer.autoClear;
    try {
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.render(guide, camera);
    } finally {
      renderer.autoClear = auto;
      guide.position.copy(saved);
      guide.scale.copy(scale);
      guide.quaternion.copy(rotation);
    }
  };
}
