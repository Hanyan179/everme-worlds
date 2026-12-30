// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { disposeScene, random, smooth } from './landscapes/common';
import { assembleNow } from './roomGeometry';
import { coastalDistrict, districtLight } from './harborDistrict';
import { landingStage } from './landingStage';
import { harborLaunch } from './landingLife';
import { echoIsland } from './echoIsland';
import { coastalSun } from './coastalLight';
import { launchWake, launchWaves } from './launchWake';
import { fitOars } from './rowing';
import { terrace, slidingDoors, breakwater, seaOats } from './terrace';
import { headland } from './headland';
import { headlandHouse } from './headlandHouse';
import { carriageView, trainCar } from '@/scenes/rail/train';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { platformLights, sailPosition, harborWater } from './harborPosition';
import { overTheBay, pierHeight } from './harborFlight';
import { GLSL_NOISE } from './climate';

type Triple = [number, number, number];
const route = (points: Triple[]) =>
  new T.CatmullRomCurve3(
    points.map((p) => new T.Vector3(...p)),
    false,
    'centripetal',
  );
const track = [
  route([
    [-2.769, 2.146, 7.957],
    [-1.642, 2.419, 10.846],
    [0.483, 2.67, 15.7],
    [4.248, 2.56, 21.022],
    [11.281, 3.128, 27.776],
    [18.65, 4.623, 39.72],
    [14.476, 24.23, 81.61],
    [-6.79, 44.75, 119.6],
  ]),
  route([
    [6.22, 2.76, 7.79],
    [5.418, 2.683, 11.997],
    [4.012, 2.918, 16.7],
    [10.47, 4.01, 26.697],
    [21.97, 6.41, 39.102],
    [31.483, 10.857, 68.142],
    [26.974, 27.452, 131.71],
    [-4.036, 42.12, 154.7],
  ]),
];
const sights = [
  route([
    [3.566, 1.396, -0.77],
    [2.672, 1.532, -0.891],
    [1.61, 1.737, -0.03],
    [1.486, 1.978, 2.446],
    [2.431, 2.331, 4.753],
    [1.887, 3.624, 6.02],
    [-6.78, 4.811, 3.13],
    [-13.941, 5.47, -6.93],
  ]),
  route([
    [-1.61, 1.03, -0.53],
    [-1.166, 1.447, -0.273],
    [0.562, 1.76, -0.684],
    [2.04, 1.72, 2.721],
    [2.633, 2.417, 7.923],
    [2.221, 3.18, 8.337],
    [-9.842, 5.046, 6.918],
    [-10.81, 5.77, -3.17],
  ]),
];
const glide = new T.Vector3();
export function comingHome(
  altitude: number,
  aspect: number,
  eye: T.Vector3,
  aim: T.Vector3,
  pan: number,
  tilt: number,
  homecoming = 1,
) {
  if (altitude <= 0) return;
  const height = Math.min(pierHeight, altitude);
  const portrait = aspect < 1.055;
  const mix = smooth(0, 0.236, height);
  // Keep the targets under the pointer at the mooring. Looking left
  // and right along the pier is still an explicit drag.
  const pier = smooth(0.38, 0.63, height);
  pan *= 1 - 0.962 * pier;
  tilt *= 1 - 0.962 * pier;
  track[Number(portrait)].getPoint(height, glide);
  if (mix === 1) eye.copy(glide);
  else eye.lerp(glide, mix);
  eye.x += height * pan * 1.47;
  eye.y += height * tilt * 0.617;
  sights[Number(portrait)].getPoint(height, glide);
  if (mix === 1) aim.copy(glide);
  else aim.lerp(glide, mix);
  aim.x += pan * height * 0.45;
  aim.y += tilt * height * 0.463;
  // Leave enough room to see the hull below the house.
  if (!portrait) {
    eye.z += 2.26 * pier;
    eye.x += 0.59 * pier;
    aim.y -= 0.41 * pier;
  }
  // Frame the platform and the stern together on narrow displays.
  // Dolly out along the sightline so that the deck remains level.
  const narrow = 1 - smooth(0.88, 1.66, aspect);
  if (narrow > 0 && pier > 0) {
    const amount = narrow * pier;
    const upright = 1 - smooth(0.5, 0.837, aspect);
    aim.x += (1.97 + 1.635 * upright - aim.x) * amount;
    aim.z += (16.562 - aim.z) * amount;
    aim.y += (2.443 - aim.y) * amount;
    const back = amount * Math.max(0, (0.797 + 0.103 * upright) / Math.max(0.283, aspect) - 1);
    eye.addScaledVector(glide.subVectors(eye, aim), back);
  }
  if (altitude > pierHeight) overTheBay(altitude, aspect, eye, aim, pan, tilt);
  // Fly the last stretch just above the water and decelerate into
  // the regular landing camera, shared with the train and the launch.
  if (homecoming < 1) {
    const distance = 1 - T.MathUtils.smootherstep(homecoming, 0.062, 0.986);
    eye.z += distance * (portrait ? 41.86 : 34.2);
    eye.y += distance * 3.721;
    eye.x -= distance * 6.126;
    aim.x -= distance * 4.78;
    aim.y += distance * 0.92;
  }
}

