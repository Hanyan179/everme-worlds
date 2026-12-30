// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createEnsemble, groupFraming, disposeScene, type SceneView } from '../scene';

// The title, the source record and its listening history never reach the shaders.
// Each illustration is printed from the ordinal. Only the current sleeves have full geometry.
const math = `
  uniform float time,night,pulse;
  float sq(float n){return n*n;}
  float soft(float q){return exp(-q*q);}
  float hash(vec2 p){
    vec3 c=fract(p.xyx*vec3(.1031,.0932,.1071));
    c+=dot(c,c.yzx+31.31);
    return fract((c.x+c.y)*c.z);
  }
  float noise(vec2 p){
    vec2 f=fract(p),q=f*f*(3.-2.*f),i=floor(p);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),q.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),q.x),q.y);
  }
  float paper(vec2 p){
    return .55*noise(p)+.26*noise(p*2.37+8.)+.13*noise(p*5.21+13.)+.06*noise(p*11.1-2.);
  }
  float grain(){return hash(gl_FragCoord.xy)-.5;}
  float fine(float x,float n){
    float m=fwidth(x);
    return mix(.5,.5+.5*cos(x*n),1.-smoothstep(1.,5.7,m*n));
  }
  float circle(vec2 p,float r){return 1.-smoothstep(r-fwidth(p.x),r+fwidth(p.x),length(p));}
  vec3 fillLight(vec3 p){
    vec2 q=p.xz+vec2(1.27,.63)*p.y;
    float x=q.x+.82*q.y+night*2.71;
    float a=smoothstep(-3.5,-2.34,x)*(1.-smoothstep(1.13,1.7,x));
    float b=smoothstep(-5.2,-4.7,x)*(1.-smoothstep(-3.95,-3.38,x));
    float band=a+.63*b+.38*soft(x-4.4);
    float d=distance(vec2(-2.95,-1.08),q*.75);
    float slat=smoothstep(.38,.65,cos((q.x-.82*q.y)*5.6+.13*sin(.56*time)+.91*night));
    vec3 day=vec3(.724,.617,.591)+vec3(.53,.424,.29)*band+vec3(.423,.136,.048)*exp(-d*.43);
    day+=vec3(.274,.226,.157)*slat*soft((q.x+.37*q.y+1.87)*.41);
    vec3 blue=vec3(.41,.55,.856)+vec3(.517,.168,.291)*soft(.249*(x-3.41))+
      vec3(.202,.46,.79)*soft(.46*(x+.85));
    return mix(day,blue,night);
  }
  vec3 cabinet(vec2 uv){
    vec2 w=uv;
    float veins=paper(uv*vec2(.75,13.));
    float n=noise(uv*vec2(3.,194.)+veins);
    w.y+=.025*sin(uv.x*2.31+.55*uv.y)+.015*(veins-.5);
    float grainA=paper(w*vec2(1.,56.));
    float growth=fine(w.y+.014*veins+.64,560.);
    float lines=clamp(.12+.43*grainA+.088*n+.29*veins+.146*growth,0.,1.);
    return mix(vec3(.129,.042,.036),vec3(.549,.276,.158),lines);
  }
  vec3 reflections(vec3 r){
    float across=r.x-.26*r.z;
    float k=soft(5.75*(across+.56))+soft(3.7*(r.z+.115))*.24;
    k+=.7*soft(40.*(r.x-.87))+.46*soft(67.*(across+.27));
    float t=soft(4.81*(r.z+.74))+.28*soft(15.*(r.z-.68));
    return k*mix(vec3(1.,.792,.546),vec3(.35,.733,1.),night)
      +t*mix(vec3(.83,.856,1.),vec3(1.,.281,.156),night);
  }
`;
// Keep the vertex outputs paired with the actual surface inputs. In
// particular the soft shadows and lamp halos need texture coordinates only.
const surfaceVertex = `
  varying vec3 local,P,N;
  void surface(){
    local=position;
    N=normalize(mat3(modelMatrix)*normal);
    P=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  }`;
const vertex = surfaceVertex + `void main(){surface();}`;
const vertexPart =
  surfaceVertex +
  `
  attribute float materialId;
  varying vec2 st;
  varying float part;
  void main(){st=uv;part=materialId;surface();}`;
