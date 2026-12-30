// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { brush, seededRandom, type InkUniforms } from './paper';

// Distances are world units along the river. The high mountains stand on one
// bank, leaving a long white run of water and a gap on the opposite side.
type Peak = [number, number, number, number, number, number];
const ranges: Peak[] = [
  [-16, -78, 53, 14.8, 0.118, 21],
  [16, -69, 43, 9.3, 0.16, 6],
  [-42, -61, 40, 22.3, 0.26, 15],
  [-4.6, -54, 18, 7.05, 0.219, 9],
  [23, -47, 18, 13.6, 0.32, 17],
  [5, -46, 14.8, 6.7, 0.34, 41],
  [-9.4, -40, 12.5, 10.8, 0.38, 14],
  [-21, -33, 11.3, 13.6, 0.46, 33],
  [18.7, -29, 12.4, 8.2, 0.47, 42],
  [20, -21, 10.3, 11.4, 0.62, 26],
  [-12.7, -20, 8.65, 10.84, 0.646, 71],
  [-7.12, -17.4, 3.93, 6.2, 0.61, 22],
  [8.43, -14.7, 5.8, 3.49, 0.55, 38],
  [12.32, -12.6, 5.14, 6.6, 0.71, 15],
  [-13.7, -8.6, 9.6, 3.18, 0.81, 46],
  [-9.77, -6.1, 4.4, 1.48, 0.84, 91],
  [9.31, -5.13, 6.7, 0.98, 0.79, 67],
  [9.64, -1.3, 5.86, 2.16, 0.98, 32],
  [-8.2, 1.23, 5.71, 0.865, 0.94, 58],
  [6.6, 4.15, 4.19, 0.485, 0.96, 73],
];

interface Tree {
  x: number;
  y: number;
  z: number;
  height: number;
  strength: number;
}
const smooth = T.MathUtils.smoothstep;
const sq = (x: number) => x * x;

