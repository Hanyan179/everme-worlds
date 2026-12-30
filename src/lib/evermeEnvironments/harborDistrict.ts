// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { random } from './landscapes/common';
import type { BuildPart } from './terrace';
import type { XYZ } from './roomGeometry';

// The railway runs past a belt of gardens before reaching the first
// dwellings. The boulevard and the waterfront share the station's datum.
const ground = -0.338;
const step = 16.8;
const laneWidth = 4.28;
const slate: XYZ = [0.091, 0.12, 0.143];
const stucco: XYZ = [0.467, 0.433, 0.384];
const bronze: XYZ = [0.297, 0.186, 0.098];
const parapet: XYZ = [0.142, 0.146, 0.163];
const street: XYZ = [0.023, 0.031, 0.049];
const glass: XYZ = [0.058, 0.119, 0.151];

export function* coastalDistrict(add: BuildPart) {
  const r = random(53884);
  // One small height field shades the streets and neighbouring facades.
  // It is never re-rendered during a visit. Each texel covers half a metre.
  const heights = new Uint8Array(256 * 256);
  function footprint(x: number, z: number, width: number, depth: number, h: number) {
    const i0 = Math.max(0, Math.round(2 * (x + 142) - width)),
      i1 = Math.min(256, Math.round(2 * (x + 142) + width));
    const j0 = Math.max(0, Math.round(2 * (z + 69) - depth)),
      j1 = Math.min(256, Math.round(2 * (z + 69) + depth));
    for (let j = j0; j < j1; j++)
      for (let i = i0; i < i1; i++) {
        const k = j * 256 + i;
        heights[k] = Math.min(255, Math.max(heights[k], Math.round(4 * h)));
      }
  }
  const block = (x: number, z: number, w: number, d: number, storeys: number, plinth: number, tone: XYZ) => {
    const tier = 2.78,
      h = tier * storeys,
      top = plinth + h;
    footprint(x, z, w, d, top);
    add(x, plinth + 0.5 * h, z, w, h, d, tone, 1);
    add(x, top + 0.071, z, w + 0.076, 0.179, d + 0.076, tone === stucco ? parapet : slate);
    if (storeys > 1) {
      for (const end of [-1, 1]) {
        add(x + end * (w * 0.5 - 0.071), top + 0.267, z, 0.143, 0.234, d, parapet);
        add(x, top + 0.267, z + end * (d * 0.5 - 0.071), w, 0.234, 0.143, parapet);
      }
    }
    return top + 0.16;
  };
  function house(x: number, z: number, w: number, d: number, levels: number, style: number) {
    const low = levels < 5;
    const plaster = style < 0.277 ? stucco : style < 0.459 ? bronze : style < 0.63 ? slate : glass;
    // Open terraces on the bayside, thinner lantern floors at the crest.
    const skirt = levels > 6 && style < 0.75 ? 2 : 0;
    let floor = ground;
    if (skirt) floor = block(x, z, w, d, skirt, floor, slate);
    const a = w * (skirt ? 0.796 : 1),
      b = d * (skirt ? 0.87 : 1);
    const topFloors = levels > 9 ? 2 : levels > 1 && style < 0.427 ? 1 : 0;
    let roof = block(x, z, a, b, levels - skirt - topFloors, floor, plaster);
    if (topFloors) {
      roof = block(x - a * 0.082, z - b * 0.097, a * 0.691, b * 0.648, topFloors, roof, style < 0.44 ? stucco : glass);
    }
    if (style < 0.395) {
      for (let k = 1; k <= levels - skirt - topFloors; k++) {
        const y = floor + k * 2.78 - 0.09;
        add(x + 0.021 * a, y, z + b * 0.519, a * 0.921, 0.163, 0.639, stucco);
        add(x + a * 0.508, y, z - 0.04 * b, 0.617, 0.16, b * 0.818, stucco);
        if (!low && k % 4 === 0)
          add(x + 0.16 * a, y + 0.031, z + b * 0.519 + 0.339, a * 0.548, 0.058, 0.047, [0.76, 0.376, 0.129], 2);
      }
    } else if (style > 0.71) {
      for (let i = -2; i <= 2; i++) {
        add(
          x + 0.503 * a,
          (floor + roof) * 0.5,
          z + i * 0.197 * b,
          0.128,
          roof - floor,
          0.17,
          style > 0.82 ? bronze : parapet,
        );
        add(
          x + 0.197 * i * a,
          (floor + roof) * 0.5,
          z + 0.503 * b,
          0.17,
          roof - floor,
          0.128,
          style > 0.82 ? bronze : parapet,
        );
      }
    }
    if (low && style < 0.509) {
      // Pergola and thin, recessed skylights above the garden apartments.
      const run = a * 0.542;
      add(x - 0.073 * a, roof + 0.126, z - 0.093 * b, run, 0.237, 0.34 * b, glass);
      for (let k = 0; k <= 6; k++)
        add(x - 0.073 * a + run * (k / 6 - 0.5), roof + 0.253, z - 0.093 * b, 0.077, 0.079, 0.34 * b, bronze);
      return;
    }
    const width = (0.149 + 0.146 * style) * w;
    add(x - 0.129 * w, roof + 0.579, z - 0.076 * d, width, 1.16, 0.256 * d, slate);
    add(x - 0.129 * w, roof + 1.182, z - 0.076 * d, width + 0.099, 0.078, 0.256 * d + 0.099, parapet);
    const units = low ? 1 : style > 0.79 ? 2 : 3;
    for (let j = 0; j < units; j++)
      add(x + 0.138 * a, roof + 0.207, z - 0.183 * b + j * 0.114 * d, 0.836, 0.425, 0.776, slate);
    if (levels > 8 && style > 0.59) {
      add(x - 0.129 * w, roof + 2.527, z - 0.076 * d, 0.078, 3.1, 0.078, parapet);
      add(x - 0.129 * w, roof + 4.093, z - 0.076 * d, 0.137, 0.141, 0.137, [1.96, 0.061, 0.009], 2);
    }
  }
  for (let lane = 0; lane < 7; lane++) {
    yield;
    const x = -32.45 - step * lane;
    const length = lane === 0 ? 4 : lane < 3 ? 5 : 6;
    const front = lane === 0 ? 11.09 : lane === 1 ? 19.73 : lane < 3 ? 24.16 : lane === 3 ? 29.14 : 36.21;
    const span = step * length;
    const center = front - (span - step) * 0.5;
    const avenue = x + step * 0.5;
    add(x, ground - 0.493, center, step, 0.961, span, slate);
    add(avenue, ground + 0.018, center, laneWidth, 0.04, span, street, 6);
    for (const side of [-1, 1]) {
      add(avenue + side * 2.34, ground + 0.052, center, 0.39, 0.096, span, parapet);
      for (let k = 0; k < length; k++) {
        const z = front - step * k - 4.6;
        add(avenue + side * 2.391, 1.219, z, 0.067, 3.15, 0.067, slate);
        add(avenue + side * 2.14, 2.785, z, 0.64, 0.076, 0.123, parapet);
        add(avenue + side * 1.896, 2.731, z, 0.262, 0.05, 0.122, [1.39, 0.789, 0.307], 2);
      }
    }
    for (let row = 0; row < length; row++) {
      const z = front - step * row;
      add(x, ground + 0.009, z + step * 0.5, step - laneWidth, 0.041, laneWidth, street, 6);
      const core = Math.exp(-(((x + 69) / 34) ** 2 + ((z + 15) / 39) ** 2));
      const tall = 1.6 + core * (2.38 + 8.39 * r() ** 1.82) + r() * 2.93;
      const levels = lane === 0 ? 2 + Math.floor(2 * r()) : Math.floor(tall);
      const width = 8.732 + 2.421 * r(),
        depth = 8.14 + 2.681 * r();
      const shift = lane === 0 ? 0.32 : 0.51;
      const style = r();
      const greenway = (lane === 0 && row === 1) || (lane === 1 && row === 0) || (lane === 2 && row === 2);
      if (!greenway) house(x + (r() - 0.5) * shift, z + 0.867 * (r() - 0.5), width, depth, levels, style);
    }
  }
  const map = new T.DataTexture(heights, 256, 256, T.RedFormat);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export const districtLight = `
uniform sampler2D blocks;
float roofs(vec2 p){return texture2D(blocks,(p+vec2(142.,69.))/128.).r*63.75;}
float streetLight(vec3 at,vec3 n){
  vec3 origin=at+n*.79;
  float shade=0.;
  vec2 delta=vec2(.67,-.742);
  // Test the stepped skyline along the rising sun. Filtering the edge
  // keeps the shadow soft at the resolution of the distant street.
  for(int i=0;i<5;i++){
    float reach=2.+6.85*float(i);
    float h=roofs(origin.xz+delta*reach)-origin.y-reach*(.086+.407*day);
    shade=max(shade,smoothstep(-1.54,2.86,h)*exp(-.028*reach));
  }
  return (1.-.731*shade)*(.57+.43*smoothstep(.0,7.41,origin.y));
}
vec3 development(vec3 n,vec3 walls,float r){
  vec3 eye=normalize(cameraPosition-P);
  vec3 sky=reflect(-eye,n);
  float along=abs(n.x)>.5?local.z:local.x;
  float width=abs(n.x)>.5?extent.z:extent.x;
  vec2 bays=vec2(max(2.,floor(width/(1.23+.382*seed))),max(1.,floor(extent.y/2.78+.5)));
  vec2 window=(vec2(along/width,local.y/extent.y)+.5)*bays;
  vec2 ij=floor(window);
  float unitHash=evHash21(ij+seed*68.421);
  float floorShade=evHash21(vec2(ij.y,seed*31.451));
  float occupied=smoothstep(.585,.965,.673*unitHash+.313*floorShade+.083*seed);
  float glazed=smoothstep(.048,.149,walls.b-walls.r);
  float row=striped(window.y,.248+.033*seed+.156*glazed);
  float glass=striped(window.x,.284+.049*seed+.097*glazed)*row;
  float stile=striped(window.x,.026+.028*seed);
  float ledge=striped(window.y+.302,.029);
  float venetian=1.-smoothstep(.476,.652,fract(window.y)+.031-.31*unitHash);
  float curtain=.72+.28*smoothstep(.08,.35,fract(window.x+unitHash));
  float height=smoothstep(-1.,19.,P.y);
  float shade=streetLight(P,n);
  float sunrise=smoothstep(.022,.544,day);
  float noon=smoothstep(.25,.826,day);
  vec3 fog=mix(vec3(.039,.049,.106),mix(vec3(.852,.419,.224),vec3(.491,.661,.839),noon),sunrise);
  float direct=max(.0,dot(n,normalize(vec3(.387,.24+.217*day,-.968))));
  float ambient=(.018+.057*height+.072*direct)+day*(.37+.704*direct);
  vec3 w=walls*ambient*shade*(.612+.382*floorShade);
  w+=vec3(.012,.018,.036);
  float plane=evNoise2(P.xz*.21+sky.xy*4.);
  float fleck=evHash21(vec2(ij.x,seed*21.77));
  vec3 skyColor=mix(vec3(.023,.039,.081),mix(vec3(.537,.298,.237),vec3(.247,.481,.673),noon),sunrise);
  float high=smoothstep(-.237,.184,sky.y+.12*height+.137*(plane-.5));
  float cloud=evNoise2(sky.xy*vec2(3.7,11.)+vec2(.033*clock,0.));
  float azimuth=dot(sky.xz,normalize(vec2(-.286+1.076*day,-1.)));
  vec3 mirror=skyColor*(.21+.69*high)*(.61+.347*fleck+.343*cloud)*(.57+.439*shade);
  mirror+=vec3(1.66,.763,.282)*pow(max(.0,azimuth),71.)*sunrise*(.33+.67*cloud);
  vec3 room=mix(vec3(1.17,.497,.184),vec3(.333,.636,.992),smoothstep(.56,.83,fleck*seed));
  vec3 lamp=room*occupied*curtain*(.136+.41*venetian)*(1.-smoothstep(.065,.461,day))*(.092+.367*unitHash*unitHash);
  vec3 pane=mirror*(.316+.447*seed+.13*glazed)+lamp;
  pane*=1.-.463*stile-.156*venetian;
  pane+=.072*lamp*striped(window.y+.131,.071);
  float header=striped(window.y+.335,.053);
  w*=1.-.216*header;
  w=mix(w,pane,glass);
  w+=vec3(.114,.079,.044)*header*day*shade;
  w+=vec3(.059,.04,.026)*ledge*(.266+day)*shade;
  float haze=smoothstep(18.,181.,r)*(.327+.234*day);
  return mix(w,fog,haze);
}
vec3 boulevard(){
  vec2 at=extent.x>extent.z?local.zx:local.xz;
  float y=at.y;
  float middle=exp(-abs(at.x)*28.)*step(.422,fract(y*.286));
  float line=exp(-abs(abs(at.x)-1.946)*25.);
  float spill=pow(.5+.5*cos((y+.61)*.374),6.)*smoothstep(0.,2.09,abs(at.x));
  vec3 pavement=vec3(.025,.032,.048)*(.833+.27*evNoise2(P.xz*4.));
  pavement+=vec3(.494,.397,.241)*(.42*middle+.16*line);
  pavement+=vec3(.391,.206,.093)*spill*(1.-day);
  return pavement*(.43+.728*streetLight(P,vec3(0.,1.,0.)));
}
`;