const flatVertex = `
  varying vec2 st;
  void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;
const tableVertex = `
  varying vec3 P;
  void main(){
    P=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
  }`;

const coverPrint = `
vec3 jacket(vec2 uv,float serial){
  float seed=floor(serial);
  float kind=mod(seed,4.);
  vec2 q=uv-.5;
  float edge=max(abs(q.x),abs(q.y));
  float worn=smoothstep(.482,.499,edge+grain()*.011);
  float frame=1.-smoothstep(.0002,.0017,abs(edge-.461));
  float t=seed*13.4;
  vec2 art=uv*1.051-.026;
  float sunX=.36+.32*hash(vec2(seed,5.17));
  vec3 shade=vec3(.095,.127,.198),col;
  float sun;
  if(kind<.5){
    // A saffron sunset cut into horizontal linocut lines.
    vec2 d=art-vec2(sunX,.581);
    sun=circle(d,.132);
    col=mix(vec3(1.,.707,.423),vec3(.602,.247,.161),smoothstep(.31,.97,art.y));
    col+=vec3(.158,.126,.147)*paper(art*vec2(5.,15.)+seed);
    col=mix(col,vec3(1.,.94,.668),sun);
    for(int i=0;i<4;i++){
      float k=float(i);
      float hills=paper(vec2(art.x*(4.9+k*.51)+t,11.7*k+2.601));
      float valley=pow(abs(art.x-.57),1.25);
      float h=.54-.083*k+valley*.31+.267*(hills-.5);
      vec3 rock=mix(vec3(.769,.313,.186),vec3(.066,.115,.234),.13+k*.271);
      col=mix(col,rock,smoothstep(-.002,.002,h-art.y));
    }
    if(art.y<.29){
      float h=art.y/.29;
      float r=noise(vec2(art.x*7.+t,art.y*182.));
      vec3 sea=mix(vec3(.034,.103,.173),vec3(.138,.429,.47),h);
      float path=soft((art.x-sunX+.135*(r-.5))*(8.+h*7.));
      float foam=smoothstep(.43,.84,r)*(.18+.76*path);
      col=mix(sea,vec3(1.,.823,.408),foam+path*.56);
      col+=.068*fine(art.y,1088.);
    }
  }else if(kind<1.5){
    // A planet, partly eclipsed by the seam of its own orbit.
    vec2 p=q*mat2(.872,-.49,.49,.872);
    float radial=length(p),ring=length(p*vec2(1.,3.88));
    col=mix(vec3(.101,.112,.272),vec3(.433,.286,.588),smoothstep(-.48,.57,p.y+paper(p*4.+t)*.21));
    col+=.68*step(.996,hash(floor(p*123.18)+t));
    float globe=circle(art-vec2(.49,.5),.28);
    float system=smoothstep(.282,.288,ring)*(1.-smoothstep(.498,.503,ring));
    vec3 planet=mix(vec3(.922,.768,.573),vec3(.938,.332,.268),smoothstep(-.16,.19,p.x));
    planet=mix(planet,shade,smoothstep(.042,.319,p.x+.076*noise(q*vec2(1.,90.))));
    col=mix(col,planet,globe);
    col+=vec3(.882,.519,.139)*soft((radial-.27)*184.);
    float gap=1.-smoothstep(.407,.412,ring)*(1.-smoothstep(.421,.426,ring));
    col=mix(col,vec3(.986,.808,.579)*(.84+.16*fine(ring,414.)),system*gap*(1.-globe*step(0.,p.y)));
    col+=.83*circle(art-vec2(.872,.77),.063);
  }else if(kind<2.5){
    // Green hills in high summer, with a small amber kite.
    vec2 d=art-vec2(.69,.67);
    col=mix(vec3(.772,.909,.754),vec3(.211,.54,.55),art.y);
    float skyInk=paper(art*vec2(7.,16.)+t);
    col=mix(col,vec3(.982,.957,.731),smoothstep(.56,.69,skyInk+.24*(.7-art.y)));
    col+=.08*fine(q.x-q.y*.53,417.);
    for(int j=0;j<5;j++){
      float h=float(j);
      float x=art.x+seed+1.6*h;
      float y=.469-.090*h+.076*sin(5.7*x)+.09*(paper(vec2(5.*x,t*.08))-.5);
      vec3 green=mix(vec3(.708,.799,.321),vec3(.016,.241,.256),h*.22);
      col=mix(col,green,smoothstep(-.002,.003,y-art.y));
    }
    d*=mat2(.92,-.39,.39,.92);
    col=mix(col,d.x>0.?vec3(.847,.251,.161):vec3(1.,.628,.13),1.-smoothstep(.102,.106,abs(d.x)+abs(d.y*.67)));
    float tail=abs(d.x+.042*sin(34.*d.y+1.84)*smoothstep(.154,.23,-d.y));
    col+=vec3(.99,.591,.126)*.8*soft(tail*214.)*step(-.621,d.y)*step(d.y,-.149);
  }else{
    // Two ink-blue currents and the paper left between them.
    col=vec3(.952,.862,.666);
    float sun0=circle(art-vec2(.354,.665),.174);
    col=mix(col,vec3(.922,.281,.182),sun0);
    for(int j=0;j<5;j++){
      float k=float(j);
      float z=.515-.074*k-art.y+.097*sin(6.*art.x+2.2*k+t)+.031*sin(15.1*art.x-2.14*k);
      vec3 ocean=mix(vec3(.236,.61,.671),vec3(.049,.156,.302),k*.246);
      ocean+=max(0.,fine(z,448.)-.85)*.64;
      col=mix(col,ocean,smoothstep(.0,.005,z));
      col+=.133*soft(z*66.);
    }
  }
  col+=vec3(.34,.329,.318)*frame*.46;
  col=mix(col,vec3(.937,.84,.713),worn*.44);
  col*=.935+.065*noise(uv*vec2(667.,527.)+seed);
  // Registration stripe and a small series of punched numbers on the back edge.
  if(uv.x<.026)col*=.68+.36*soft((uv.x-.011)*175.);
  if(uv.y>.903&&uv.y<.934&&uv.x>.063&&uv.x<.207)col=mix(col,vec3(.908,.884,.791),.53+.43*step(.41,hash(vec2(floor(uv.x*354.),seed))));
  return col;
}
`;

// Static parts of the player share a draw. The tone arm, record and sleeves keep their own transforms.
const hardFinish =
  math +
  `
  varying vec3 P,N,local;
  varying vec2 st; varying float part;
  uniform float on,arm;
  void main(){
    vec3 n=normalize(N),e=normalize(cameraPosition-P);
    vec3 r=reflect(-e,n);
    vec3 light=normalize(vec3(-.63,1.17,-.485));
    float d=clamp(dot(n,light),0.,1.);
    float edge=pow(1.-abs(dot(n,e)),3.);
    vec3 shine=reflections(r);
    float trim=smoothstep(.0,.35,n.y);
    float teeth=fine(atan(local.z,local.x)*.985,161.);
    vec3 color=vec3(.041,.038,.042);
    if(part<.5){
      color=cabinet(local.xz+local.y*1.8);
      color*=.59+.41*clamp((P.y+.02)*2.,.0,1.);
      color*=.69+.31*trim;
    }else if(part<1.5){
      float linen=noise(P.xz*341.);
      color=vec3(.086,.078,.081)+linen*.034+.027*edge;
    }else if(part<2.5){
      color=vec3(.213,.188,.163);
      color+=shine*.72+.18*trim+.149*edge;
      color*=.88+.12*fine(local.x*.53+local.z,1273.);
    }else if(part<3.5){
      color=vec3(.497,.264,.096)+vec3(1.,.718,.321)*(shine*.8+.19*edge+.12*trim);
      color+=vec3(.148,.128,.089)*noise(P.xz*288.);
    }else if(part<4.5){
      color=vec3(.048,.061,.073)+.294*shine+.155*edge;
    }else if(part<5.5){
      color=vec3(.11,.116,.127)+shine*.3;
      color+=mix(vec3(.301,.245,.187),vec3(.094,.133,.189),night)*teeth;
    }else if(part<6.5){
      color=mix(vec3(.22,.086,.029),vec3(.972,.369,.019),.48+on*.45);
    }else if(part<7.5){
      color=vec3(.792,.574,.318);
      float m=fract(st.x*24.);
      color*=1.-.76*(1.-smoothstep(.076,.111,abs(m-.5)))*step(.41,st.y)*step(st.y,.89);
      float l=abs(st.x-.437-(.12*sin(3.*time)+.092*noise(vec2(time*5.4,4.93)))*on-(st.y-.5)*.14);
      color*=1.-.84*soft(l*59.);
    }else if(part<8.5){
      float grainA=noise(P.xz*163.);
      float grainB=noise(P.xz*117.);
      color=vec3(.15,.203,.194)+.211*edge+.039*grainA+.025*grainB;
      vec2 p=local.xz-vec2(-.572,0.);
      float body=1.-smoothstep(1.98,2.318,length(p-vec2(.183,.12)));
      float collar=1.-smoothstep(.26,.681,length(local.xz-vec2(2.29,-1.243)));
      vec2 dir=vec2(sin(arm),cos(arm));
      vec2 off=local.xz-vec2(2.20,-1.161);
      float across=length(off-dir*clamp(dot(off,dir),-.51,2.491));
      float stylus=soft(6.*length(off-dir*2.63+vec2(.213,.098)));
      float dial=soft(4.7*length(local.xz-vec2(1.795,.982)))+soft(4.7*length(local.xz-vec2(2.6,.99)));
      color*=1.-.59*min(1.,.86*body+collar+soft(across*10.)+.86*stylus+.8*dial);
      color+=vec3(.473,.189,.046)*soft(4.33*distance(local.xz,vec2(2.5,.3)));
      color+=vec3(.12,.084,.058)*soft(3.*distance(local.xz,vec2(2.18,1.897)));
      color+=.029*noise(P.xz*42.);
    }else color=vec3(.78,.829,.795)*(.69+.3*teeth);
    if(part<6.||part>8.){
      color*=.54+.398*d;
      color*=fillLight(P);
    }else color+=vec3(.102,.041,.016)*on;
    gl_FragColor=vec4(color+.017*grain(),1.);
  }
