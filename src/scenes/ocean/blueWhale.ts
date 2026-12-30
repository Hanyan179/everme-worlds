// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { SceneMarker } from '../scene';

type Point = [number, number, number];
// The historic scene key is shared with older previews. Both visitors
// to the canyon now use a humpback profile, including the shorter calf.
const skeleton = [
  [-5.72, 0.076, 0.074, 0.001],
  [-5.69, 0.151, -0.071, 0.198],
  [-5.61, 0.238, -0.197, 0.393],
  [-5.45, 0.307, -0.341, 0.594],
  [-5.12, 0.382, -0.48, 0.761],
  [-4.61, 0.424, -0.616, 0.865],
  [-4.08, 0.481, -0.765, 0.929],
  [-3.63, 0.583, -0.854, 0.946],
  [-3.21, 0.756, -0.92, 0.965],
  [-2.827, 0.795, -0.986, 0.986],
  [-2.32, 0.892, -1.025, 1.04],
  [-1.54, 0.985, -1.083, 1.095],
  [-0.66, 1.032, -1.05, 1.057],
  [0.28, 0.948, -0.9, 0.921],
  [1.05, 0.805, -0.677, 0.719],
  [1.66, 0.685, -0.498, 0.524],
  [2.16, 0.608, -0.374, 0.411],
  [2.49, 0.585, -0.319, 0.345],
  [2.84, 0.457, -0.285, 0.27],
  [3.41, 0.319, -0.253, 0.183],
  [4.055, 0.234, -0.196, 0.139],
  [4.37, 0.195, -0.151, 0.168],
  [4.71, 0.128, -0.102, 0.346],
  [5.041, 0.048, -0.037, 0.477],
  [5.22, 0.019, 0.012, 0.086],
];

function section(x: number, k: number) {
  let i = 1;
  while (i < skeleton.length - 1 && skeleton[i][0] < x) i++;
  const a = skeleton[Math.max(0, i - 2)],
    b = skeleton[i - 1],
    c = skeleton[i],
    d = skeleton[Math.min(skeleton.length - 1, i + 1)];
  const step = c[0] - b[0];
  const t = (x - b[0]) / step;
  const m0 = (step * (c[k] - a[k])) / (c[0] - a[0]),
    m1 = (step * (d[k] - b[k])) / (d[0] - b[0]);
  return b[k] + t * (m0 + t * (3 * (c[k] - b[k]) - 2 * m0 - m1 + t * (2 * (b[k] - c[k]) + m0 + m1)));
}

const smooth = T.MathUtils.smoothstep;
const bell = (x: number) => Math.exp(-x * x);
const tau = 2 * Math.PI;

// Longitudinal throat folds gather below a broad, bowed lower lip.
// Use the same surface coordinates to seat the nodules and eyes.
function flank(x: number, angle: number): Point {
  const top = section(x, 1),
    bottom = section(x, 2);
  const breadth = section(x, 3),
    c = Math.cos(angle),
    s = Math.sin(angle);
  const nose = 1 - smooth(x, -4.15, -2.88);
  const jaw = 0.056 + 0.156 * bell((x + 4.21) * 1.464) - 0.219 * smooth(x, -3.989, -2.836);
  const chin = smooth(x, -5.71, -5.42) * (1 - smooth(x, -3.47, -2.731));
  const ridge = bell((x + 4.48) * 0.83) * bell(9.51 * s);
  const folds = smooth(c, 0.035, 0.61) * (1 - smooth(x, -1.2, 0.684));
  const pleats = folds * Math.pow(0.5 + 0.5 * Math.cos(52 * angle), 3);
  // Embed the tubercles in the continuous mesh. The outer rows
  // follow the sweep of the jaw and thin out behind the rostrum.
  let relief = 0;
  if (x < -3.03) {
    const phi = Math.abs(angle);
    const row = phi > 2.78 ? 0 : phi > 1.86 ? 1 : 2;
    const step = row === 0 ? 0.278 : row === 1 ? 0.252 : 0.217;
    const index = Math.round((x + 5.556) / step);
    const stagger = Math.sin(5.432 * index + row * 0.41 + Math.sign(s) * 0.17);
    const center = -5.546 + step * index + 0.028 * stagger;
    const latitude = row === 0 ? Math.PI : row === 1 ? 2.422 + 0.123 * stagger : 1.268 + 0.058 * Math.cos(index * 3.27);
    const d = (x - center) / (0.092 + 0.017 * stagger);
    const da = ((phi - latitude) * (0.49 + 0.51 * breadth)) / (0.123 + 0.02 * stagger);
    relief =
      (0.054 + 0.018 * stagger) *
      Math.exp(-d * d - da * da) *
      smooth(x, -5.688, -5.506) *
      (1 - smooth(x, -3.81, -3.064));
  }
  const y =
    (top + bottom - (top - bottom) * c) * 0.5 - 0.007 * pleats + 0.038 * ridge * smooth(-c, 0.14, 0.81) - c * relief;
  const lip = y - jaw;
  const lower = chin * (0.085 * bell((lip + 0.131) * 6.1) - 0.049 * bell(lip * 21.6));
  const socket = bell((x + 2.733) * 4.61) * bell((y + 0.117) * 8.18);
  const z = breadth * s * (1 + lower + 0.112 * nose * c - 0.059 * socket + 0.006 * pleats) + s * relief;
  return [x - 0.064 * nose * smooth(c, -0.16, 0.699) * smooth(x, -5.717, -5.422), y, z];
}