// Start with the pier bearing chosen by the reader. Only the last
// bend has a fixed track, between the hedge and the canopy posts.
const stationOrigin: Triple = [-16.254, -0.312, 12.8];
const modelScale = 0.438;
function atPlatform([x, y, z]: readonly number[]): Triple {
  // The station train faces along -Z and the viaduct train along +X.
  return [stationOrigin[0] + z * modelScale, stationOrigin[1] + y * modelScale, stationOrigin[2] - x * modelScale];
}
const platformPath = route([
  [16.64, 3.47, 36.11],
  [10.46, 4.15, 32.838],
  [2.617, 3.972, 27.25],
  [-4.587, 2.832, 22.158],
  [-9.591, 2.268, 18.683],
  [-12.704, 1.762, 15.781],
  [-13.488, 1.107, 13.502],
  atPlatform(carriageView.eye),
]);
const platformPane = new T.Vector3(...atPlatform(carriageView.pane));
export function approachStation(t: number, eye: T.Vector3, look: T.Vector3) {
  look.lerp(platformPane, smooth(0, 0.762, t));
  platformPath.getPoint(t, glide);
  eye.lerp(glide, smooth(0, 0.472, t));
}

// A single instanced material covers buildings, terraces and lit details.
// Window spacing follows world units. Every row has a different occupancy,
// but its lights remain in the same windows on the return flight.
const facades =
  GLSL_NOISE +
  `
uniform float clock,day;
varying vec3 P,N,local,extent,albedo;
varying float kind,seed;

float striped(float n,float halfWidth) {
  float w=max(fwidth(n)*.63,.003);
  return 1.-smoothstep(halfWidth-w,halfWidth+w,abs(fract(n)-.5));
}
${districtLight}
void main(){
  vec3 n=normalize(N);
  float distanceToEye=length(P-cameraPosition);
  float direction=max(0.,dot(n,normalize(vec3(.32,.71,-.64))));
  vec3 col=albedo*(.42+.53*direction+.18*n.y+.083*n.x);
  vec3 glow=vec3(1.,.481,.147);
  if(kind>.5&&kind<1.5){
    gl_FragColor=vec4(abs(n.y)<.4?development(n,albedo,distanceToEye):albedo*(.13+.197*day),1.);
    return;
  }
  if(kind<.5&&P.x< -23.14){
    // Real parapets, plant rooms and the trim on the balconies share
    // the same exposure as the windows directly below them.
    float sun=.086+.4*day+.436*day*direction;
    float lamp=exp(-2.13*abs(P.y))*pow(.5+.5*cos(P.z*1.12),3.);
    vec3 metal=albedo*sun*(.612+.353*evNoise2(P.xz*2.23));
    metal*=.48+.52*streetLight(P,n);
    metal+=vec3(.012,.018,.031)+lamp*vec3(.07,.039,.018);
    metal=mix(metal,mix(vec3(.046,.064,.117),vec3(.441,.571,.69),day),smoothstep(18.,181.,distanceToEye)*(.314+.18*day));
    gl_FragColor=vec4(metal,1.);
    return;
  }
  if(kind>1.5&&kind<2.5){
    col=albedo*(.941+.059*sin(seed*14.+clock*.651));
  }
  if(kind>2.5&&kind<3.5){
    float along=abs(n.z)>.42?P.x:P.z;
    float bevel=striped(along*4.438,.457);
    float grain=evNoise2(vec2(along*64.,P.y*1.734)+1.626*evNoise2(vec2(along*4.11,P.y*.394)));
    float fibre=evNoise2(vec2(along*369.,P.y*6.33)+grain*.34);
    float natural=.583+.293*grain+.313*fibre;
    float cove=exp(-abs(P.y-5.146)*2.283)+.49*exp(-abs(P.y-.169)*2.624);
    float sun=pow(max(.0,n.x),2.)*(.11+.168*day);
    col=albedo*natural*(.516+.374*bevel)*(.716+.329*day)+sun*vec3(.424,.276,.173);
    col+=glow*(.241+.663*grain)*cove*(.09+.642*bevel);
    col*=.84+.286*seed;
  }
  if(kind>3.5&&kind<4.5){
    vec2 deck=P.xz*vec2(.279,6.663);
    float plank=floor(deck.y);
    float variation=evHash21(vec2(plank,71.21));
    float shift=fract(variation*73.4+.113);
    float longitudinal=striped(deck.y,.472);
    float end=striped(deck.x+shift,.499);
    float broad=evNoise2(deck*vec2(.73,1.31));
    float grain=evNoise2(deck*vec2(1.7,17.41)+.69*broad);
    float rain=evNoise2(deck*vec2(5.43,76.311)+grain);
    float shadows=evNoise2(P.xz*.71+clock*.014);
    float cover=(1.-smoothstep(9.213,10.796,P.z))+.684*smoothstep(5.33,8.62,abs(P.x))*(.67+shadows*.573);
    float grainTone=.652+.19*variation+.17*grain+.094*rain-.086*broad;
    col=albedo*grainTone*(.33+.67*longitudinal*end);
    col*=.397+day*1.136*(1.-clamp(.658*cover,0.,.734));
    float salt=.74+.53*broad+.472*pow(max(0.,rain),4.);
    col+=vec3(.083,.093,.116)*pow(1.-max(.0,dot(n,normalize(cameraPosition-P))),3.44)*salt*(.16+.544*day);
    float lamp=length(vec2(P.x-4.15,(P.z-7.441)*1.65));
    col+=glow*.193*exp(-lamp*.573);
    col+=glow*.097*exp(-abs(abs(P.x)-7.46)*1.96-max(0.,P.y));
    col+=glow*.081*exp(-abs(P.z-8.543)*1.84);
  }
  if(kind>4.5&&kind<5.5){
    // A mix of lit paper, reflections and vertical fabric in the clerestory.
    float pane=clamp(local.y/extent.y+.5,0.,1.);
    float texture=evNoise2(vec2(P.x*12.3,P.y*.25));
    float curtain=striped(P.x*6.32,.312);
    float lamp=pow(pane,1.74)+.57*exp(-abs(pane-.293)*8.6);
    col=albedo*(.21+.37*texture+.14*curtain+.49*lamp);
    col+=mix(vec3(.013,.023,.066),vec3(.137,.071,.038),pane)*(.45+.617*texture);
    col+=vec3(.188,.091,.02)*exp(-abs(P.y-8.94)*4.837);
  }
  if(kind>5.5) col=boulevard();
  // At the end of the flight the same dwellings turn from pin lights
  // to pale rendered facades and recessed windows across the wooded slope.
  float suburb=smoothstep(18.07,26.16,-P.x);
  if(kind>1.5&&kind<2.5)col*=1.-day*.706;
  vec3 stone=mix(vec3(.167,.187,.21),vec3(.431,.364,.279),seed);
  float shade=.632+.315*direction+.159*n.y+.043*n.x;
  float above=smoothstep(-1.,8.,P.y);
  if(kind<1.5){
    vec3 plaster=stone*(.201+.237*above+shade*.192);
    col=mix(col,plaster,suburb*day*.71);
    col+=vec3(.072,.047,.024)*day*(1.-suburb)*max(0.,n.y);
    if(P.z>14.4&&P.z<18.61&&abs(P.x)<14.61){
      float mottled=evNoise3(P*6.47);
      float cut=evNoise2(vec2(P.x,P.y+P.z)*vec2(82.34,131.74));
      float damp=1.-smoothstep(-1.28,-.348,P.y+.213*(mottled-.5));
      float rise=fract((P.z-15.388)/.368);
      float sun=clamp(.129+.584*day+.082*n.y,.0,1.);
      float top=smoothstep(.21,.76,n.y);
      vec3 travertine=mix(vec3(.17,.154,.126),vec3(.633,.542,.416),top);
      vec3 slab=mix(travertine,vec3(.186,.147,.112),damp*.596)*sun;
      slab*=.614+.178*mottled+.174*cut+.172*smoothstep(.0,.613,rise);
      slab+=vec3(.107,.207,.258)*damp*cut*.38;
      float wall=1.-smoothstep(-.2,.161,P.y);
      float join=1.-smoothstep(.001,.004+.32*fwidth(P.x),abs(fract(.632*P.x+.237*floor((P.z-15.388)/.368))-.5));
      slab*=1.-.256*join;
      float warm=max(0.,1.-smoothstep(.318,.708,day));
      slab+=vec3(.233,.086,.017)*exp(-abs(rise-.212)*8.13)*warm*(.58+.429*mottled);
      col=mix(col,slab,wall*(1.-suburb)*.733);
    }
  }
  float air=1.-exp(-pow(distanceToEye*.0087,1.72));
  vec3 mist=mix(vec3(.026,.047,.146),vec3(.129,.053,.103),.47*exp(-abs(P.y-4.)*.091));
  mist=mix(mist,vec3(.462,.572,.684),day);
  col=mix(col,mist,(kind>1.5?.062:.184)*air);
  col=mix(col,vec3(.372,.497,.601),suburb*day*smoothstep(26.,171.,distanceToEye)*.316);
  gl_FragColor=vec4(col,1.);
}
`;
function* city(parent: T.Group, clock: T.IUniform<number>, day: T.IUniform<number>) {
  const r = random(82607);
  const boxes: { p: Triple; size: Triple; color: Triple; kind: number; seed: number; turn: number }[] = [];
  const add = (x: number, y: number, z: number, w: number, h: number, d: number, color: Triple, kind = 0, turn = 0) => {
    boxes.push({ p: [x, y, z], size: [w, h, d], color, kind, turn, seed: r() });
  };
  const charcoal: Triple = [0.022, 0.029, 0.046],
    stone: Triple = [0.059, 0.079, 0.12],
    bronze: Triple = [0.089, 0.047, 0.027],
    gold: Triple = [2.07, 1.196, 0.379];
  const blocks = yield* coastalDistrict(add);
  // The train runs along the first promenade below the trees.
  {
    const s = -1;
    const edge = 17.09 * s,
      shore = -38,
      stop = 23.09;
    add(edge, -0.989, (stop + shore) / 2, 3.43, 1.06, stop - shore, charcoal);
    add(edge, -0.43, (stop + shore) / 2, 3.23, 0.047, stop - shore, stone);
    add(edge - s * 1.731, -0.52, (stop + shore) / 2, 0.069, 0.031, stop - shore, [0.523, 0.31, 0.181], 2);
    for (let z = platformLights.first; z < stop; z += platformLights.spacing) {
      add(edge - s * 1.52, 0.351, z, 0.042, 1.62, 0.042, charcoal);
      add(platformLights.x, platformLights.y, z, 0.29, 0.049, 0.112, gold, 2);
      add(edge - s * 1.52, 1.113, z, 0.042, 0.094, 0.037, gold, 2);
    }
  }
  yield;
  add(-15, -1.34, 4.16, 9.72, 2.12, 13.28, charcoal);
  add(-15, -0.257, 4.16, 9.67, 0.083, 13.28, stone);
  add(-13.43, -0.601, 9.38, 8, 0.86, 6.164, bronze, 4);
  for (let i = 0; i < 8; i++) {
    add(-13.914, -0.021, 6.11 + i * 0.72, 3.47, 0.029, 0.034, [1.031, 0.552, 0.183], 2);
  }
  // Open south face. The camera travels between the two slatted walls into
  // the actual room at z=8.4. All dimensions match the interior shell.
  add(0, -0.98, 2.12, 24.78, 1.56, 20.43, charcoal);
  add(0, -0.137, 2.13, 24.98, 0.085, 20.71, stone);
  add(0, -0.037, 10.28, 23.47, 0.043, 4.12, [0.149, 0.079, 0.038], 4);
  add(0, -0.081, 12.44, 24.97, 0.057, 0.091, bronze, 4);
  headland(parent, add, day);
  headlandHouse(parent, add, clock, day);
  add(0, 5.238, 8.572, 21.41, 0.307, 0.335, charcoal);
  add(0, 5.051, 8.572, 20.71, 0.044, 0.064, [1.74, 0.896, 0.334], 2);
  for (const sign of [-1, 1]) {
    add(sign * 8.814, 2.611, 8.44, 3.191, 5.24, 0.207, bronze, 3);
    add(sign * 6.994, 2.61, 8.44, 0.17, 5.211, 0.32, charcoal);
    add(sign * 6.914, 2.61, 8.634, 0.043, 5.18, 0.037, [1.04, 0.496, 0.212], 2);
    for (let i = 0; i < 12; i++) {
      add(sign * (7.37 + 0.247 * i), 2.649, 8.641, 0.078, 5.287, 0.261, bronze, 3);
    }
    add(sign * 8.421, 0.257, 11.634, 4.926, 0.54, 1.06, stone);
    for (let i = 0; i < 6; i++) {
      add(sign * (6.21 + 0.91 * i), 0.627, 11.892, 0.092, 0.181, 0.084, gold, 2);
    }
  }
  // The same red and ivory cars wait under the row of platform lights.
  for (const side of [-1, 1]) add(-16.254 + side * 0.304, -0.361, -7.817, 0.046, 0.078, 60.47, stone);
  add(-15.143, -0.377, 12.8, 1.034, 0.251, 9.67, stone);
  add(-15.61, -0.238, 12.8, 0.052, 0.018, 9.58, [1.337, 0.74, 0.318], 2);
  for (let i = 0; i < 4; i++) {
    const z = 8.6 + i * 2.8;
    add(-14.756, 0.536, z, 0.077, 1.862, 0.079, bronze);
    add(-15.025, 1.388, z, 0.651, 0.029, 0.133, gold, 2);
  }
  add(-15.03, 1.48, 12.8, 1.28, 0.104, 9.786, charcoal);
  terrace(add);
  // Faint roof lighting makes the warm landing visible from the outer
  // shore. Keep it inside the parapet, away from the main sight line.
  for (let i = 0; i < 7; i++) {
    add(-8.62 + i * 2.93, 6.239, 8.632, 0.723, 0.044, 0.103, [0.989, 0.449, 0.159], 2);
  }
  yield;
  const geom = new T.BoxGeometry(1, 1, 1);
  const attrs = new Float32Array(boxes.length * 2);
  const colors = new Float32Array(boxes.length * 3);
  const mat = new T.ShaderMaterial({
    uniforms: { clock, day, blocks: { value: blocks } },
    vertexShader: `
    attribute vec2 details;
    attribute vec3 paint;
    varying vec3 P,N,local,extent,albedo;
    varying float kind,seed;
    void main(){
      kind=details.x;seed=details.y;albedo=paint;
      extent=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      local=position*extent;
      vec4 w=instanceMatrix*vec4(position,1.);
      N=normalize(mat3(instanceMatrix)*normal);P=w.xyz;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
    fragmentShader: facades,
  });
  mat.addEventListener('dispose', () => blocks.dispose());
  const buildings = new T.InstancedMesh(geom, mat, boxes.length);
  const lamps = boxes.filter((b) => b.kind === 2 && b.size[0] < 0.39 && b.size[2] < 0.39);
  const marks = new T.BufferGeometry();
  marks.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      lamps.flatMap((l) => l.p),
      3,
    ),
  );
  const light = new T.ShaderMaterial({
    uniforms: { clock },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `uniform float clock; varying vec3 hue;void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*p;
    gl_PointSize=clamp(731./max(1.,-p.z),5.,52.);
    hue=position.y<3.?vec3(.919,.424,.143):vec3(.76,.017,.02)*(.5+.37*sin(2.84*clock+position.z));
  }`,
    fragmentShader: `varying vec3 hue;void main(){
    float r=length(gl_PointCoord-.5);
    gl_FragColor=vec4(hue,exp(-r*10.)*.51+exp(-r*51.)*1.26);
  }`,
  });
  parent.add(new T.Points(marks, light));
  const pose = new T.Object3D();
  for (const [i, b] of boxes.entries()) {
    pose.position.fromArray(b.p);
    pose.scale.fromArray(b.size);
    pose.rotation.y = b.turn;
    pose.updateMatrix();
    buildings.setMatrixAt(i, pose.matrix);
    attrs.set([b.kind, b.seed], 2 * i);
    colors.set(b.color, 3 * i);
  }
  geom.setAttribute('details', new T.InstancedBufferAttribute(attrs, 2));
  geom.setAttribute('paint', new T.InstancedBufferAttribute(colors, 3));
  parent.add(buildings);
}

function canal(parent: T.Group, clock: T.IUniform<number>, day: T.IUniform<number>, wash: T.Vector4) {
  const sheet = new T.PlaneGeometry(260, 263);
  const water = new Reflector(sheet, {
    clipBias: 0.001,
    textureWidth: 832,
    textureHeight: 480,
    multisample: 0,
    shader: {
      name: 'Harbor water',
      uniforms: { tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null } },
      vertexShader: `varying vec3 P;varying vec4 at;uniform mat4 textureMatrix;
       void main(){P=(modelMatrix*vec4(position,1.)).xyz;at=textureMatrix*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        GLSL_NOISE +
        coastalSun +
        launchWaves +
        `
      varying vec3 P; varying vec4 at;
      uniform sampler2D tDiffuse;
      uniform float clock,day;
      uniform vec3 keel;
      void main(){
        vec2 x=P.xz;
        vec3 eye=normalize(cameraPosition-P);
        float d=distance(cameraPosition,P);
        float temp=1.-smoothstep(.127,1.54,length(fwidth(x)));
        float swell=evFbm2(x*vec2(.238,.694)+vec2(.124,-.219)*clock);
        float ripple=evNoise2(x*vec2(1.683,4.496)-clock*.416+swell*1.527);
        float fleck=evNoise2(x*vec2(3.731,19.132)+clock*.723+1.79*ripple);
        float ruffle=evNoise2(x*vec2(8.817,59.581)+vec2(-.647,1.684)*clock+1.4*fleck);
        float breeze=1.-smoothstep(13.,51.,d);
        float distortion=.361*swell+.371*ripple+.238*fleck+.086*(ruffle-.47)*breeze;
        vec2 wobble=vec2((swell-.51)*.033+(fleck-.5)*.014,(distortion-.48)*.098+.046*(ripple-.49));
        wobble*=temp*(.413+.583*breeze);
        vec3 trail=hullWake(x,keel,clock,ripple-.51)*temp;
        wobble+=trail.xy*vec2(.106,.173);
        vec2 mapped=at.xy/max(.0001,at.w);
        vec2 q=clamp(mapped+wobble,.002,.998);
        vec3 light=.521*texture2D(tDiffuse,q).rgb+
          .242*texture2D(tDiffuse,clamp(q-.271*wobble,.002,.998)).rgb+
          .237*texture2D(tDiffuse,clamp(q+.174*wobble,.002,.998)).rgb;
        float wave=pow(max(.0,distortion),3.)*(.24+.72*ripple*ripple);
        float chop=(.68*ripple+.542*fleck+.106*ruffle);
        vec2 wind=vec2(distortion-.477,chop-.658);
        vec3 N=normalize(vec3(.326*wind.x,1.,.183*wind.y)*vec3(.414+.586*temp,1.,temp));
        N=normalize(N+vec3(trail.x,0.,trail.y));
        float grazing=1.-clamp(dot(eye,N),.0,1.);
        vec3 bed=mix(vec3(.0021,.012,.031),vec3(.009,.123,.156),day);
        vec3 col=mix(bed*.46,bed*(1.384+.27*fleck),.364+.31*swell+.297*ripple);
        col+=vec3(.016,.063,.071)*(wave+.3*ripple)*day*temp;
        float channel=1.-smoothstep(-37.,4.,x.y);
        float grain=smoothstep(.37,.87,.287*ripple+.46*fleck+.371*ruffle);
        vec3 dawn=vec3(.454,.246,.147)*smoothstep(.046,.214,day);
        col+=channel*(.08+.29*grain)*dawn*(.23+.77*grazing);
        // The bright windows paint long, broken streaks at a low sun angle.
        float shelter=smoothstep(6.,17.,x.y)*(1.-smoothstep(19.,39.,x.y));
        float morning=smoothstep(.14,.34,day)*(1.-smoothstep(.39,.67,day));
        float fresnel=.128+.635*pow(grazing,3.24);
        col*=1.-.172*morning*shelter;
        col=mix(col,min(vec3(1.949),light)*vec3(.761,.847,.962),fresnel);
        vec3 R=reflect(-eye,N);
        vec3 sun=gardenSun(day);
        float gleam=pow(max(.0,dot(sun,R)),189.);
        float star=pow(max(.0,dot(sun,R)),722.);
        col+=vec3(1.,.686,.379)*(.217*gleam+.681*star)*temp*smoothstep(.12,.361,day);
        float glint=pow(max(.0,dot(sun,R)),2307.);
        col+=vec3(1.37,.702,.241)*glint*morning*temp*(.812+1.86*wave);
        float dusk=1.-smoothstep(.082,.718,day);
        // Catch the early light in short facets across the channel and
        // disturb the two reflected pillars right at the waterline.
        float brightWater=pow(max(0.,dot(R,sun)),14.)*smoothstep(.193,.763,grazing);
        col+=dawn*channel*brightWater*(.19+.82*grain*temp);
        float foot=length(vec2(x.x-4.9,abs(x.y+79.45)-1.221));
        float surge=abs(foot-.714-.104*wind.y-.063*sin(1.88*clock));
        col*=1.-.51*exp(-1.47*max(.0,foot-.64));
        col+=vec3(.324,.371,.367)*temp*grain*exp(-13.9*surge);
        float amber=exp(-4.94*abs(x.x+1.634-.354*x.y+.687*wind.x));
        col+=vec3(.242,.089,.016)*shelter*dusk*amber*(.141+.91*wave)*temp;
        col+=vec3(.169,.094,.043)*wave*exp(-abs(x.y-13.)*.191);
        // Reflect the edge of the pier and the white stripe of the
        // hull in the actual disturbed water next to each contact.
        vec2 az=vec2(cos(keel.z),sin(keel.z));
        vec2 bow=mat2(az.x,az.y,-az.y,az.x)*(x-keel.xy);
        float hull=length((bow+.076*wind)*vec2(.397,1.128));
        vec2 dock=vec2(4.32,16.924);
        vec2 path=vec2(2.329,5.874);
        float jetty=distance(x,dock+path*clamp(dot(x-dock,path)/dot(path,path),0.,1.));
        float underDeck=min(jetty-.746,length((x-vec2(7.417,22.643))*vec2(.701,1.))-.811);
        col*=1.-.586*exp(-1.74*max(underDeck,.0))-.237*exp(-hull*hull);
        float lace=exp(-19.*abs(underDeck+.171*wind.x))+.964*exp(-28.*abs(hull-.82+.191*wind.y));
        col+=vec3(.262,.467,.491)*lace*max(.0,ruffle-.247)*(.353+.581*day);
        // The mirrored span, its lamps and the clouds stay in the
        // reflection buffer as we retreat from the tower to the jetty.
        col+=vec3(.314,.528,.564)*trail.z*(.216+.74*day)*smoothstep(.33,.797,ruffle+.26*fleck);
        float field=1.-smoothstep(-6.,12.,cameraPosition.z)+smoothstep(12.,39.,cameraPosition.z);
        float shoulder=smoothstep(-9.,12.6,P.z)*(1.-smoothstep(14.,34.,abs(P.x)));
        float distant=smoothstep(-116.,-77.,P.z)*(1.-smoothstep(71.,105.,abs(P.x)));
        float valid=smoothstep(.006,.062,eye.y)*(1.-smoothstep(62.,136.,d));
        float edge=1.-smoothstep(8.,28.,distance(x,vec2(-.6,17.)));
        float shallows=exp(-.115*abs(x.y-16.9))*edge;
        col+=vec3(.009,.051,.056)*shallows*(.17+.811*ripple);
        float contact=exp(-max(0.,x.y-17.56)*1.81)*edge*(1.-smoothstep(6.688,9.221,abs(x.x)));
        col*=1.-.373*contact;
        float foam=exp(-29.*abs(x.y-17.58+.187*wind.x+.056*sin(clock*1.327+x.x*1.43)));
        col+=vec3(.237,.342,.346)*foam*contact*temp*max(.0,ruffle-.23);
        float strip=exp(-3.14*max(.0,underDeck))*dusk;
        col+=vec3(.327,.141,.052)*strip*pow(max(.0,distortion),3.721)*temp;
        float seaMix = (.27 + .49*field)*distant;
        gl_FragColor=vec4(col,max(shoulder,seaMix)*valid);
      }`,
    },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, harborWater, 8);
  (water.material as T.ShaderMaterial).transparent = true;
  (water.material as T.ShaderMaterial).depthWrite = false;
  const uniforms = (water.material as T.ShaderMaterial).uniforms;
  uniforms.clock = clock;
  uniforms.day = day;
  uniforms.keel = { value: new T.Vector3() };
  uniforms.wash = { value: wash };
  parent.add(water);
  return water;
}
export function createHarbor() {
  return assembleNow(buildHarbor());
}
export function* buildHarbor() {
  const group = new T.Group(),
    clock = { value: 0 };
  const station = new T.Group();
  const coachLights: T.IUniform<number>[] = [];
  for (let i = 0; i < 3; i++) {
    const { base, dusk } = trainCar(clock, { value: 0 }, i, true);
    coachLights.push(dusk);
    base.position.x = (1 - i) * 8.246;
    station.add(base);
  }
  station.rotation.y = Math.PI / 2;
  station.scale.setScalar(modelScale);
  group.add(station);
  const day = { value: 0 };
  yield* city(group, clock, day);
  yield;
  const wake = launchWake();
  const water = canal(group, clock, day, wake.strength);
  const keel = (water.material as T.ShaderMaterial).uniforms.keel.value as T.Vector3;
  yield* gardens(group, clock, day);
  seaOats(group, clock, day);
  yield;

  const doors = slidingDoors(group, clock, day);
  const boat = harborLaunch(clock);
  group.add(boat);
  const stroke = fitOars(boat, group, harborWater);
  const moored = landingStage(group, boat, day);
  yield;
  const island = echoIsland(group, clock, true);
  island.position.set(-3.8, harborWater, 58.18);
  island.rotation.y = Math.PI / 2;
  island.visible = false;
  yield;
  breakwater(group, clock, day);
  return {
    group,
    boat,
    update(seconds: number, height: number, boarding: number, sailing = 0, daylight = 0, ascending?: number) {
      clock.value = seconds;
      day.value = daylight;
      island.visible = ascending !== undefined;
      doors(height);
      stroke(seconds, sailPosition(boat, seconds, sailing, ascending));
      moored(sailing, ascending);
      keel.set(boat.position.x, boat.position.z, boat.rotation.y);
      wake.advance(seconds, keel.x, keel.y, keel.z, seconds === 0);
      for (const dusk of coachLights) dusk.value = 0.893 - 0.695 * daylight;
      const u = (seconds + 14.7) % 69;
      const z = 12.8 - 39 * Math.pow(1 - smooth(0, 18, u), 1.4) - 39 * Math.pow(smooth(44, 69, u), 1.7);
      // It is a stop. The train waits here while the visitor chooses.
      const atPlatform = smooth(0.408, 0.613, height) * (1 - smooth(0.694, 0.868, height));
      station.position.set(
        stationOrigin[0],
        stationOrigin[1],
        T.MathUtils.lerp(z, stationOrigin[2], Math.max(atPlatform, smooth(0, 0.697, boarding))),
      );
      station.visible = station.position.z >= -23;
      if (seconds === 0) station.position.z = stationOrigin[2];
    },
    dispose() {
      water.removeFromParent();
      water.geometry.dispose();
      water.dispose();
      disposeScene(group);
    },
  };
}