`;
type V = [number, number, number];
function builder() {
  const batch: T.BufferGeometry[] = [];
  const part = (shape: T.BufferGeometry, center: V, kind: number, rotation?: V) => {
    let g = shape;
    if (shape.index) {
      g = shape.toNonIndexed();
      shape.dispose();
    }
    if (rotation) g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rotation)));
    g.translate(...center);
    g.setAttribute(
      'materialId',
      new T.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(kind), 1),
    );
    batch.push(g);
  };
  const box = (size: V, center: V, kind: number, radius = 0.0, angle?: V) => {
    const geo = radius ? new RoundedBoxGeometry(...size, 2, radius) : new T.BoxGeometry(...size);
    part(geo, center, kind, angle);
  };
  const cylinder = (r: number, h: number, center: V, kind: number, count = 40, angle?: V) =>
    part(new T.CylinderGeometry(r, r, h, count), center, kind, angle);
  const tube = (points: V[], r: number, kind: number) =>
    part(
      new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 28, r, 14, false),
      [0, 0, 0],
      kind,
    );
  const geometry = () => {
    const g = mergeGeometries(batch);
    batch.forEach((v) => v.dispose());
    batch.length = 0;
    return g;
  };
  return { box, cylinder, tube, geometry };
}

const platterX = -0.572;
function chassis() {
  const { box, cylinder, geometry } = builder();
  for (const x of [-2.37, 2.37])
    for (const z of [-1.78, 1.78]) {
      cylinder(0.197, 0.133, [x, 0.081, z], 1);
      cylinder(0.208, 0.061, [x, 0.131, z], 3);
    }
  box([5.82, 0.37, 4.68], [0, 0.312, 0], 0, 0.104);
  box([5.712, 0.069, 4.556], [0, 0.515, 0], 3, 0.028);
  box([5.668, 0.062, 4.512], [0, 0.55, 0], 8, 0.021);
  for (const x of [-2.691, 2.691])
    for (const z of [-2.107, 2.107]) {
      cylinder(0.056, 0.015, [x, 0.589, z], 2, 20);
      box([0.076, 0.004, 0.011], [x, 0.598, z], 1, 0, [0, (x + z) * 7.32, 0]);
    }
  cylinder(2.075, 0.05, [platterX, 0.606, 0], 1, 160);
  cylinder(2.057, 0.098, [platterX, 0.68, 0], 5, 216);
  cylinder(2.06, 0.018, [platterX, 0.729, 0], 3, 216);
  cylinder(2.035, 0.043, [platterX, 0.754, 0], 1, 216);
  cylinder(0.059, 0.25, [platterX, 0.865, 0], 2, 28);
  cylinder(0.09, 0.032, [platterX, 0.841, 0], 3, 36);
  // Isolation collar and shock-absorbing plinth.
  for (const [radius, h, y, material] of [
    [0.462, 0.026, 0.612, 1],
    [0.412, 0.15, 0.688, 2],
    [0.382, 0.036, 0.774, 3],
    [0.342, 0.18, 0.866, 4],
    [0.206, 0.219, 1.026, 2],
  ]) {
    cylinder(radius, h, [2.029, y, -1.331], material);
  }
  // Rim dots, two illuminated meters, speed selector and cue lever.
  for (let i = 0; i < 105; i++) {
    const a = (i * 6.283) / 105;
    cylinder(0.013, 0.007, [platterX + 2.002 * Math.sin(a), 0.779, 2.002 * Math.cos(a)], 2, 6);
  }
  for (const x of [1.815, 2.337]) {
    box([0.463, 0.074, 0.349], [x, 0.617, 1.903], 1, 0.023);
    box([0.386, 0.014, 0.263], [x, 0.659, 1.903], 7);
    for (const dz of [-0.143, 0.143]) box([0.435, 0.021, 0.018], [x, 0.666, 1.903 + dz], 3);
  }
  for (const x of [1.704, 2.491]) {
    cylinder(0.121, 0.029, [x, 0.603, 0.924], 1);
    cylinder(0.094, 0.127, [x, 0.668, 0.924], 2);
    cylinder(0.084, 0.011, [x, 0.736, 0.924], 4);
    box([0.017, 0.009, 0.047], [x, 0.745, 0.875], 9);
  }
  box([0.177, 0.121, 0.459], [2.506, 0.621, -0.206], 1, 0.016);
  box([0.043, 0.018, 0.39], [2.506, 0.696, -0.206], 2);
  box([0.177, 0.091, 0.107], [2.506, 0.741, -0.122], 3, 0.012);
  cylinder(0.049, 0.017, [2.503, 0.609, 0.302], 6, 24);
  box([0.16, 0.34, 0.135], [2.074, 0.751, 0.693], 4, 0.021);
  box([0.24, 0.122, 0.211], [2.074, 0.956, 0.693], 1, 0.03);
  box([0.133, 0.065, 0.131], [2.074, 1.011, 0.693], 2, 0.013);
  for (let i = 0; i < 11; i++) {
    box([0.101, 0.012, 0.015], [1.36 + i * 0.101, 0.591, 2.157], 2);
  }
  box([0.605, 0.014, 0.144], [-2.116, 0.59, 1.842], 3, 0.006);
  box([0.069, 0.004, 0.083], [-2.363, 0.6, 1.843], 4);
  for (let i = 0; i < 14; i++) {
    box([0.008 + (i % 3) * 0.003, 0.004, 0.03 + (i % 5) * 0.011], [-2.275 + i * 0.03, 0.603, 1.849], 1);
  }
  return geometry();
}

function tonearm() {
  const { box, cylinder, tube, geometry } = builder();
  cylinder(0.214, 0.35, [0, 0.026, 0], 4);
  cylinder(0.234, 0.116, [0, 0.179, 0], 3);
  cylinder(0.183, 0.069, [0, 0.24, 0], 2);
  cylinder(0.098, 0.016, [0, 0.284, 0], 4);
  box([0.13, 0.017, 0.018], [0, 0.296, 0], 2);
  const roll: V = [Math.PI * 0.5, 0, 0];
  cylinder(0.048, 0.549, [0, 0.053, -0.377], 2, 32, roll);
  cylinder(0.149, 0.331, [0, 0.053, -0.497], 4, 36, roll);
  for (const z of [-0.34, -0.46, -0.497, -0.535, -0.659]) cylinder(0.151, 0.019, [0, 0.053, z], 2, 40, roll);
  cylinder(0.058, 1.97, [0, 0.053, 1.026], 2, 32, roll);
  for (const z of [0.304, 0.352, 0.461, 1.861, 1.92]) cylinder(0.074, 0.031, [0, 0.053, z], 3, 36, roll);
  tube(
    [
      [0, 0.053, 1.963],
      [0, 0.05, 2.181],
      [-0.104, 0.048, 2.32],
      [-0.155, 0.04, 2.534],
    ],
    0.055,
    2,
  );
  box([0.251, 0.102, 0.425], [-0.163, 0.032, 2.573], 4, 0.032, [0, -0.152, 0]);
  box([0.205, 0.039, 0.36], [-0.163, 0.097, 2.576], 3, 0.021, [0, -0.152, 0]);
  box([0.167, 0.129, 0.23], [-0.163, -0.083, 2.65], 1, 0.019);
  box([0.154, 0.082, 0.12], [-0.168, -0.13, 2.724], 6, 0.009);
  tube(
    [
      [-0.17, -0.131, 2.71],
      [-0.198, -0.178, 2.733],
      [-0.178, -0.193, 2.777],
    ],
    0.009,
    2,
  );
  tube(
    [
      [-0.087, 0.021, 2.631],
      [0.072, 0.093, 2.576],
      [0.148, 0.109, 2.547],
    ],
    0.017,
    2,
  );
  for (const x of [-0.223, -0.097]) cylinder(0.019, 0.012, [x, 0.121, 2.54], 1, 12);
  return geometry();
}

const pressed =
  math +
  `
 varying vec3 P,N,local;
 uniform float phase,spin,number,on,loaded,grooveAt;
 uniform float arm;
 void main(){
   vec2 p=local.xz;
   float d=length(p);
   float a=atan(p.x,p.y);
   vec3 toEye=normalize(cameraPosition-P);
   vec3 worldN=normalize(N);
   float dotLight=clamp(dot(worldN,toEye),.0,1.);
   float side=1.-smoothstep(.0,.22,worldN.y);
   float groove=fine(d,1634.);
   float brush=fine(d+.00058*sin(a*6.+spin),529.);
   float ribs=fine(d-.0018*sin(a+spin),138.);
   float gap=pow(.5+.5*cos((d-.34)*22.),21.);
   float flare=cos(2.*(a-.39+.031*sin(3.*spin)+.24*phase+.22*toEye.x-.36*toEye.z));
   float shine=pow(max(0.,flare),17.)*.59+pow(max(.0,flare),3.)*.39;
   float cold=pow(max(0.,cos(2.*(a+1.01+.17*night)+.023*cos(spin))),6.);
   float etching=noise(vec2(17.*(a+spin),d*214.));
   vec3 vinyl=vec3(.045,.041,.064)+vec3(.041,.038,.047)*groove+.037*brush+.028*ribs;
   vec3 ref=mix(vec3(1.,.793,.613),vec3(.872,.368,.213),night)*shine*.536+vec3(.174,.337,.491)*cold*.53;
   vinyl+=ref*(.39+.22*etching+.21*groove+.14*ribs+.11*brush);
   vinyl+=.128*(1.-dotLight)+vec3(.069,.061,.044)*soft((d-1.42)*6.)*shine;
   float needled=pow(max(0.,sin(4.*a+2.91*spin)),9.);
   vinyl+=vec3(.073,.062,.047)*shine*needled*on;
   vinyl=mix(vinyl,vinyl*.46,gap*.72);
   vinyl+=vec3(.137,.161,.22)*soft((d-1.898)*112.);
   vinyl*=1.-.58*(1.-smoothstep(.524,.571,d));
   // The little ink sun on the paper label rotates with the record.
   float theta=a+spin;
   vec2 q=vec2(sin(theta),cos(theta))*d;
   float hue=mod(number,4.);
   vec3 tint=hue<.5?vec3(.853,.337,.112):hue<1.5?vec3(.483,.326,.638):hue<2.5?vec3(.119,.564,.569):vec3(.833,.482,.213);
   vec3 label=mix(vec3(.184,.196,.223),tint,loaded);
   label=mix(label,vec3(.981,.846,.622),circle(q-vec2(.0,-.161),.097)*loaded);
   label+=.18*soft((d-.421)*66.)+.08*soft((d-.192)*173.);
   if(q.y>.061&&q.y<.209&&abs(q.x)<.28){
     float line=fract(q.y*36.);
     label*=1.-.74*step(.54,line)*step(.55,noise(floor(q*vec2(175.,36.))));
   }
   label*=1.-.31*soft((d-.078)*132.);
   vinyl=mix(vinyl,label*fillLight(P),1.-smoothstep(.451,.465,d));
   // The tonearm's shadow travels across the grooves as the needle swings inward.
   vec2 armBase=vec2(2.029+.572,-1.331);
   vec2 axis=vec2(sin(arm),cos(arm));
   vec2 v=p-armBase-vec2(.132,.104);
   float across=length(v-axis*clamp(dot(v,axis),.0,2.617));
   vinyl*=1.-.55*soft(9.*across);
   vinyl*=1.-.2*exp(-4.*distance(v,axis*2.66));
   vinyl+=pulse*vec3(.471,.181,.046)*soft(32.*(d-mix(grooveAt,1.97,phase)));
   gl_FragColor=vec4(vinyl*(1.-.73*side)+grain()*.021,1.);
 }`;

const wood =
  math +
  `
  varying vec3 P;
  void main(){
    vec2 q=P.xz;
    float seam=abs(fract((q.y+.6)/1.62)-.5);
    vec3 day=cabinet(q*vec2(.55,.85)+vec2(0.,floor((q.y+.6)/1.62)*23.993));
    day*=.87+.092*noise(vec2(floor(q.y/.143),1.74));
    day*=1.-.34*soft(seam*290.);
    float v=1.-.71*smoothstep(3.61,10.,length(q*vec2(.69,1.)));
    vec3 beam=fillLight(P);
    vec3 c=day*beam*.80;
    float shade=.5+.5*cos(q.x*6.8+q.y*2.7+time*.08);
    float mottling=paper(q*.93+vec2(.17*sin(time*.353),.143*cos(time*.42)));
    c*=.74+.26*smoothstep(.36,.73,mottling)+.106*shade;
    c+=.213*vec3(.068,.178,.287)*night;
    c+=vec3(.053,.227,.332)*night*soft((q.x+q.y*.7+2.62)*1.35);
    gl_FragColor=vec4(c*v+vec3(.016,.015,.028)+grain()*.017,1.);
  }