function anatomy(stride: number, calf = false) {
  const coords: number[] = [],
    uv: number[] = [],
    parts: number[] = [],
    indices: number[] = [];
  const surface = (type: number, steps: number, rings: number, point: (s: number, t: number) => Point) => {
    steps = Math.max(3, Math.ceil(steps / stride));
    rings = Math.max(6, Math.ceil(rings / stride));
    const base = coords.length / 3;
    for (let i = 0; i <= steps; i++)
      for (let j = 0; j <= rings; j++) {
        const s = i / steps,
          t = j / rings;
        let [x, y, z] = point(s, t);
        if (calf) {
          // A fuller throat and a shorter forebody distinguish the calf
          // in silhouette, even when it is high in the shafts of light.
          const chest = 1 - smooth(x, -1.12, 2.773);
          x += 0.29 * chest * (1 - smooth(x, -5.72, -3.23));
          y *= 1 + 0.071 * chest;
          z *= 1 + 0.064 * chest;
        }
        coords.push(x, y, z);
        uv.push(s, t);
        parts.push(type);
        if (i && j) {
          const at = base + i * (rings + 1) + j;
          indices.push(at - rings - 2, at - rings - 1, at, at, at - 1, at - rings - 2);
        }
      }
  };
  surface(0, 258, 144, (u, v) => flank(-5.72 + 10.94 * (0.5 - 0.5 * Math.cos(u * Math.PI)), tau * (v - 0.5)));
  // The low falcate fin rises out of the hump.
  surface(1, 32, 16, (u, v) => {
    const a = v * tau;
    const w = 0.554 * Math.pow(1 - u, 2.784) + 0.127 * Math.sin(Math.PI * u);
    return [
      2.377 + 0.543 * u - 0.078 * Math.sin(u * Math.PI) + w * Math.cos(a),
      0.468 + u * 0.464,
      0.108 * (1 - u * u) * Math.sin(a),
    ];
  });
  for (const sign of [-1, 1]) {
    // Scalloped trailing edges meet at the cleft, behind a thick,
    // continuous leading edge driven by the narrow tail stock.
    surface(2, 86, 26, (u, v) => {
      const a = v * tau;
      const bow = 4.314 + 0.37 * u + 1.244 * u * u;
      const edge = 5.166 + 0.364 * (1 - Math.exp(-20 * u)) + 0.101 * u + 0.382 * u * u + 0.099 * Math.sin(6.238 * u);
      const tooth = 0.021 * Math.cos(83 * u + 0.71 * Math.sin(49 * u)) * Math.pow(Math.max(0, Math.cos(a)), 4);
      const chord = Math.max(0, edge - bow) * (1 - u ** 15);
      return [
        bow + chord * 0.5 * (1 + Math.cos(a)) + tooth * (1 - u),
        0.132 * Math.sin(a) * Math.pow(1 - u, 0.54) -
          0.119 * u +
          0.259 * u ** 3 +
          0.052 * Math.cos(a) * Math.sin(Math.PI * u),
        sign * 2.076 * u,
      ];
    });
    // A swept, twisted hydrofoil. Keep the first rings inside the
    // shoulder so the root remains sealed throughout a roll.
    surface(3, 116, 24, (u, v) => {
      const a = v * tau,
        tip = Math.sqrt(Math.max(0, 1 - u ** 5));
      const lobe = 0.5 + 0.5 * Math.cos(tau * (9.54 * u + 1.246 * u * u));
      const tooth =
        (0.054 + 0.026 * Math.sin(17 * u)) * lobe * lobe * Math.max(0, -Math.cos(a)) ** 4 * smooth(u, 0.08, 0.185);
      const section =
        (0.278 + 0.116 * Math.sin(3.44 * u) - 0.082 * u + 0.072 * bell((u - 0.827) * 8.1)) * Math.cos(a) - tooth;
      const width = tip * section,
        thick = (0.172 - 0.143 * u) * tip * Math.sin(a);
      const reach = calf ? 0.84 : 1;
      const x = -2.066 + reach * (1.147 * u + 1.364 * u * u) + 0.933 * width;
      const y = -0.203 - reach * (2.131 * u + 0.225 * Math.sin(3.78 * u)) + 0.498 * width + 0.596 * thick;
      const z =
        0.713 + reach * (2.273 * u - 0.572 * u * u + 0.144 * Math.sin(4.197 * u)) + 0.091 * width + 0.86 * thick;
      return [x, y, sign * z];
    });
  }
  // The dark eye is recessed behind the corner of the mouth.
  if (stride < 4)
    for (const sign of [-1, 1]) {
      surface(4, 14, 21, (u, v) => {
        const q = u * Math.PI,
          r = Math.sin(q);
        return [
          -2.733 + 0.087 * r * Math.cos(v * tau),
          -0.117 + 0.056 * Math.cos(q),
          sign * (0.944 + 0.066 * r * Math.sin(v * tau)),
        ];
      });
    }
  return { coords, indices, parts, uv };
}

