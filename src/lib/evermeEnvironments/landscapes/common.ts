import { grid, addTerrain, type Grid } from './terrain';
import * as T from 'three';
import { GLSL_NOISE, hash1 } from '@/lib/evermeEnvironments/climate';

import type { seasonalLens } from './seasonalLens';
import type { MotionFrame, SceneTarget } from '@/scenes/ensemble';
import type { SceneRing, SceneView, ScenePick } from '@/scenes/scene';
export { disposeScene } from '@/scenes/scene';
export type Frame = MotionFrame;
export interface Place {
  scene: T.Scene;
  anchor?: T.Object3D;
  guide?: T.Object3D;
  lens?: ReturnType<typeof seasonalLens>;
  voyager?: T.Object3D;
  /** The same physical hull remains visible on either side of the water. */
  hull?: T.Object3D;
  alignOrbit?: (target: T.Object3D, lens: T.PerspectiveCamera, progress: number) => void;
  ring?: SceneRing;
  /** The sky reflected by ice, or the current revealed as it melts. Cleared after each draw. */
  skyReflection?: T.IUniform<T.Texture | null>;
  windowView?: T.IUniform<T.Texture | null>;
  targets?: readonly SceneTarget[];
  readonly markers?: SceneView['markers'];
  camera: T.PerspectiveCamera;
  update: (f: Frame) => void;
  press?: (pointer: T.Vector2) => void | ScenePick | 'dive';
  readonly companion?: SceneView['companion'];
  drag?: (dx: number, dy: number) => void;
  aim?: (id: string) => void;
  hotspots?: () => { x: number; y: number; id: string }[];
  linear?: boolean;
  /** The home composer can provide the same developed frame on both
   * sides of the doorway, including its HDR glow and color transform. */
  finishRoom?: () => T.Texture;
  dispose: () => void;
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}
// Reuse the project's lattice. Adjacent terrain vertices share their noise samples.
const lattice = Float32Array.from({ length: 65536 }, (_, i) => hash1(i - 32768));
export function noise(x: number, y: number, octaves = 4) {
  let v = 0,
    w = 0.52;
  for (let i = 0; i < octaves; i++) {
    const ix = Math.floor(x),
      iy = Math.floor(y),
      k = 32768 + ix + 57 * iy;
    const u = x - ix,
      t = y - iy,
      fx = u * u * (3 - 2 * u),
      fy = t * t * (3 - 2 * t);
    const a = lattice[k & 65535],
      b = lattice[(k + 1) & 65535],
      c = lattice[(k + 57) & 65535],
      d = lattice[(k + 58) & 65535];
    v += w * (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy);
    x *= 2.04;
    y *= 2.04;
    w *= 0.48;
  }
  return v;
}
export const clamp = (t: number) => Math.max(0, Math.min(1, t));
export const smooth = (lo: number, hi: number, n: number) => {
  const t = clamp((n - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
export const gl =
  GLSL_NOISE +
  `
  uniform float time;
  float grain() {return evHash21(gl_FragCoord.xy)-.5;}
  float sq(float v){return v*v;}
  float bell(float t){return exp(-t*t);}
  float haze(float d,float k){return 1.-exp(-max(d-4.,0.)*k);}
`;
// Water, distant terrain and orbit markings only need local position.
export const positionVS = `
  varying vec3 P;
  void main(){
    P=position;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
  }`;
export const surfaceVS = `
  varying vec3 P,N;
  void main(){
    P=position;N=normal;
    gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  }`;
export function field(
  scene: T.Scene,
  mat: T.Material,
  wide: number,
  near: number,
  far: number,
  cols: number,
  rows: number,
  at: (x: number, z: number) => number,
) {
  return addTerrain(scene, mat, grid(wide, near, far, cols, rows, at));
}
/** Match the actual triangles, rather than evaluating finer noise between mesh vertices. */
export function terrainHeight(geometry: T.PlaneGeometry, x: number, z: number): number {
  const pos = geometry.attributes.position;
  const cols = geometry.parameters.widthSegments;
  const rows = geometry.parameters.heightSegments;
  const stride = cols + 1;
  const u = Math.max(0, Math.min(cols - 0.00001, ((x - pos.getX(0)) * cols) / geometry.parameters.width));
  const v = Math.max(0, Math.min(rows - 0.00001, ((z - pos.getZ(0)) * rows) / geometry.parameters.height));
  const col = Math.floor(u),
    row = Math.floor(v);
  const i = row * stride + col;
  const tx = (x - pos.getX(i)) / (pos.getX(i + 1) - pos.getX(i));
  const tz = (z - pos.getZ(i)) / (pos.getZ(i + stride) - pos.getZ(i));
  const a = pos.getY(i),
    b = pos.getY(i + stride),
    c = pos.getY(i + stride + 1),
    d = pos.getY(i + 1);
  return tx + tz <= 1 ? a + tx * (d - a) + tz * (b - a) : c + (1 - tx) * (b - c) + (1 - tz) * (d - c);
}

export function sky(scene: T.Scene, time: T.IUniform<number>, code: string, dusk: T.IUniform<number> = { value: 0 }) {
  const mat = new T.ShaderMaterial({
    uniforms: { time, dusk },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: `varying vec3 D;
    void main(){ D=position; gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); }`,
    fragmentShader:
      gl +
      `
      varying vec3 D;
      float stars(vec2 uv, float cells,float amp) {
        vec2 grid=uv*cells;vec2 p=floor(grid);float t=evHash21(p);
        vec2 r=fract(grid)-.18-.64*vec2(evHash21(p+13.1),evHash21(p+87.5));
        float k=dot(r,r);
        return smoothstep(.92,.996,t)*amp*(exp(-k*115.)+.057*exp(-k*12.))*(.86+.14*sin(time*1.7+817.*t));
      }
    ` +
      code +
      `
    void main(){
      vec3 d=normalize(D);
      vec2 uv=d.xy/max(-d.z,.15);
      gl_FragColor=vec4(paintSky(d,uv)+grain()*.012,1.);
    }`,
  });
  const sphere = new T.Mesh(new T.SphereGeometry(250, 48, 32), mat);
  sphere.frustumCulled = false;
  sphere.renderOrder = -20;
  scene.add(sphere);
  return mat;
}

// Carve adjoining faces from off-centre summits. Radial folds meet along a sharp ridge,
// then settle into shared moraine and a gentler, tree-covered lower shelf.
const summits = [
  [
    [-88, -138, 31, 39, 38],
    [-51, -147, 29, 37, 37],
    [-24, -139, 23, 22, 34],
    [19, -136, 26, 28, 29],
    [52, -154, 31, 43, 32],
    [92, -139, 35, 39, 34],
  ],
  [
    [-57, -92, 17, 23, 17],
    [-31, -101, 20, 24, 28],
    [-18, -94, 17, 16, 19],
    [-7, -97, 26.4, 25, 22],
    [5, -94, 15.8, 18, 19],
    [23, -92, 20, 27, 20],
    [35, -97, 21, 17, 18],
    [54, -99, 18, 29, 23],
  ],
];
function highAlps(x: number, z: number, layer: number, edge: number) {
  const warp = noise(x * 0.121 + 4, z * 0.106, 4) - 0.51;
  const thrust = noise(z * 0.104 + 41, x * 0.052, 4) - 0.49;
  const px = x + 3.6 * warp,
    pz = z + 5.7 * thrust;
  let peak = 0;
  for (const [cx, cz, height, w, deep] of summits[layer]) {
    const b = (pz - cz) / deep;
    const a = (px - cx) / w + b * (cx < 0 ? 0.38 : -0.46);
    const facet = Math.max(
      Math.abs(a) * 0.83 + Math.abs(b) * 0.42,
      Math.abs(a) * 0.47 + Math.abs(b) * 0.87,
      Math.abs(b) * 0.94,
    );
    if (facet > 1.42) continue;
    const r = Math.hypot(a, b);
    const sector = Math.atan2(a, b);
    const ridge = Math.abs(Math.sin(5 * sector + r * 1.4 + 0.8 * warp));
    const fold =
      (ridge - 0.32) * Math.min(0.176, r * 0.479) +
      Math.abs(Math.cos(11 * sector + 1.4 * thrust)) * 0.048 * Math.min(1, r * 3);
    peak = Math.max(peak, height * Math.max(0, 1 - facet * 0.81 - fold));
  }
  const t = 1 - Math.abs(noise(px * 0.41, pz * 0.183, 4) * 2 - 1);
  const cracks = (noise(x * 0.85, z * 0.34, 3) - 0.5) * 2.73;
  return -6 + smooth(0, 0.31, edge) * (5.88 + peak + 1.85 * t + 0.68 * cracks + 3.41 * warp);
}

// A real ridge profile with lower, offset spurs in front. Lateral parallax separates the passes.
type TerrainSeason = 'winter' | 'spring' | 'autumn';
export function ranges(scene: T.Scene, season: TerrainSeason, shapes: Grid[], year: T.IUniform<number> = { value: 0 }) {
  const ice = season === 'winter',
    fall = season === 'autumn';
  const material = new T.ShaderMaterial({
    uniforms: { year },
    vertexShader: surfaceVS,
    fragmentShader:
      gl +
      `
    uniform float year;
    varying vec3 P,N;
    void main(){
      vec3 n=normalize(N);
      float detail=evFbm3(P*.72);
      float streaks=evFbm2(vec2(P.x*.78+P.y*.23,P.z*.32)+.8*detail);
      float light=dot(n,normalize(vec3(.83,.37,-.18)))+.27*detail-.125;
      float dist=length(cameraPosition-P);
      float talus=streaks*.13+detail*.14-.13;
      float cliff=smoothstep(.24,.55,n.y+talus-.13*streaks);
      float snow=smoothstep(.12,.36,n.y+.45*detail+.32*streaks-.43+.015*P.y);
      float low=1.-smoothstep(0.,14.,P.y);
      ${
        ice
          ? `
      vec3 facet=normalize(cross(dFdx(P),dFdy(P)));
      vec3 face=normalize(mix(n,facet,.34));
      float rib=evFbm2(vec2(P.x*2.17+P.y*.86,P.z*.89)+streaks*2.);
      float crack=evFbm3(P*vec3(2.84,.73,1.83)+detail);
      float glacial=dot(face,normalize(vec3(.94,.246,-.19)))+(rib-.46)*.36+(crack-.51)*.3;
      float sun=smoothstep(.075,.81,glacial);
      float exposed=face.y+.48*(crack-.47)+.16*(rib-.5)+.085*(streaks-.38);
      float snowPack=smoothstep(.282,.619,exposed+.082*smoothstep(11.,24.,P.y));
      float catchLight=smoothstep(6.,24.,P.y-.16*P.x+(detail-.5)*7.);
      vec3 faceShadow=mix(vec3(.041,.094,.225),vec3(.297,.352,.561),sun*.75+.34*crack);
      vec3 powder=mix(vec3(.22,.362,.597),vec3(.875,.846,.921),sun);
      powder=mix(powder,vec3(1.,.784,.695),catchLight*sun*.99);
      powder+=vec3(.109,.091,.076)*catchLight*sun;
      vec3 col=mix(faceShadow,powder,snowPack)*(.81+.29*detail+.14*rib);
      col=mix(vec3(.095,.163,.31),col,smoothstep(38.,79.,dist)*(.99-.46*low));
      col=mix(col,vec3(.422,.547,.774),.39*smoothstep(87.,160.,dist)+.18*low);
      float firs=evFbm3(P*vec3(4.1,.66,2.97));
      float apron=(1.-smoothstep(52.,82.,dist));
      float fog=bell((P.y+1.7+1.56*evFbm2(P.xz*.18))*.41);
      col+=apron*(vec3(.17,.211,.27)*(.36*detail+.17*firs+fog*.43+.31*streaks));
      col-=apron*.036*smoothstep(.59,.88,firs+talus);
      float day=smoothstep(.148,.659,year);
      float line=smoothstep(2.+20.*year,11.+20.*year,P.y+15.*talus+7.*exposed);
      vec3 sunny=mix(vec3(.099,.227,.266),vec3(.487,.579,.349),.38*sun+.46*detail+.28*glacial);
      sunny=mix(sunny,vec3(.772,.904,.967),line*snowPack);
      sunny=mix(sunny,vec3(.684,.856,.919),smoothstep(29.,139.,dist)*.796);
      col=mix(col,sunny,day);
      col+=vec3(.714,.341,.124)*bell((year-.322)*7.)*(.36+.647*catchLight)*(.412+.728*sun);`
          : fall
            ? `
      vec3 col=mix(vec3(.127,.145,.24),vec3(.42,.275,.34),.42*cliff+talus+.24*light);
      col=mix(col,vec3(.85,.55,.52),.76*smoothstep(26.,175.,dist)+low*.09);
      `
            : `
      vec3 col=mix(vec3(.20,.36,.36),vec3(.53,.64,.335),cliff*.6+talus+.38*light);
      col=mix(col,vec3(.84,.906,.94),.74*smoothstep(23.,163.,dist)+low*.12);
      `
      }
      gl_FragColor=vec4(col+.014*grain(),1.);
    }`,
  });
  shapes.forEach((g, j) => {
    const terrain = addTerrain(scene, material, g);
    if (ice && j === 2) treeline(scene, terrain.geometry);
  });
}

export function ridges(season: TerrainSeason) {
  const ice = season === 'winter',
    fall = season === 'autumn',
    shapes: Grid[] = [];
  for (let j = 0; j < 3; j++) {
    const center = [-146, -93, -52][j];
    const width = [320, 238, 162][j],
      span = [44, 32, 24][j];
    if (ice && j < 2) {
      shapes.push(
        grid(width, center + span, center - span, j === 1 ? 485 : 349, j === 1 ? 124 : 80, (x, z) =>
          highAlps(x, z, j, 1 - Math.abs(z - center) / span),
        ),
      );
      continue;
    }
    shapes.push(
      // At sea these ridges only draw the distant skyline, behind the islands.
      grid(width, center + span, center - span, fall ? 214 : 314, fall ? 34 : 64, (x, z) => {
        const key = x + 78 * j;
        const ridgeZ = center + 6 * Math.sin(x * 0.103 + j) + 9 * (noise(key * 0.058, 1) - 0.5);
        const dz = Math.abs(z - ridgeZ);
        const u = key + Math.sin(z * 0.16) * 1.6;
        const line = 1 - Math.abs(noise(u * 0.074, z * 0.041, 4) * 2 - 1);
        const spurs = 1 - Math.abs(noise(u * 0.21 + 0.12 * z, z * 0.15, 3) * 2 - 1);
        const peak = noise(key * 0.046, j * 13.7, 4);
        const envelope = Math.max(0, 1 - dz / span);
        let h = (j === 0 ? 16 : j === 1 ? 11 : 6) * (0.39 + peak * 0.87 + line * 0.28);
        h += line * 3.6 + spurs * 1.68 + Math.sin(key * 0.082) * 2.3;
        if (j === 1) h *= 0.42 + 0.6 * smooth(0, 35, Math.abs(x + 11));
        if (j === 2) h *= 0.016 + 0.79 * smooth(0, 30, Math.abs(x - 4));
        if (fall) h *= 0.12 + 0.42 * smooth(-30, 32, x);
        return (
          -6 +
          (h + (fall ? 0 : ice ? 1.9 : 4)) * envelope +
          line * 0.45 +
          (j !== 2 ? 1.72 : 0.34) * Math.abs(noise(x * 0.73, z * 0.37) * 2 - 1)
        );
      }),
    );
  }
  return shapes;
}

function treeline(scene: T.Scene, ridge: T.PlaneGeometry) {
  const r = random(172),
    pos = ridge.getAttribute('position');
  const points: number[] = [],
    tufts: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i),
      y = pos.getY(i);
    if (Math.abs(x) > 49 || z < -57 || y < -4.14 || noise(x * 0.18, z * 0.28) < 0.356 || r() > 0.86) continue;
    const h = 0.48 + Math.pow(r(), 1.72) * 1.07;
    const foot = y - 0.16,
      center = x + (r() - 0.5) * 0.22;
    const w = h * (0.21 + r() * 0.147);
    points.push(center - w, foot, z, center + w, foot, z, center, foot + h * 1.18, z);
    const k = r();
    tufts.push(-1, 0, k, 1, 0, k, 0, 1, k);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setAttribute('branch', new T.Float32BufferAttribute(tufts, 3));
  scene.add(
    new T.Mesh(
      geo,
      new T.ShaderMaterial({
        vertexShader: `attribute vec3 branch;varying vec3 q;void main(){
          q=branch;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
        fragmentShader:
          gl +
          `
          varying vec3 q;
          void main(){
            float side=abs(q.x)/max(.016,1.-q.y);
            vec2 twig=vec2(q.x*11.,q.y*17.+abs(q.x)*5.);
            float shape=evNoise2(twig+q.z*94.);
            if(side>shape*.76+.234)discard;
            float cap=evNoise2(twig*2.+15.*q.z);
            float shade=.14+q.z*.32+.14*q.y+.41*cap+.16*q.x;
            vec3 rgb=mix(vec3(.055,.111,.233),vec3(.356,.481,.716),shade);
            gl_FragColor=vec4(rgb,.98);
          }`,
      }),
    ),
  );
}

export function flecks(
  scene: T.Scene,
  time: T.IUniform<number>,
  snow: boolean,
  lamps?: T.IUniform<T.Vector4[]>,
  season: T.IUniform<number> = { value: 0 },
) {
  const r = random(2410),
    n = snow ? 2510 : 130;
  const geo = new T.BufferGeometry();
  const coords = Float32Array.from({ length: n * 3 }, () => r());
  geo.setAttribute('position', new T.BufferAttribute(coords, 3));
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time, season, ...(lamps ? { lamps } : {}) },
    vertexShader: `
    ${lamps ? 'uniform vec4 lamps[8];' : ''}
    uniform float time,season; varying float a;varying float warm;
    void main(){
      vec3 q=position;float seed=q.z*64.;
      vec3 w=${snow ? 'vec3(q.x*18.-9.,fract(q.y-time*(.027+.031*q.z))*11.-2.,q.z*24.-18.)' : 'vec3(q.x*32.-16.,fract(q.y-time*(.022+.019*q.z))*14.-1.,q.z*31.-24.)'};
      warm=0.;
      ${
        lamps
          ? `for(int i=0;i<8;i++){
         vec3 v=w-lamps[i].xyz;
         warm+=lamps[i].w*exp(-dot(v,v)*.79);
       }`
          : ''
      }
      w.x+=sin(seed+.46*time)*.38+sin(q.y*500.+time*.24)*1.3;
      w.z+=.37*sin(seed+time*.37);
      vec4 v=viewMatrix*vec4(w,1.);
      float d=-v.z;
      a=smoothstep(.36,2.,d)*(1.-smoothstep(11.,27.,d))*(.16+.48*fract(q.x*763.));
      a*=1.-smoothstep(.097,.338,season);
      warm*=1.-smoothstep(.097,.338,season);
      gl_PointSize=clamp(${snow ? '(.36+.78*q.x)*26.' : '24.'}/max(.2,d),1.32,11.);
      a*=${snow ? '(.81+.46*fract(seed*23.7))' : '1.'};
      gl_Position=projectionMatrix*v;
    }`,
    fragmentShader: `varying float a;varying float warm;
    void main(){
      vec2 f=gl_PointCoord*2.-1.;
      vec3 tone=mix(${snow ? 'vec3(.905,.951,1.)' : 'vec3(1.,.965,.84)'},vec3(.371,.838,1.),min(1.,warm));
      gl_FragColor=vec4(tone,(a+warm*.14)*(1.-smoothstep(.013,.93,dot(f,f))));
    }`,
  });
  const dots = new T.Points(geo, mat);
  dots.frustumCulled = false;
  scene.add(dots);
  return dots;
}