`;

const softEdge = `
  varying vec2 st;
  uniform float strength;
  void main(){
     vec2 p=abs(st-.5)-vec2(.335,.316);
     float dist=length(max(p,vec2(0.)))+min(max(p.x,p.y),0.);
     gl_FragColor=vec4(.024,.017,.027,strength*(1.-smoothstep(-.08,.16,dist)));
  }
`;

const lanterns =
  math +
  `
 varying vec2 st;
 void main(){
  float r=length(st-.5);
  gl_FragColor=vec4(1.,.378,.081,(.28+night*.22)*exp(-9.2*r));
 }
`;
function penumbra(parent: T.Object3D, center: V, size: [number, number], alpha: number) {
  const strength = { value: alpha };
  const base = new T.Mesh(
    new T.PlaneGeometry(...size),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { strength },
      vertexShader: flatVertex,
      fragmentShader: softEdge,
    }),
  );
  base.position.set(...center);
  base.rotation.x = -Math.PI * 0.5;
  parent.add(base);
  return { base, strength };
}

const rearSleeves =
  math +
  `
  varying vec3 P; varying vec2 st; varying float seed;
  void main(){
    float hue=hash(vec2(seed,2.32));
    vec3 c=hue<.189?vec3(.698,.263,.172):hue<.52?vec3(.072,.333,.326):hue<.698?
        vec3(.872,.654,.473):vec3(.122,.119,.19);
    float h=st.y+.041*sin(seed);
    if(h>.74&&h<.813)c=mix(c,vec3(.982,.828,.626),.84);
    if(h>.12&&h<.52)c+=.21*step(.42,hash(vec2(floor(91.*h),seed)));
    c*=.32+.31*soft((st.x-.39)*2.7);
    c*=.57+.43*smoothstep(.0,.79,h);
    c*=.91+.09*sin(seed*6.3);
    gl_FragColor=vec4(c*fillLight(P)+grain()*.03,1.);
  }