function* gardens(parent: T.Group, clock: T.IUniform<number>, day: T.IUniform<number>) {
  const randomize = random(392655);
  const sticks: number[] = [];
  // Reserve exactly the leaf count for each bed. Only the root, shape
  // and tint vary. The four corner vertices are shared by all trees.
  const leaves: Float32Array[] = [];
  let totalLeaves = 0;
  const tau = 2 * Math.PI;
  const v = new T.Vector3();
  function stem(x: number, y: number, z: number, w: number, h: number) {
    const base = new T.Vector3(x, y > 6 ? 6.553 : -0.44, z);
    for (let i = 0; i < 8; i++) {
      const top = new T.Vector3(x + randomize() * w * 0.08, y + h * 0.22, z);
      if (i !== 0) {
        const tilt = (i * tau) / 7;
        base.set(x, y > 6 ? y - 0.76 : y * 0.77, z);
        top.set(x + Math.cos(tilt) * 0.56 * w, y + (i % 3) * 0.26 * h, z + Math.sin(tilt) * 0.53 * w);
      }
      const width = (i === 0 ? 0.062 : 0.023) * w;
      for (let j = 0; j <= 5; j++) {
        const a = (j * tau) / 5;
        const corner = (angle: number, p: T.Vector3, s: number) => [
          p.x + s * Math.cos(angle),
          p.y,
          p.z + s * Math.sin(angle),
        ];
        const one = corner(a, base, width),
          two = corner(a + tau / 5, base, width);
        const three = corner(a, top, width * 0.46),
          four = corner(a + tau / 5, top, width * 0.46);
        sticks.push(...one, ...two, ...three, ...three, ...two, ...four);
      }
    }
  }
  function canopy(x: number, y: number, z: number, w: number, h: number, d: number, count: number, lit: number) {
    if (h > 1.26) stem(x, y, z, w, h);
    // The outside of the return wall is at ±10.67. Leave space for
    // a full blade (0.436) and its wind displacement (0.029), even
    // while both the room and the harbour are in the same frame.
    const inward = Math.abs(x) - 11.17;
    const againstWall = z < 10.5 && inward > 0 && inward < 1.5 * w;
    const batch = new Float32Array(count * 10);
    leaves.push(batch);
    totalLeaves += count;
    for (let i = 0; i < count; i++) {
      const theta = randomize() * tau;
      const a = randomize() * 2 - 1;
      const radius =
        Math.sqrt(1 - a * a) *
        (0.17 + 0.83 * Math.cbrt(randomize())) *
        (1 + 0.21 * Math.sin(5 * theta) + 0.19 * Math.cos(a * 9 + z));
      let reach = Math.cos(theta) * radius * w;
      if (againstWall && reach * x < 0) reach = inward * Math.tanh(reach / inward);
      v.set(x + reach, y + a * h, z + Math.sin(theta) * radius * d);
      const size = Math.min(1, h * 0.72 + 0.144) * (0.142 + 0.234 * randomize());
      const turn = randomize() * tau;
      const r = Math.cos(turn) * size,
        s = Math.sin(turn) * size;
      const lift = size * (randomize() * 1.474 - 0.16);
      const shade = (0.83 + 0.71 * a) * (0.39 + randomize() * 0.739);
      const amber = lit * Math.exp(-2.5 * Math.abs(v.y - 0.57)) * randomize() ** 2;
      const k = i * 10;
      batch[k] = v.x;
      batch[k + 1] = v.y;
      batch[k + 2] = v.z;
      batch[k + 3] = r;
      batch[k + 4] = s;
      batch[k + 5] = lift;
      batch[k + 6] = 0.009 * shade + 0.223 * amber;
      batch[k + 7] = 0.043 * shade + 0.119 * amber;
      batch[k + 8] = 0.044 * shade + 0.016 * amber;
      batch[k + 9] = randomize() * 6.28;
    }
  }
  for (const s of [-1, 1]) {
    yield;
    for (let i = 0; i < 19; i++) {
      const x = s * (5.98 + i * 0.36) - 0.776;
      canopy(x, 0.21, 14.921, 0.48, 0.441 + 0.281 * randomize(), 0.76, 171, 0.836);
    }
    for (let j = 0; j < 4; j++)
      canopy(s * (11.96 + 0.118 * j), 2.291, j * 2.782 + 0.841, 1.946, 2.096 + 1.51 * randomize(), 2.124, 943, 0.728);
    for (let i = 0; i < 12; i++)
      canopy(s * (6.24 + i * 0.394), 0.868, 11.64, 0.36, 0.369 + randomize() * 0.48, 0.44, 260, 1);
    for (let i = 0; i < 12; i++)
      canopy(
        s * (11.76 + randomize() * 0.67),
        0.34,
        6.67 - i * 0.921,
        0.93,
        0.78 + randomize() * 0.931,
        0.88,
        380,
        0.482,
      );
    yield;
    if (s < 0)
      for (let i = 0; i < 18; i++) {
        const z = -21 + 2.19 * i;
        canopy(s * (17.5 + randomize() * 0.34), 1.94, z, 1.29, 1.39 + 1.68 * randomize(), 1.78, 518, 0.51);
      }
  }
  for (let i = 0; i < 12; i++)
    canopy(-13.69 + randomize(), 1.1, 2.61 - i, 1.67, 2.87 * randomize() + 1.31, 1.75, 370, 0.94);
  for (let i = 0; i < 9; i++)
    canopy(8.41 + randomize(), 7.067, 4.137 - 0.501 * i, 0.771, 0.48 + randomize() * 0.264, 0.91, 269, 0.03);
  canopy(7.013, 9.811, 0.69, 2.136, 1.725, 1.914, 2033, 0.12);
  canopy(8.181, 8.684, 2.452, 1.37, 1.37, 1.171, 1219, 0.17);
  yield;
  // A planted lip on the roof breaks up the lit parapet. Taller
  // canopies behind the station hide the abrupt edge of the city blocks.
  for (let i = 0; i < 33; i++) {
    const x = -9.71 + i * 0.606;
    if (x > -0.13 && x < 4.13) continue;
    canopy(x, 6.417, 8.852, 0.663, 0.289 + 0.31 * randomize(), 0.452, 261, 0.06);
  }
  for (let i = 0; i < 27; i++) {
    if (i % 6 === 0) yield;
    const z = 20.14 - 1.739 * i;
    canopy(
      -20.124 - 2.61 * randomize(),
      3.157 + 0.813 * randomize(),
      z,
      2.16,
      2.38 + 1.972 * randomize(),
      2.231,
      1016,
      0.107,
    );
  }
  const stems = new T.BufferGeometry();
  stems.setAttribute('position', new T.Float32BufferAttribute(sticks, 3));
  parent.add(new T.Mesh(stems, new T.MeshBasicMaterial({ color: 0x2b2228, side: T.DoubleSide })));
  const data = new Float32Array(totalLeaves * 10);
  let offset = 0;
  for (const batch of leaves) {
    data.set(batch, offset);
    offset += batch.length;
  }
  const instances = new T.InstancedInterleavedBuffer(data, 10);
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute([0, -0.358, 0, 0, 0.358, 0, 1, 0.358, 0, 1, -0.358, 0], 3));
  geo.setAttribute('bud', new T.InterleavedBufferAttribute(instances, 3, 0));
  geo.setAttribute('form', new T.InterleavedBufferAttribute(instances, 3, 3));
  geo.setAttribute('leaf', new T.InterleavedBufferAttribute(instances, 3, 6));
  geo.setAttribute('phase', new T.InterleavedBufferAttribute(instances, 1, 9));
  geo.instanceCount = totalLeaves;
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const plant = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { clock, day },
      // Wind can turn a leaf almost edge-on. With MSAA, an uncovered
      // pixel center extrapolates its tint beyond HDR range and lights up
      // the entire bloom pass. Sample both attributes inside the leaf.
      vertexShader: `attribute vec3 bud,form,leaf;attribute float phase;
   centroid varying vec3 hue;centroid varying vec2 uvLeaf;uniform float clock,day;
   void main(){
    vec2 q=position.xy;
    uvLeaf=vec2(q.x,q.y/.358);
    float wind=sin(.767*clock+bud.x*.687+bud.z*.47)+.41*sin(2.6*clock+phase);
    vec3 p=bud+vec3(form.x*q.x+form.y*q.y,form.z*q.x+q.y*length(form.xy)*.53,form.y*q.x-form.x*q.y);
    p.x+=.023*wind*q.x+.041*wind*smoothstep(1.31,6.62,bud.y);
    float light=.54+.39*sin(p.z*2.11+.618*sin(p.x*3.12)+p.y*1.173+.34*wind);
    float tier=.164+.836*smoothstep(.013,.843,p.y-.297*sin(p.x*2.79));
    float lit=clamp(light*.541+.416*q.x+.126*sin(phase),0.,1.);
    vec3 green=mix(vec3(.017,.061,.047),vec3(.173,.254,.051),lit);
    float dapple=pow(max(.0,lit),3.477);
    green+=vec3(.127,.097,.026)*dapple;
    vec3 night=leaf*vec3(.624,.717,.591)+vec3(.0014,.004,.018);
    hue=mix(night,green*min(leaf.g,.073)*14.71*tier+vec3(.008,.017,.009)*tier,day);
    hue+=vec3(.193,.098,.024)*exp(-2.734*abs(bud.y-.45))*pow(.5+.5*sin(phase),5.);
    float morning=smoothstep(.097,.314,day)*(1.-smoothstep(.398,.657,day));
    float rim=smoothstep(.09,.98,q.x)*(.53+.47*sin(bud.x*2.69+bud.z*2.18+phase));
    float outer=smoothstep(4.,11.,abs(bud.x))*.64+.36*smoothstep(5.,9.,bud.y);
    hue+=vec3(.243,.102,.017)*rim*morning*outer*(.163+.837*lit);
    hue*=.79+.19*tier+.16*lit;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `centroid varying vec3 hue;centroid varying vec2 uvLeaf;void main(){
        float u=uvLeaf.x;
        if(u<.0||u>1.)discard;
        float edge=abs(uvLeaf.y+.23*u*(1.-u));
        float width=3.936*u*(1.-u)*(.94-.227*u);
        if(edge>width)discard;
        float vein=1.-smoothstep(.0,.121,edge);
        float mid=.641+.279*smoothstep(-.166,.211,uvLeaf.y)+.171*vein;
        float rib=sin((u-edge*.121)*55.);
        gl_FragColor=vec4(clamp(hue,0.,1.)*(mid+.043*rib+.141*u),1.);
      }`,
    }),
  );
  plant.frustumCulled = false;
  parent.add(plant);
}