function animal(calf = false) {
  const { coords, indices, parts, uv } = anatomy(calf ? 2 : 1, calf);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('part', new T.Float32BufferAttribute(parts, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Stratified sampling by triangle area keeps the density independent of the
// mesh tessellation. Both layers run the same joints, even inside a turn.
function constellation(surface: T.BufferGeometry, count: number) {
  const spots = new T.BufferGeometry();
  const p = surface.getAttribute('position'),
    n = surface.getAttribute('normal'),
    parts = surface.getAttribute('part');
  const indices = surface.getIndex();
  if (!indices) throw new Error('An indexed surface is required to place the stars.');
  const ends = new Float32Array(indices.count / 3);
  let total = 0,
    seed = 0x42c921;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3();
  for (let i = 0; i < ends.length; i++) {
    a.fromBufferAttribute(p, indices.getX(3 * i));
    b.fromBufferAttribute(p, indices.getX(3 * i + 1)).sub(a);
    c.fromBufferAttribute(p, indices.getX(3 * i + 2)).sub(a);
    total += b.cross(c).length();
    ends[i] = total;
  }
  const position = new T.BufferAttribute(new Float32Array(count * 3), 3);
  const normal = new T.BufferAttribute(new Float32Array(count * 3), 3);
  const part = new T.BufferAttribute(new Float32Array(count), 1);
  const seedUV = new T.BufferAttribute(new Float32Array(count * 2), 2);
  let triangle = 0;
  for (let i = 0; i < count; i++) {
    const v = ((i + rand()) / count) * total;
    while (triangle < ends.length - 1 && v > ends[triangle]) triangle++;
    const s = Math.sqrt(rand()),
      u = rand();
    const j = 3 * triangle;
    const first = indices.getX(j),
      second = indices.getX(j + 1),
      third = indices.getX(j + 2);
    const blend = (attribute: typeof p) =>
      a
        .fromBufferAttribute(attribute, first)
        .multiplyScalar(1 - s)
        .addScaledVector(b.fromBufferAttribute(attribute, second), s * (1 - u))
        .addScaledVector(c.fromBufferAttribute(attribute, third), s * u);
    blend(p);
    position.setXYZ(i, a.x, a.y, a.z);
    blend(n).normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
    part.setX(i, parts.getX(first));
    seedUV.setXY(i, rand(), rand());
  }
  spots.setAttribute('position', position);
  spots.setAttribute('normal', normal);
  spots.setAttribute('part', part);
  spots.setAttribute('uv', seedUV);
  // While passing under the tail only its disturbed water remains in
  // view. Reuse those exact samples, without drawing the whole body.
  const tail: number[] = [],
    rest: number[] = [];
  for (let i = 0; i < count; i++) (part.getX(i) === 2 ? tail : rest).push(i);
  spots.setIndex(tail.concat(rest));
  return { spots, flukes: tail.length };
}

const pivots = [4.64, 3.68, 1.807, -0.65] as const;

// A ray cast against the resting mesh misses a swimming fluke. Sample
// the same body at a lower resolution, only when the visitor taps. The
// body, its luminous spots and this contact surface share a single pose.
function contactSurface(calf: boolean) {
  const { coords, indices, parts } = anatomy(4, calf);
  const vertices = parts.map(() => new T.Vector3());
  const hit = new T.Vector3();
  const weights = new T.Vector3();
  const smooth = T.MathUtils.smoothstep;
  return (ray: T.Ray, bends: T.Vector4, fins: T.Vector3, banking: T.Vector3) => {
    for (let i = 0; i < vertices.length; i++) {
      const p = vertices[i].fromArray(coords, i * 3);
      const rest = p.x;
      if (parts[i] === 3) {
        const side = Math.sign(p.z);
        const shoulder = side < 0 ? fins.x : fins.y;
        const span = smooth(Math.hypot(p.x + 2.066, p.y + 0.203, p.z - side * 0.713), 0.25, 3.27);
        const angle = shoulder * (0.52 + 0.48 * span) + side * span * span * fins.z;
        const y = p.y + 0.16,
          z = p.z - side * 0.76;
        p.y = y * Math.cos(angle) - z * Math.sin(angle) - 0.16;
        p.z = y * Math.sin(angle) + z * Math.cos(angle) + side * 0.76;
      } else {
        if (parts[i] === 2) p.y += fins.z * smooth(Math.abs(p.z), 0.24, 2.076);
        for (let j = 0; j < pivots.length; j++) {
          const pivot = pivots[j];
          if (rest <= pivot - 0.73) continue;
          const angle = bends.getComponent(j) * smooth(rest, pivot - 0.73, pivot + 0.73);
          const x = p.x - pivot,
            y = p.y;
          p.x = pivot + x * Math.cos(angle) - y * Math.sin(angle);
          p.y = x * Math.sin(angle) + y * Math.cos(angle);
        }
      }
      const roll = banking.x + 0.066 * Math.sin(p.x * 0.66 - banking.y) + smooth(rest, 0.371, 4.47) * banking.z;
      const y = p.y;
      p.y = y * Math.cos(roll) - p.z * Math.sin(roll);
      p.z = y * Math.sin(roll) + p.z * Math.cos(roll);
    }
    let distance = Infinity,
      spot: number | undefined;
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + 1],
        c = indices[i + 2];
      if (!ray.intersectTriangle(vertices[a], vertices[b], vertices[c], false, hit)) continue;
      const next = ray.origin.distanceToSquared(hit);
      if (next >= distance || !T.Triangle.getBarycoord(hit, vertices[a], vertices[b], vertices[c], weights)) continue;
      distance = next;
      // The light runs along the original skin coordinates.
      spot = weights.x * coords[3 * a] + weights.y * coords[3 * b] + weights.z * coords[3 * c];
    }
    return spot;
  };
}

const swim = `
  attribute float part;
  uniform float time,travel;
  uniform vec2 touch;
  uniform vec4 bends;
  uniform vec3 fins,banking;
  varying vec3 skin,P,N;
  varying vec2 st;
  varying float kind;
  mat2 rotation(float angle){
    float s=sin(angle),c=cos(angle);
    return mat2(c,s,-s,c);
  }
  void joint(inout vec3 p,inout vec3 n,float start,float amplitude){
    float k=smoothstep(start-.73,start+.73,position.x);
    mat2 turn=rotation(k*amplitude);
    p.xy=turn*(p.xy-vec2(start,0.))+vec2(start,0.);
    n.xy=turn*n.xy;
  }
  #ifdef STELLAR
    varying vec3 tint;
    varying float power,glint;
    uniform float pixels,visibility;
  #endif
  void main(){
    vec3 p=position,n=normal;
    if(part>2.5&&part<3.5){
      float side=sign(position.z);
      float shoulder=side<.0?fins.x:fins.y;
      float reach=length(p-vec3(-2.066,-.203,side*.713));
      float span=smoothstep(.25,3.27,reach);
      mat2 sweep=rotation(shoulder*(.52+.48*span)+side*span*span*fins.z);
      p.yz=sweep*(p.yz-vec2(-.16,side*.76))+vec2(-.16,side*.76);
      n.yz=sweep*n.yz;
    }else{
      // The leading edge drives the tail. The thin trailing tips flex
      // behind it on each change of direction.
      if(part>1.5&&part<2.5){
        float tip=smoothstep(.24,2.076,abs(position.z));
        p.y+=tip*fins.z;
        n.yz=rotation(sign(position.z)*.988506*tip*fins.z)*n.yz;
      }
      ${pivots.map((x, i) => `joint(p,n,${x},bends[${i}]);`).join('\n      ')}
    }
    // Roll travels down the spine. The flukes tilt at a separate joint,
    // and pitch against the direction of their sweep.
    float roll=banking.x+.066*sin(p.x*.66-banking.y);
    roll+=smoothstep(.371,4.47,position.x)*banking.z;
    mat2 turn=rotation(roll);
    p.yz=turn*p.yz;
    n.yz=turn*n.yz;
    vec4 world=modelMatrix*vec4(p,1.);
    P=world.xyz; N=normalize(mat3(modelMatrix)*n);
    skin=position;st=uv;kind=part;
    #ifdef STELLAR
      float seed=uv.x;
      float phase=uv.y*103.51;
      float spark=.5+.5*sin(phase+time*(.47+seed*.881)+position.x*.54);
      float contour=pow(1.-min(1.,abs(dot(N,normalize(cameraPosition-P)))),2.74);
      float threshold=travel+.016*position.x+.032*sin(dot(position,vec3(2.3,4.6,1.1)));
      float age=time-touch.y;
      float wave=abs(position.x-touch.x)+.331*position.y;
      float wake=exp(-pow(abs(age*3.121-wave)*.884,2.))*smoothstep(.0,.19,age)*(1.-smoothstep(1.619,3.763,age));
      float gleaming=wake*(.476+.413*step(.713,seed))*(1.-smoothstep(1.,1.2,travel));
      float birth=max(gleaming,smoothstep(1.038+seed*.068,1.183,threshold));
      float loose=smoothstep(1.13+seed*.129,1.348+.11*uv.y,threshold);
      float halo=step(.956,uv.x);
      glint=step(.991,uv.x);
      vec3 other=mix(vec3(.087,.427,1.),vec3(.617,.958,1.),spark);
      tint=mix(other,vec3(1.,.721,.388),step(.796,uv.y)+.279*loose);
      float crawl=sin(3.14159265*loose);
      world.xyz+=birth*(.002+.014*seed*seed+(.022+.247*spark)*halo)*vec3(sin(phase+time*.31),cos(phase),sin(phase-time*.49));
      // The water left by a fluke catches the light for a moment.
      // The whale keeps heading up while the viewer sinks past it.
      world.y+=crawl*.288*cos(phase+time) - loose*(.68+2.21*seed);
      world.x+=loose*(.381+1.532*uv.y);
      tint=mix(tint,vec3(.425,1.,.941),gleaming);
      tint=mix(tint,vec3(.274,.841,1.),loose*.726);
      float finBoost=1.+.63*step(1.5,part);
      power=visibility*finBoost*birth*(.21+.541*spark+.61*contour+.16*halo)*(.72+.33*seed)*(1.-.24*loose);
      power*=1.-smoothstep(1.012,1.173,travel);
      float size=.917+seed*seed*1.41+halo*(2.5+spark*1.86)+glint*8.4;
      if(part>1.5 && part<2.5 && travel>1.002){
        // Two eddies unroll from the moving flukes. Their terminal
        // positions are world coordinates, so a rewind needs no history
        // buffer and a visitor hovering in the dark does not sink.
        float release=smoothstep(1.002+.037*seed,1.123+.018*seed,travel);
        float wake=smoothstep(9.87,12.63,-cameraPosition.y)
          *(1.-smoothstep(17.74,19.67,-cameraPosition.y))*smoothstep(-.13,.071,viewMatrix[1][2]);
        float bank=sign(position.z);
        float u=uv.y;
        float swirl=8.313*u+time*.176+bank*.821;
        float radius=.19+.817*sin(3.14159265*u);
        float scatter=.761+.37*seed;
        vec3 drift=vec3(-1.194+.823*cos(swirl*.749)+bank*radius*scatter,
                        -10.19-10.61*u+.39*sin(swirl*2.),
                        -11.01-12.46*u+bank*.681*sin(swirl));
        float grain=sin(82.79*seed+position.x*7.17);
        float jitter=cos(134.*u+seed*63.7);
        drift+=vec3(.436*grain,.391*jitter,.847*cos(swirl+grain))*scatter;
        drift+=vec3(.108*cos(time*.327+phase),.127*sin(time*.384+phase),.173*grain*jitter);
        world.xyz=mix(world.xyz,drift,release);
        float fleck=.137+.551*pow(spark,3.)+.392*halo;
        tint=mix(tint,mix(vec3(.151,.682,.939),vec3(.764,.584,1.),u*u),release);
        power=max(power,wake*release*fleck*(.35+.65*seed));
        size=mix(size,1.31+1.72*seed+halo*(3.71+spark*2.36),release);
      }
      gl_PointSize=clamp(size*pixels,1.,22.);
    #endif
    gl_Position=projectionMatrix*viewMatrix*world;
  }
`;

const stars = `
 varying vec3 tint;
 varying float power,glint;
 void main(){
    vec2 p=gl_PointCoord*2.-1.;
    float r2=dot(p,p);
    float glow=exp(-r2*4.91)+.138*exp(-r2*1.82);
    float ray=exp(-46.*abs(p.x*p.y)-3.8*sqrt(r2));
    float bright=exp(-r2*52.)+.31*exp(-r2*4.86)+.74*ray;
    gl_FragColor=vec4(tint,power*mix(glow,bright,glint));
 }`;

const markings = `
 varying vec3 skin,P,N;
 varying vec2 st;
 varying float kind;
 uniform float travel,visibility,juvenile;
 uniform vec2 touch;

 // Marks stay attached to the skin. Light from the rippled surface
 // instead moves over it, crossing the back and both long flippers.
 float dapple(vec3 p) {
   vec2 a=p.xz+vec2(.296,.156)*p.y;
   float swell=fbm(a*1.432+time*vec2(.134,.084));
   vec2 q=vec2(a.x*3.51+.998*a.y,a.y*5.51)+1.687*swell;
   vec2 arc=vec2(noise2(q+time*.157),noise2(q*1.48-time*.226));
   float edge=arc.x-.478+.419*(arc.y-.5);
   return (.131+1.197*swell*swell)*(.18+.844*bell(edge*9.45)+.591*bell(edge*22.));
 }

 void main(){
   vec3 eye=normalize(cameraPosition-P);
   vec3 n=normalize(N);
   if(dot(n,eye)<0.)n=-n;
   vec3 sun=normalize(vec3(-.438,.907,.269));
   float distanceToEye=length(cameraPosition-P);
   float side=abs(skin.z);
   vec2 uv=skin.xy+vec2(.373,-.452)*side+.756*juvenile;
   uv.y+=.091*sin(3.21*skin.x+side*1.93);
   float cloud=fbm(uv*2.86);
   float fleck=noise2(uv*27.1+1.56*cloud);
   float grain=noise2(uv*88.83);
   float mottling=.68*cloud+.216*fleck+.104*grain;
   float salt=smoothstep(.618,.833,mottling+.189*(grain-.5));
   // The chalk marks on the chin, shoulder and belly all have
   // irregular edges. Keep the pale chin broken by dark islands.
   float white=0.;
   float shadow=1.;
   float stripe=0.;
   float lip=0.;
   float socket=0.;
   float folds=0.;
   float x=skin.x;
   if(kind<.5){
     float a=abs(st.y-.5)*6.283185;
     float jaw=.056+.156*bell((x+4.21)*1.464)-.219*smoothstep(-3.989,-2.836,x);
     float head=1.-smoothstep(-3.161,-2.826,x);
     float gap=skin.y-jaw;
     float aa=.014+fwidth(skin.y)*.594;
     lip=bell(gap/aa)*head;
     stripe=bell((gap+.036)/(.012+aa))*(1.-smoothstep(-4.1,-3.145,x));
     float border=1.07+.179*sin(1.279*x-.375)+.569*(mottling-.48);
     float apron=1.-smoothstep(border-.071,border+.047,a);
     float apronEnd=1.-smoothstep(-.762,1.64,x+.927*cloud);
     float jawline=1.-smoothstep(-.34,-.114,gap+.121*(cloud-.51));
     white=apron*apronEnd*(.582+.273*jawline)*smoothstep(-5.79,-5.121,x);
     white+=smoothstep(.548,.767,mottling)*bell(2.13*(a-border))*apronEnd*.442;
     white=min(1.,white+.127*juvenile);
     float chest=1.-smoothstep(-1.06,.779,x+.106*cloud);
     float angle=52.*a+.518*sin(x*2.461)+.266*(cloud-.5);
     float ridges=(1.-smoothstep(1.522,4.127,fwidth(angle)))*chest;
     float fold=pow(max(0.,.5+.5*cos(angle)),3.34);
     float chin=smoothstep(.112,.316,jaw-skin.y);
     folds=fold*ridges*chin;
     stripe+=.34*pow(max(0.,.5+.5*cos(angle-1.63)),2.9)*ridges*chin;
     shadow*=1.-.193*bell(length((skin.xy-vec2(-1.979,-.319))*vec2(1.73,3.131)));
     vec2 eyelid=skin.xy-vec2(-2.733,-.117);
     eyelid.y+=.116*eyelid.x;
     socket=bell(length(eyelid*vec2(6.447,11.13)));
     stripe+=.32*bell((length(eyelid*vec2(9.878,15.7))-1.024)*6.28);
     float blow=bell((abs(skin.z)-.088)*18.333)*bell((x+3.192)*6.83);
     shadow*=1.-.646*blow*step(.465,skin.y);
   }else if(kind>2.5&&kind<3.5){
     float edge=.5+.5*cos(st.y*6.283185);
     float curl=sin(12.249*st.x+side*1.2)*.1+2.08*(mottling-.467);
     float ink=.347-.35*edge+.081*sin(6.13*st.x);
     float camber=smoothstep(.143,.393,st.x+.149*curl);
     white=camber*(1.-smoothstep(.696,.784,ink+mottling));
     white*=1.-smoothstep(.842,1.096,st.x+.137*curl);
     float vein=bell((edge-.237+.13*curl)*6.);
     white+=.279*vein*camber+.075;
     shadow*=.796+.17*smoothstep(.178,.482,st.x);
     shadow*=skin.z<0.?.78:1.;
     vec3 shoulder=normalize(vec3(-.121,-.193,sign(skin.z)));
     n=normalize(mix(shoulder,n,smoothstep(.056,.36,st.x)));
   }else if(kind>1.5&&kind<2.5){
     float field=fbm(skin.xz*4.17+.347*cloud);
     float rim=abs(cos(st.y*6.283185));
     white=smoothstep(.321,.581,field+.24*mottling)*(.18+.82*smoothstep(.095,.497,st.x))*
             (1.-smoothstep(.441,.94,rim+.271*field))*(.368+.472*smoothstep(.0,.73,-n.y));
   }
   vec3 slate=vec3(.021,.052,.091)+vec3(.083,.123,.154)*(.24+1.13*mottling);
   slate+=vec3(.067,.154,.169)*juvenile*.35;
   vec3 pearl=vec3(.709,.892,.864)*(.787+.438*mottling);
   float foldShade=smoothstep(-1.01,-.11,skin.y);
   vec3 pigment=mix(slate,pearl,clamp(white,0.,1.));
   float scars=smoothstep(.848,.961,noise2(vec2(uv.x*2.868,uv.y*66.+6.33*cloud)))*smoothstep(.489,.73,cloud);
   pigment+=vec3(.175,.229,.192)*(salt*.434+.321*scars+.093*grain);
   pigment*=shadow*(1.-(.28+.162*foldShade)*folds)*(1.-.673*socket);
   pigment+=stripe*vec3(.176,.213,.241);
   // Fine scratches run across the flank. A few shallow ring scars
   // and pale flecks follow the chin, with a different pattern on each calf.
   vec2 porcelain=uv*vec2(6.62,8.44)+vec2(.62,.41)*cloud;
   float seed=hash(floor(porcelain));
   vec2 dotCenter=fract(porcelain)-.5+.42*(vec2(seed,hash(floor(porcelain)+33.))- .5);
   float r=length(dotCenter);
   float pin=bell((r-(.073+.159*seed))*26.)*smoothstep(.654,.907,seed)+.207*bell(r*6.621)*step(.692,seed);
   float lead=bell((x+4.472)*.886)*bell((skin.y+.136)*1.786);
   if(kind>2.5&&kind<3.5)lead=.46*(1.-smoothstep(.04,.483,.5+.5*cos(st.y*6.283185)));
   pigment+=vec3(.297,.367,.289)*pin*lead*(1.-.56*juvenile);
   pigment+=vec3(.066,.113,.152)*(mottling-.276)*(.365+.427*side);
   float facing=clamp(dot(n,eye),0.,1.);
   float rim=pow(1.-facing,3.13);
   float key=max(0.,dot(n,sun));
   float upward=smoothstep(-.316,.97,n.y);
   float halfLight=.661+.339*smoothstep(-.54,.96,dot(n,sun));
   float lightGate=P.x+.347*P.y-.11*P.z;
   float bands=fbm(vec2(lightGate*.781+time*.192,.28*P.z+time*.183));
   float wash=.441+bands*.796+.324*bell((lightGate+1.61)*.61);
   float lace=dapple(P);
   float spray=smoothstep(.074,.92,key+.181*upward);
   float gloss=pow(max(0.,dot(n,normalize(sun+eye))),17.);
   vec3 light=vec3(.102,.197,.337)+vec3(.332,.426,.572)*key*wash;
   light+=vec3(.051,.23,.363)*upward;
   light+=vec3(.306,.548,.676)*max(0.,dot(n,normalize(vec3(.251,-.741,.562))));
   vec3 col=pigment*light*halfLight;
   col+=vec3(.06,.219,.291)*(.19+.341*upward)*wash*(1.-.578*white);
   col+=vec3(.146,.476,.491)*gloss*(.531+.619*lace)*wash;
   col+=vec3(.513,.782,1.)*(.041+.711*lace)*spray*(.23+bands);
   col+=vec3(.303,.711,.879)*rim*(.076+.582*upward+.274*key)*(.681+.419*lace);
   float lens=bell((lightGate+2.941+.782*sin(.472*time))*.781);
   float fringe=pow(.5+.5*sin(59.*skin.y+13.*skin.x+6.14*cloud),6.)*smoothstep(.43,.719,fleck);
   col+=vec3(.114,.284,.331)*(.093+.441*lace+.131*fringe)*
          (.59+.41*bands)*(.714*key+.521*upward+.65*lens);
   col+=vec3(.23,.481,.592)*salt*key*(.76+.527*lace);
   float rake=smoothstep(.772,.976,noise2(uv*vec2(16.,429.)+.037*cloud))*clamp(.371+facing,0.,1.);
   float grainLight=(grain-.449)*.021+rake*.041;
   col+=vec3(.941,1.,1.)*grainLight;
   // Light picks out the leading edge of the lifted flipper and
   // follows the shoulder. The far fin stays in the shade of the body.
   if(kind>2.5&&kind<3.5) {
     float blade=smoothstep(.164,.462,st.x)*(1.-smoothstep(.914,1.,st.x));
     float foil=.5+.5*cos(st.y*6.283185);
     float edge=bell(foil*12.);
     col+=vec3(.134,.219,.256)*(.211+.583*edge+.317*lace)*blade;
     col*=skin.z<0.?.631:1.;
   }
   float pool=bell((lightGate+5.211+.713*sin(.34*time))*.703);
   col+=vec3(.306,.683,.768)*pool*(.24+lace+.126*grain)*(.091+1.088*key)*(.42+.61*upward);
   col*=1.-.864*lip;
   // The eye catches a small image of the surface under the lid.
   if(kind>3.5){
     vec2 q=(skin.xy-vec2(-2.733,-.117))*vec2(10.72,17.);
     float iris=bell((length(q)-.514)*7.82);
     col=vec3(.003,.019,.031)+vec3(.264,.171,.084)*iris*(.367-.227*q.y);
     col+=vec3(.074,.225,.334)*smoothstep(-.079,.74,q.y);
     col+=vec3(.676,.931,.998)*bell(length(q-vec2(-.317,.217))*4.939);
     col+=vec3(.167,.467,.512)*bell(length(q-vec2(.319,-.266))*9.016);
   }
   float age=time-touch.y;
   float surge=abs(x-touch.x)+.331*skin.y-3.121*age;
   float wake=bell(surge*.89)*smoothstep(.0,.19,age)*(1.-smoothstep(1.619,3.763,age));
   col+=vec3(.054,.409,.476)*wake*(.207+.793*fleck*fleck);
   col/=1.+.512*max(0.,col.z-.569)+.277*max(0.,col.y-.577);
   float fog=.023+.739*smoothstep(6.54,22.961,distanceToEye);
   float skylight=smoothstep(-12.1,-6.4,P.y);
   vec3 haze=mix(vec3(.006,.059,.15),vec3(.006,.281,.445),skylight);
   col=mix(col,haze,fog);
   gl_FragColor=vec4(col+.012*(hash(gl_FragCoord.xy)-.5),visibility);
 }
`;

export function blueWhale(scene: T.Scene, time: T.IUniform<number>, travel: T.IUniform<number>, waterMath: string) {
  const touch = { value: new T.Vector2(0, -100) };
  const bends = { value: new T.Vector4() },
    fins = { value: new T.Vector3() },
    banking = { value: new T.Vector3() };
  const uniforms = {
    juvenile: { value: 0 },
    time,
    travel,
    touch,
    bends,
    fins,
    banking,
    visibility: { value: 0 },
    pixels: { value: 1 },
  };
  const body = animal();
  const whale = new T.Mesh(
    body,
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      side: T.DoubleSide,
      vertexShader: swim,
      fragmentShader: waterMath + markings,
    }),
  );
  whale.name = 'blue-whale';
  whale.frustumCulled = false;
  whale.renderOrder = -6;
  // A calf follows in the shelter of the far shoulder, surfacing
  // after the adult. Its shorter stroke runs on its own phase.
  const younger = {
    ...uniforms,
    juvenile: { value: 1 },
    touch: { value: new T.Vector2(0, -100) },
    bends: { value: new T.Vector4() },
    fins: { value: new T.Vector3() },
    banking: { value: new T.Vector3() },
    visibility: { value: 0 },
  };
  const calf = new T.Mesh(
    animal(true),
    new T.ShaderMaterial({
      uniforms: younger,
      transparent: true,
      side: T.DoubleSide,
      vertexShader: swim,
      fragmentShader: waterMath + markings,
    }),
  );
  calf.name = 'trailing-calf';
  calf.frustumCulled = false;
  calf.renderOrder = -7;
  scene.add(calf);
  const { spots, flukes } = constellation(body, 20100);
  const sparks = new T.Points(
    spots,
    new T.ShaderMaterial({
      uniforms,
      defines: { STELLAR: 1 },
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: T.AdditiveBlending,
      vertexShader: swim,
      fragmentShader: stars,
    }),
  );
  sparks.frustumCulled = false;
  sparks.name = 'fluke-wake';
  sparks.renderOrder = -5;
  sparks.onBeforeRender = (renderer) => {
    const { width, height } = renderer.domElement;
    const weight = T.MathUtils.smoothstep(width / height, 0.47, 1.28);
    uniforms.pixels.value = T.MathUtils.clamp(height / 774, 0.74, 1.88) * (0.695 + 0.305 * weight);
  };
  const pod = new T.Group();
  pod.add(whale, sparks);
  scene.add(pod);
  const ray = new T.Raycaster();
  const inverse = new T.Matrix4();
  // The calf swims a little higher and farther away. Keep the nearer
  // animal first and fit each touch surface to its own stroke.
  function pick(body: T.Mesh, pose: typeof uniforms, calf: boolean) {
    let contact: ReturnType<typeof contactSurface> | undefined;
    const bounds = new T.Sphere(new T.Vector3(), 6.86);
    return (pointer: T.Vector2, camera: T.PerspectiveCamera) => {
      if (!body.visible || pose.visibility.value < 0.12) return;
      ray.setFromCamera(pointer, camera);
      body.updateWorldMatrix(true, false);
      ray.ray.applyMatrix4(inverse.copy(body.matrixWorld).invert());
      if (!ray.ray.intersectsSphere(bounds)) return;
      contact ??= contactSurface(calf);
      const hit = contact(ray.ray, pose.bends.value, pose.fins.value, pose.banking.value);
      if (hit !== undefined) pose.touch.value.set(hit, time.value);
      return hit;
    };
  }
  const adultHit = pick(whale, uniforms, false);
  const calfHit = pick(calf, younger, true);
  function mark(parent: T.Object3D, index: number): SceneMarker {
    const anchor = new T.Object3D();
    anchor.position.set(index ? 0.38 : 0.59, 0.06, 0.65);
    parent.add(anchor);
    return { anchor, size: 0.24, presence: 0, pick: { kind: 'group', index } };
  }
  const markers = [mark(whale, 0), mark(calf, 1)];
  function press(pointer: T.Vector2, camera: T.PerspectiveCamera) {
    if (travel.value < 0.49 || travel.value > 1.126) return;
    if (adultHit(pointer, camera) !== undefined) return markers[0].pick;
    if (calfHit(pointer, camera) !== undefined) return markers[1].pick;
  }
  function glide(distance: number, aspect: number, pan: number, exit: number, total: number) {
    const walk = travel.value;
    const slim = 1 - T.MathUtils.smoothstep(aspect, 0.43, 1.32);
    const pulse = time.value * 0.393;
    const run = T.MathUtils.smootherstep(walk, 0.402, 0.976);
    const passing = exit;
    const age = time.value - touch.value.y;
    const lean = Math.sin(Math.PI * T.MathUtils.smoothstep(age, 0, 2.96));
    // Leave the fluke room to flex at the furthest reach of its
    // stroke. A phone tracks the shoulder sooner during the approach.
    const size = Math.min(0.952, aspect * 0.617 + (0.17 + 0.019 * run) * slim, aspect * 1.04) * (1 - 0.173 * exit);
    const approach = 1 - T.MathUtils.smootherstep(walk, 0.482, 0.965);
    // Depth eases as the swimmer clears the shelf. Keep the pod
    // travelling across the channel while the lens changes pitch.
    const stride = T.MathUtils.smootherstep(walk, 0.451, 1.134);
    const crossing =
      T.MathUtils.smootherstep(distance, 0.482, 0.567) * (1 - T.MathUtils.smootherstep(distance, 0.632, 0.701));
    const passage =
      (10.25 - 3.96 * slim) * (1 - stride) +
      (1.553 - 0.18 * slim) * (1 - run) -
      1.133 * stride -
      passing * (7.14 - 2.31 * slim);
    const traverse = (0.5885 - distance) * (68.28 - 22.24 * slim) - 0.216 * slim;
    const visibility = T.MathUtils.smoothstep(walk, 0.395, 0.635) * (1 - T.MathUtils.smoothstep(passing, 0.64, 1));
    whale.visible = total > 0 && visibility > 0.001;
    uniforms.visibility.value = visibility;
    if (whale.visible) {
      const beat =
        time.value * 0.869 + travel.value * 3.46 + 0.761 * Math.sin(Math.PI * T.MathUtils.smoothstep(age, 0, 2.957));
      bends.value.set(
        -0.234 * Math.sin(beat - 1.027),
        0.044 + 0.147 * Math.sin(beat - 1.47),
        -0.018 + 0.132 * Math.sin(beat - 0.816),
        -0.061 + 0.068 * Math.sin(beat),
      );
      fins.value.set(
        0.225 - 0.111 * Math.sin(beat * 0.59 - 0.38),
        0.015 + 0.163 * Math.sin(beat * 0.595 + 0.38),
        0.087 * Math.sin(beat - 2.893),
      );
      banking.value.set(0.066 * Math.sin(beat * 0.478), beat * 0.592, 0.907 + 0.097 * Math.cos(0.36 * beat + 0.37));
    }
    sparks.visible =
      total > 0 &&
      (travel.value > 1.002 || (whale.visible && (travel.value > 0.789 || time.value - touch.value.y < 3.79)));
    spots.setDrawRange(0, whale.visible ? Infinity : flukes);
    pod.scale.setScalar(size);
    pod.position.set(
      (T.MathUtils.lerp(passage, traverse, crossing) + (0.201 - 0.044 * slim) * Math.cos(pulse * 0.83)) * size +
        pan * (0.142 + 0.197 * slim),
      -9.69 + 0.87 * run + 0.146 * Math.sin(pulse) - 0.178 * slim + passing * 1.134 + 0.162 * lean,
      -18.934 + 7.392 * run - 1.562 * slim - 1.371 * passing - 2.83 * approach,
    );
    pod.rotation.set(
      -0.232 + 0.08 * Math.sin(0.89 * pulse + 1.281) + 0.129 * lean + 0.125 * passing,
      0.731 +
        0.053 * slim +
        0.061 * Math.sin(pulse * 0.381) +
        0.076 * lean +
        0.349 * approach -
        0.353 * T.MathUtils.smootherstep(distance, 0.539, 0.648),
      -0.092 - 0.616 * slim + 0.04 * Math.cos(0.74 * pulse) - 0.218 * T.MathUtils.smootherstep(distance, 0.541, 0.696),
      'ZYX',
    );
    younger.visibility.value =
      T.MathUtils.smootherstep(walk, 0.487, 0.722) * (1 - T.MathUtils.smoothstep(exit, 0.82, 1));
    calf.visible = total > 1 && younger.visibility.value > 0.001;
    markers[0].presence = whale.visible ? visibility : 0;
    markers[1].presence = calf.visible ? younger.visibility.value : 0;
    if (calf.visible) {
      const answer = Math.sin(Math.PI * T.MathUtils.smoothstep(time.value - younger.touch.value.y, 0, 2.661));
      const stroke = time.value * 1.489 + walk * 4.26 + 0.532 * answer;
      const rise = T.MathUtils.smootherstep(distance, 0.495, 0.566);
      const settle = T.MathUtils.smootherstep(distance, 0.571, 0.632);
      const arc = T.MathUtils.smootherstep(distance, 0.604, 0.694);
      younger.bends.value.set(
        -0.246 * Math.sin(stroke - 0.929),
        0.223 * Math.sin(stroke - 1.26),
        0.147 * Math.sin(stroke - 0.613),
        0.089 * Math.sin(stroke),
      );
      younger.fins.value.set(
        -0.211 + 0.187 * Math.sin(stroke * 0.737),
        0.211 - 0.187 * Math.sin(stroke * 0.74),
        0.121 * Math.sin(stroke - 3),
      );
      younger.banking.value.set(
        0.174 * Math.sin(stroke * 0.467),
        stroke * 0.698,
        0.646 + 0.156 * Math.cos(stroke * 0.556),
      );
      // Follow the far shoulder. As the calf rises into the light
      // it overtakes the mother, slows and turns back toward her.
      calf.position.set(
        pod.position.x + (1.221 - 1.697 * rise + 0.717 * settle + 2.218 * arc + 0.236 * Math.cos(pulse)) * size,
        pod.position.y +
          (0.378 + 2.811 * rise - 0.193 * settle + 0.152 * Math.sin(stroke * 0.422)) * (1 - 0.371 * slim) -
          0.384 * arc,
        pod.position.z - 3.156 + 0.613 * rise - 1.463 * arc,
      );
      calf.scale.set(0.418 * size, 0.448 * size, 0.431 * size);
      calf.rotation.set(
        -0.171 + 0.144 * Math.cos(pulse) + 0.24 * settle + 0.237 * answer,
        0.79 - 0.349 * rise + 0.317 * settle + 0.097 * slim,
        -0.521 + 0.524 * rise + 0.146 * settle - 0.424 * arc + 0.057 * Math.sin(pulse * 0.651),
        'ZYX',
      );
    }
  }
  return {
    position: pod.position,
    markers,
    press,
    glide,
    shoulder(out: T.Vector3, slim: number) {
      return out
        .set(-0.557 + 0.279 * slim, 0.265, 0.047)
        .applyQuaternion(pod.quaternion)
        .multiplyScalar(pod.scale.x)
        .add(pod.position);
    },
  };
}