`;
function collectionShelf(parent: T.Object3D, uniforms: Uniforms) {
  const casing = new T.BoxGeometry(1, 1, 1);
  const shelf = new T.InstancedMesh(
    casing,
    new T.ShaderMaterial({
      uniforms,
      fragmentShader: rearSleeves,
      vertexShader: `varying vec3 P; varying vec2 st;varying float seed;
    void main(){
      P=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      st=uv;seed=float(gl_InstanceID)*2.813;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`,
    }),
    100,
  );
  shelf.frustumCulled = false;
  const stamp = new T.Object3D();
  const shade = penumbra(parent, [0, 0.007, 0], [1, 1], 0.74);
  parent.add(shelf);
  const lift = new Float32Array(100);
  let last = -1;
  return (total: number, from: number, count: number, narrow: boolean, dt: number, instant: boolean, z: number) => {
    const n = Math.min(100, total);
    const thick = narrow ? 0.055 : 0.092;
    const left = thick * (n - 1) * -0.5;
    if (n !== last) {
      lift.fill(0, n);
      last = n;
    }
    let present = 0;
    for (let i = 0; i < n; i++) {
      const wanted = Number(i < from || i >= from + count);
      const v = (lift[i] = instant ? wanted : T.MathUtils.damp(lift[i], wanted, 6, dt));
      if (v > 0.002) present++;
      const height = (0.986 + 0.068 * Math.sin(i * 7.731) + 0.049 * Math.cos(i * 0.871)) * v;
      stamp.position.set(left + thick * (i + 0.04 * Math.sin(i)), height * 0.5, z + 0.048 * Math.sin(8.17 * i));
      stamp.scale.set(thick * 0.92, Math.max(0.0001, height), 1.34 * Math.max(0.001, v));
      stamp.rotation.set(0, 0.021 * Math.sin(i), 0.016 * Math.cos(i * 3.77));
      stamp.updateMatrix();
      shelf.setMatrixAt(i, stamp.matrix);
    }
    shelf.count = n;
    shelf.visible = present > 0;
    shelf.instanceMatrix.needsUpdate = true;
    shade.base.position.set(0.07, 0.009, z + 0.36);
    shade.base.scale.set(Math.max(0.02, n * thick * 1.23), 2.5, 1);
    shade.base.visible = shelf.visible;
  };
}

type Uniforms = Record<string, T.IUniform<number>>;
function jacketModel(parent: T.Group, uniforms: Uniforms) {
  const number = { value: 0 },
    held = { value: 0 };
  const product = new T.Group();
  const cover = new T.Mesh(
    new RoundedBoxGeometry(1, 0.022, 1, 2, 0.009),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, serial: number, held },
      vertexShader: vertex,
      fragmentShader:
        math +
        coverPrint +
        `
    varying vec3 local,P,N;
    uniform float serial,held;
    void main(){
      vec2 uv=vec2(.5+local.x,.5-local.z);
      vec3 printColor=jacket(uv,serial);
      float edge=1.-smoothstep(.003,.015,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
      printColor*=mix(vec3(1.),fillLight(P),.62-.19*held);
      printColor+=.046*grain()+edge*.071+.021*held;
      printColor*=.68+.32*max(0.,N.y);
      gl_FragColor=vec4(printColor,1.);
    }`,
    }),
  );
  // A strip of successive exposures is tucked inside the jacket. Use
  // the same printing plate as the cover throughout the blue hour.
  const insert = new T.Mesh(
    new RoundedBoxGeometry(0.436, 0.006, 0.964, 2, 0.002),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, serial: number, held },
      vertexShader: vertex,
      fragmentShader:
        math +
        coverPrint +
        `
      varying vec3 local,P,N;
      uniform float serial,held;
      void main(){
        vec2 q=vec2(local.x-.049,.5-local.z);
        float row=clamp(floor(3.*q.y),0.,2.);
        vec2 frame=vec2(q.x,q.y-(row+.5)/3.);
        float edge=max(abs(frame.x),abs(frame.y));
        vec3 stock=vec3(.976,.891,.717);
        vec3 c=stock*(.936+.079*noise(q*vec2(87.,411.)));
        if(edge<.14){
          vec2 uv=.5+frame/.28;
          float dusk=1.-row*.5;
          vec3 col=jacket(uv,serial);
          vec3 twilight=mix(vec3(.064,.086,.241),vec3(.137,.323,.519),uv.y);
          col=mix(col,(.29*col+.65*twilight)+vec3(.28,.26,.15)*pow(max(.0,col.y),4.),dusk);
          float stars=step(.995,hash(floor(uv*53.)+serial));
          col+=stars*step(.57,uv.y)*dusk*vec3(.66,.78,.94);
          c=mix(col,vec3(.097,.075,.092),smoothstep(.132,.139,edge));
        }
        float freeEdge=local.x-.22+.37*held;
        c*=.601+.399*smoothstep(.015,.138,freeEdge);
        c*=mix(vec3(1.),fillLight(P),.38);
        gl_FragColor=vec4(c+grain()*.061,1.);
      }`,
    }),
  );
  const shade = penumbra(parent, [0.063, 0.015, 0.02], [1.41, 1.375], 0.85);
  product.add(cover, insert);
  parent.add(product);
  return { anchor: product, number, held, product, insert, shade };
}

const spreading = [
  [[-3.34, 0.01, 2.695, -0.111]],
  [
    [-3.63, -0.97, 2.275, 0.194],
    [-2.94, 0.909, 2.193, -0.131],
  ],
  [
    [-4.046, -0.92, 1.993, 0.211],
    [-2.644, -0.169, 1.927, -0.081],
    [-3.434, 1.135, 2.144, -0.156],
  ],
  [
    [-4.06, -1.18, 1.872, 0.151],
    [-2.45, -0.94, 1.772, -0.117],
    [-4.21, 0.73, 1.841, -0.088],
    [-2.609, 0.976, 1.812, 0.104],
  ],
];
const laidOut = [
  [[0, 2.169, 2.969, -0.164]],
  [
    [-1.139, 2.08, 2.32, 0.148],
    [1.16, 2.04, 2.27, -0.199],
  ],
  [
    [-1.735, 1.89, 1.843, 0.098],
    [0.002, 2.51, 1.901, -0.096],
    [1.718, 1.918, 1.848, -0.217],
  ],
  [
    [-1.68, 1.914, 1.54, 0.267],
    [-0.41, 2.27, 1.54, -0.075],
    [0.76, 1.819, 1.61, 0.16],
    [1.863, 2.39, 1.55, -0.26],
  ],
];

export default function createPressing(): SceneView {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(39, 1, 0.024, 144);
  const time = { value: 0 },
    night = { value: 0 },
    pulse = { value: 0 },
    phase = { value: 0 },
    on = { value: 0 };
  const spin = { value: 0 },
    number = { value: 0 },
    grooveAt = { value: 0 },
    arm = { value: 0 };
  const loaded = { value: 0 };
  const uniforms = { time, night, pulse, phase, on, arm, loaded };
  const deck = new T.Group();
  const table = new T.Mesh(
    new T.PlaneGeometry(82, 64),
    new T.ShaderMaterial({ uniforms, vertexShader: tableVertex, fragmentShader: wood }),
  );
  table.rotation.x = -Math.PI * 0.5;
  scene.add(table, deck);
  const base = new T.ShaderMaterial({ vertexShader: vertexPart, fragmentShader: hardFinish, uniforms });
  const caseWork = new T.Mesh(chassis(), base);
  const cueArm = new T.Mesh(tonearm(), base);
  cueArm.position.set(2.029, 1.039, -1.331);
  const disc = new T.Mesh(
    new T.CylinderGeometry(1.949, 1.947, 0.042, 192),
    new T.ShaderMaterial({
      uniforms: { ...uniforms, spin, number, arm, grooveAt },
      vertexShader: vertex,
      fragmentShader: pressed,
    }),
  );
  disc.position.set(platterX, 0.804, 0);
  deck.add(caseWork, cueArm, disc);
  penumbra(deck, [0.248, 0.022, 0.26], [7.41, 6.69], 0.87);
  penumbra(deck, [0.048, 0.024, 0.072], [6.97, 5.718], 0.86);
  const glow = new T.Mesh(
    new T.PlaneGeometry(2.1, 1.4),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms,
      vertexShader: flatVertex,
      fragmentShader: lanterns,
    }),
  );
  glow.rotation.x = -Math.PI * 0.5;
  glow.position.set(2.039, 0.769, 1.853);
  deck.add(glow);
  const spacing = groupFraming(1);
  const collection = createEnsemble(scene, camera, 4, (parent) => jacketModel(parent, uniforms), false);
  const shelf = collectionShelf(scene, uniforms);
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), -0.825);
  const contact = new T.Vector3();
  let accent = -40,
    lastChoice = -1,
    speed = 0.071;
  return {
    scene,
    camera,
    targets: collection.targets,
    ring: { frame: disc, radius: 1.948 },
    press(pointer) {
      ray.setFromCamera(pointer, camera);
      if (!ray.ray.intersectPlane(plane, contact)) return;
      deck.worldToLocal(contact);
      const radius = Math.hypot(contact.x - platterX, contact.z);
      if (radius < 2.01) {
        grooveAt.value = radius;
        accent = time.value;
      }
    },
    update(f) {
      const w = f.walk,
        dt = f.dt;
      const group = f.cue;
      const count = group?.count ?? 0,
        total = group?.total ?? 0,
        first = group?.start ?? 0;
      const focus = group?.focus ?? -1,
        hover = group?.hover ?? -1;
      const chosen = first + Math.max(0, focus >= 0 ? focus : hover);
      const narrow = camera.aspect < 0.94;
      const active = spacing(f);
      time.value = f.time;
      loaded.value = active;
      night.value = T.MathUtils.smootherstep(w, 0.09, 1);
      if (chosen !== lastChoice) {
        if (lastChoice >= 0 && focus >= 0) {
          grooveAt.value = 0;
          accent = f.time;
        }
        lastChoice = chosen;
      }
      const age = f.time - accent;
      phase.value = Math.min(1, age / 1.08);
      pulse.value = f.reduced
        ? 0
        : T.MathUtils.smootherstep(age, 0.0, 0.125) * (1 - T.MathUtils.smootherstep(age, 0.38, 1.09));
      const target = focus >= 0 ? 1 : 0;
      on.value = f.reduced ? target : T.MathUtils.damp(on.value, target, 5.9, dt);
      speed = T.MathUtils.damp(speed, 0.069 * active + on.value * 3.41, 3.64, dt);
      spin.value = f.reduced ? 0 : (spin.value + speed * dt) % (2 * Math.PI);
      number.value = chosen;
      const shallow = 1 - T.MathUtils.smoothstep(f.viewportHeight ?? 850, 541, 767);
      const dist = narrow
        ? Math.max(18.2 + 2.68 * shallow, 10.02 / camera.aspect)
        : Math.max(10.67 + 0.77 * shallow, (16.78 + 1.32 * shallow) / camera.aspect);
      const join = f.crossing === 'ring' ? f.enter : 0;
      const angle = (narrow ? 1.02 : 0.872) + w * 0.193 - join * (0.523 + 0.142 * w);
      const pan = f.pan * (narrow ? 0.103 : 0.217);
      const centre = narrow ? 0.288 + 0.267 * shallow : 0.22 + 0.29 * shallow;
      const offsetX = (narrow ? 0 : -0.259 * active) + pan * 0.15;
      const orbit = narrow ? -0.053 - 0.035 * w : 0.087 - 0.27 * w;
      camera.position.set(
        offsetX + dist * Math.cos(angle) * Math.sin(orbit) + pan,
        dist * Math.sin(angle) + 0.174 * f.tilt + (f.enter - join) * 2.25,
        centre + dist * Math.cos(angle) * Math.cos(orbit) + 0.541 * f.enter,
      );
      camera.lookAt(offsetX, 0.28 + 0.083 * f.tilt, centre);
      deck.position.set(narrow ? 0 : 1.71 * active, 0, narrow ? -2.169 * active : 0);
      deck.rotation.y = narrow ? 0.061 : -0.096;
      arm.value = 0.064 - (0.51 + 0.153 * w) * on.value;
      cueArm.rotation.y = arm.value;
      cueArm.position.y = 1.039 + 0.08 * (1 - on.value) + Math.sin(Math.PI * on.value) * 0.126 + 0.024 * pulse.value;
      shelf(total, first, count, narrow, dt, !!f.reduced, narrow ? -5.42 : -3.79);
      collection.frame(
        f,
        (a, m) => {
          const row = (narrow ? laidOut : spreading)[m.count - 1][m.slot];
          const { x, y: z, z: span, w: rot } = m.layout(row[0], row[1], row[2], row[3]);
          const k = T.MathUtils.smootherstep(m.presence, 0, 1);
          const slide = (1 - k) * m.direction * (m.arriving ? -1 : 1);
          const lift = Math.min(1, 0.31 * m.hover + m.focus);
          const pull = T.MathUtils.smoothstep(lift, 0.112, 1);
          a.number.value = m.ordinal;
          a.held.value = pull;
          a.insert.visible = pull > 0.006;
          a.insert.position.set(0.28 + 0.37 * pull, -0.001, 0);
          a.product.position.set(
            x + slide * 0.49 - (narrow ? 0 : 0.13 * lift),
            0.029 + 0.056 * m.slot + 0.785 * lift,
            z - 0.82 * slide + (narrow ? 0.173 * lift : 0),
          );
          a.product.scale.setScalar(span * Math.max(0.0001, k));
          a.product.rotation.set(
            0.239 * lift,
            0.061 * Math.sin(m.ordinal * 7.4) + rot + 0.082 * lift + 0.49 * slide,
            -0.039 * lift,
          );
          a.shade.base.position.x = a.product.position.x + 0.076 + 0.149 * lift + span * 0.185 * pull;
          a.shade.base.position.z = a.product.position.z + 0.054 + 0.124 * lift;
          a.shade.base.rotation.order = 'YXZ';
          a.shade.base.rotation.y = a.product.rotation.y;
          const scale = span * k * (1 + 0.12 * lift);
          a.shade.base.scale.set((1.085 + 0.344 * pull) * scale, 1.065 * scale, 1);
          a.shade.strength.value = 0.82 - 0.44 * lift;
          return span * 0.399;
        },
        (goal, p, a) => {
          const span = a.product.scale.x;
          const distance =
            (narrow ? Math.max(4.74 + 0.59 * shallow, 2.42 / camera.aspect) : Math.max(3.15, 3.85 / camera.aspect)) *
            span;
          goal.eye.set(p.x + 0.068 * distance + pan, p.y + 0.91 * distance, p.z + 0.411 * distance);
          goal.aim.copy(p);
          goal.x = narrow ? 0.409 : 0.626;
          goal.y = narrow ? 0.348 + 0.012 * shallow : 0.478;
        },
      );
    },
    dispose: () => disposeScene(scene),
  };
}