function buildRidges(trees: Tree[]) {
  const points: number[] = [],
    inks: number[] = [],
    indices: number[] = [];
  for (const [x, z, span, high, density, seed] of ranges) {
    const rand = seededRandom(seed * 1827);
    const across = density < 0.32 ? 78 : 124;
    const down = density < 0.32 ? 11 : 15;
    const shift = points.length / 3;
    const leaning = 0.11 * Math.sin(seed * 0.123);
    const shelf = high < 2 ? 0.22 : 0.393;
    const peninsula = 1 - smooth(high, 1, 4.8);
    for (let i = 0; i <= across; i++) {
      const u = (i / across - 0.5) * 2;
      const stone = u + 0.071 * Math.sin(u * 3.5 + seed);
      const ridge =
        0.055 * Math.sin(15.1 * stone + seed) +
        0.131 * Math.cos(5.2 * stone - seed * 0.79) +
        0.036 * Math.sin(28.83 * u + seed * 4.9);
      const angle = seed + 41 * u;
      const spur =
        0.62 * Math.sin(angle) +
        0.46 * Math.cos(17 * u - seed) +
        0.27 * Math.sin(angle * 2.138) +
        0.13 * Math.cos(115 * u);
      const mass = Math.pow(Math.max(0, 1 - sq(u)), 0.83) * (shelf + (0.96 - shelf) * Math.exp(-4.2 * sq(stone)));
      const top = high * mass * (0.852 + (ridge + 0.045 * spur + 0.023 * rand()) * (1 - 0.38 * peninsula));
      const edge = 0.062 * Math.sin(9.8 * u + seed) + 0.052 * spur;
      const shore = 0.79 + 0.19 * Math.sin(seed + 4 * u);
      for (let j = 0; j <= down; j++) {
        const v = j / down;
        const cut = 0.029 * Math.sin(27 * u + 5 * v + seed);
        const X = x + span * (u + leaning * v * (1 - u * u)) + 0.028 * span * v * Math.sin(12 * u + v * 2.1 + seed);
        const Y = v * top;
        const apron = mass * (1 - v) ** 1.63;
        const Z =
          z +
          Math.min(3, span * 0.32) * (mass * shore * (1 - 1.38 * v) + edge * (1.3 + 0.41 * v) + cut + 0.042 * rand()) +
          apron * (0.24 + 0.64 * peninsula);
        points.push(X, Y, Z);
        inks.push(density, 0.5 + 0.28 * spur + 0.21 * rand(), v, seed);
        if (i && j) {
          const k = shift + i * (down + 1) + j;
          indices.push(k - down - 2, k - 1, k, k - down - 2, k, k - down - 1);
        }
        // Grow the brushy edges from the actual slope, avoiding regular rows.
        if (
          density > 0.414 &&
          i > 0 &&
          i < across &&
          j === down &&
          rand() < 0.218 + 0.176 * Math.sin(15.5 * u + z) + 0.082 * peninsula
        ) {
          const h = T.MathUtils.clamp(
            (0.28 + 0.038 * span) * (0.24 + 0.72 * rand()) * (0.37 + 0.52 * peninsula),
            0.056,
            0.602,
          );
          trees.push({ x: X, y: Y - 0.05 * h, z: Z + 0.026, height: h, strength: density });
        }
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setAttribute('dye', new T.Float32BufferAttribute(inks, 4));
  geo.setIndex(indices);
  return geo;
}

const slopes =
  brush +
  `
  varying vec4 rim;
  varying vec3 world,raw;
  void main(){
    float mirror=step(.0,-world.y);
    float height=abs(world.y);
    float nearLight=rim.x;
    float key=rim.w;
    vec2 xy=raw.xy;
    float ledge=smoothstep(.62,.94,nearLight);
    xy+=ledge*vec2(raw.z*.34,raw.z*.62+rim.z*.42);
    vec2 tilt=vec2(xy.x+.19*xy.y+.22*sin(xy.y*1.37+key),xy.y*.68);
    vec2 broken=tilt+vec2(noise(tilt*.81+key),noise(tilt*1.79-key))*.32;
    float crag=wash(broken*vec2(2.73,1.59)+key);
    float dry=wash(broken*vec2(10.45,3.7)+key);
    float folds=noise(broken*vec2(1.37,.383)-key);
    float tint=smoothstep(.26,.86,rim.y*.69+folds*.31);
    float weight=.47+.25*tint+.42*(crag-.41)+.42*(dry-.417)+.17*ledge;
    float crack=smoothstep(.71,.92,.49*crag+.19*dry+.32*folds);
    float edge=smoothstep(.958,.997,rim.z);
    float brushstroke=smoothstep(.47,.86,dry);
    float shadow=clamp(weight+.26*crack+.16*brushstroke+.162*edge+.096,0.,1.21);
    vec2 wind=vec2(.208*raw.x-.033*time+.7*key,.81*raw.y+.067*key);
    float fogbank=wash(wind)+.155*wash(wind*vec2(2.,6.31));
    float mist=(.45+.55*fogbank)*(1.-smoothstep(.02,.417,rim.z+.166*(.41-fogbank)));
    float valley=bell((height-.67-.72*sin(key)-1.6*(fogbank-.46))*.81)*smoothstep(.42,.812,fogbank);
    float veil=max(mist,.57*valley)*(1.-.923*smoothstep(.62,.883,nearLight));
    vec3 body=mix(vec3(.216,.354,.363),soot,smoothstep(.23,.90,nearLight));
    body=mix(body,vec3(.371,.433,.333),.35*(1.-tint)*smoothstep(.55,.73,crag));
    float pale=smoothstep(.48,.76,1.-crag+.21*(.35-dry))*(.49+.43*edge)*smoothstep(.46,.99,rim.z);
    float tone=nearLight*(shadow-.27*pale)*(1.-veil);
    float scratch=hash(gl_FragCoord.xy);tone+=.18*ledge*(dry-.416);
    tone+=nearLight*.102*(scratch-.5);
    tone-=.16*pale*smoothstep(.67,.93,scratch);
    tone*=1.-mirror*(.19+.22*noise(vec2(.44*raw.x,12.*height+.48*time)));
    vec3 c=mix(ivory,body,clamp(tone,.02,.99));
    c=mix(c,brass,.24*edge*(1.-crag)*smoothstep(.21,.83,nearLight)*brushstroke);
    gl_FragColor=vec4(paper(c),1.);
  }
`;

const landVertex = `
  uniform float time;
  attribute vec4 dye;
  varying vec4 rim;
  varying vec3 world,raw;
  void main(){
    vec3 v=(modelMatrix*vec4(position,1.)).xyz;
    raw=position;
    if(v.y<0.){
      v.x+=.176*sin(35.*v.y+.6*time+v.z*.62)+.12*sin(v.y*15.2+time*.183);
    }
    world=v; rim=dye;
    gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
  }`;

// A pine is built from tapered strokes. Clumps drift away from the trunk on
// the leeward side. The foreground gets a few more branchlets and visible bark.
function pines(trees: Tree[]) {
  const coords: number[] = [],
    tones: number[] = [];
  const rand = seededRandom(86537);
  function line(x: number, y: number, z: number, X: number, Y: number, w: number, shade: number) {
    const k = w / (0.00001 + Math.hypot(X - x, Y - y));
    const dx = k * (Y - y),
      dy = k * (X - x);
    coords.push(x - dx, y + dy, z, x + dx, y - dy, z, X, Y, z);
    tones.push(shade, shade, shade * 0.89);
  }
  for (const t of trees) {
    const { x, y, z, height: h, strength: d } = t;
    const lean = (rand() - 0.47) * 0.27;
    const r = rand(),
      rows = d > 0.73 ? 8 : 5;
    line(x, y - 0.18 * h, z, x + lean * h, y + h * 1.1, h * 0.047, d);
    for (let j = 0; j < rows; j++) {
      const u = (j + 0.39) / rows;
      const cx = x + h * u * lean,
        cy = y + h * (0.15 + 0.805 * u);
      const left = j % 2 === 0 ? 1 : -1;
      const span = h * (0.56 - 0.269 * u) * (0.49 + 0.53 * rand()) * (0.56 + 0.58 * r);
      const X = cx + span * left,
        Y = cy + h * (rand() - 0.34) * 0.175;
      line(cx, cy, z, X, Y, h * 0.037, d);
      for (let k = 0; k < 6; k++) {
        const a = rand() * 0.775 + 0.18;
        const px = cx + (X - cx) * a,
          py = cy + (Y - cy) * a;
        line(
          px,
          py - h * 0.032,
          z + 0.008,
          px + h * (rand() - 0.413) * 0.34,
          py + h * (0.08 + 0.136 * rand()),
          h * (0.037 + 0.052 * rand()),
          d * (0.93 + 0.1 * rand()),
        );
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geo.setAttribute('shade', new T.Float32BufferAttribute(tones, 1));
  return geo;
}

export function createShore(scene: T.Scene, uniforms: InkUniforms) {
  const trees: Tree[] = [];
  const cliffs = buildRidges(trees);
  const slope = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: landVertex,
    fragmentShader: slopes,
  });
  const pinesMat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `attribute float shade;
     varying float power;
     void main(){ vec4 p=modelMatrix*vec4(position,1.);power=shade*(p.y<0.?.6:1.);gl_Position=projectionMatrix*viewMatrix*p;}`,
    fragmentShader:
      brush +
      `varying float power;
     void main(){gl_FragColor=vec4(paper(mix(ivory,soot,clamp(power*1.14,.04,1.))),1.);}`,
  });
  const woods = pines(trees);
  const coast = new T.Group();
  for (const sign of [-1, 1]) {
    const crags = new T.Mesh(cliffs, slope);
    const forest = new T.Mesh(woods, pinesMat);
    crags.scale.y = forest.scale.y = sign;
    coast.add(crags, forest);
  }
  scene.add(coast);
  return coast;
}
