import * as T from 'three';
import { createEnsemble, type MotionFrame } from '@/scenes/ensemble';
import { gl, random } from './common';

// A strip of emulsion flexes in three dimensions. The photographed landscape inside it
// is drawn analytically. It has no access to the document or to any private attachment.
const celluloid =
  gl +
  `
varying vec2 st;
varying float k;
uniform float develop,number,angle,motif;
uniform vec3 exposure;
float ridge(vec2 p,float seed){
  float scale=.28+p.y*.04;
  float far=evFbm2(vec2(p.x*4.+seed,seed*6.14));
  float details=evFbm2(vec2(p.x*20.-seed,2.*seed));
  return scale*(far-.26)+.074*details;
}
float box(vec2 p,vec2 b,float r){
  vec2 q=abs(p)-b;
  return length(max(q,0.))+min(max(q.x,q.y),0.)-r;
}
float traceLine(vec2 p,vec2 a,vec2 b){
  vec2 v=b-a;
  return length(p-a-v*clamp(dot(p-a,v)/max(.0001,dot(v,v)),0.,1.));
}
vec3 printFrame(vec2 frame,float seed){
  float subject=motif>.5?motif:mod(floor(number)+1.,6.)+1.;
  bool comet=subject==2.,snow=subject==3.,wind=subject==4.;
  bool sky=subject==6.||subject==7.;
  bool dusk=comet||sky;
  float sw=fract(seed*.2167)*.31+.312;
  vec2 q=frame;
  float k=evFbm2(q*vec2(2.8,7.)+17.*seed+.4);
  vec3 day=mix(vec3(1.,.75,.42),exposure,smoothstep(.14,.83,q.y));
  if(dusk)day=mix(vec3(.303,.253,.451),vec3(.02,.053,.133),smoothstep(.23,.94,q.y));
  if(snow)day=mix(vec3(.791,.87,.963),vec3(.186,.49,.717),q.y);
  if(wind)day=mix(vec3(1.,.954,.731),vec3(.172,.63,.83),q.y);
  day=mix(day,vec3(.91,.827,.71),.19*k);
  float sun=length((q-vec2(sw,.631))*vec2(1.68,1.));
  day+=vec3(1.,.717,.339)*(.32*bell(sun*4.)+.97*(1.-smoothstep(.108,.114,sun)))*(comet?.0:wind?.16:1.);
  if(dusk){
    vec2 tiles=q*vec2(49.,27.);
    day+=.83*pow(evHash21(floor(tiles)+seed),22.)*bell(length(fract(tiles)-.5)*12.);
    if(comet){
      vec2 origin=vec2(.57-.27*sin(seed)+.053*sin(time*.18),.659+.06*sin(seed*.7));
      vec2 r=q-origin;
      float streak=max(.0,r.x);
      float ray=bell((r.y-.58*r.x)/(.012+.054*streak))*smoothstep(-.018,.02,r.x)*exp(-7.*streak);
      day+=vec3(.51,.82,1.)*(ray*.92+.66*bell(length(r)*29.)+1.68*bell(length(r)*94.));
    }else{
      float width=length((q-vec2(sw,.631))*mat2(1.,-.53,.24,2.5));
      day+=vec3(1.,.839,.49)*.83*bell((width-.132)*142.);
    }
  }
  float cloud=evFbm2(q*vec2(5.,19.)+seed+.4*k);
  day+=.136*(cloud-.52);
  float hi=.52+ridge(q,seed)*1.13;
  if(wind)hi-=.159;
  if(snow)hi+=.217*bell((q.x-.62)*5.3);
  hi-=.128*bell((q.x-sw)*5.);
  day=mix(day,exposure*.81+vec3(.39,.231,.149)+.042*cloud,1.-smoothstep(hi-.007,hi,q.y));
  if(snow){
    float snowDepth=hi-q.y;
    vec3 cliff=mix(vec3(.124,.251,.419),vec3(.938,.953,1.),smoothstep(.46,.6,cloud+.6*k-snowDepth*1.95));
    day=mix(day,cliff,smoothstep(.0,.004,snowDepth));
  }
  float mid=.326+ridge(q,seed*1.81)+.087*sin(q.x*5.+seed);
  day=mix(day,exposure*.6+vec3(.19,.131,.106)+.041*k,1.-smoothstep(mid,mid+.005,q.y));
  float sea=evNoise2(vec2(q.x*9.+q.y*9.,q.y*141.));
  vec3 water=mix(exposure*.54,day*.81+.19,sea*.69+.16);
  water+=vec3(1.,.656,.282)*bell((q.x-sw+(k-.5)*.3)*21.)*smoothstep(.41,.76,sea);
  day=mix(day,water,1.-smoothstep(.28,.285,q.y));
  if(wind){
    float field=.286+.073*sin(4.8*q.x+.131*seed)+.061*k;
    day=mix(day,mix(vec3(.104,.283,.205),vec3(.692,.761,.27),sea),smoothstep(-.01,.0,field-q.y));
    vec2 r=q-vec2(sw,.651+.041*sin(time*.32+seed));
    r.x-=.33*r.y;
    float paper=abs(r.x)*1.73+abs(r.y);
    day=mix(day,r.x<0.?vec3(.867,.181,.095):vec3(1.,.85,.653),1.-smoothstep(.078,.082,paper));
    day=mix(day,vec3(.908,.445,.13),1.-smoothstep(.003,.008,traceLine(r,vec2(.0,-.078),vec2(-.18,-.34))));
  }
  float nearEdge=.026+ridge(q,91.+seed)+.195*bell((q.x-.12)*6.5);
  return mix(day,vec3(.023,.044,.069)+.12*exposure,1.-smoothstep(nearEdge,nearEdge+.01,q.y));
}
void main(){
  vec2 p=st-.5;
  float edge=abs(p.y);
  float rim=max(edge,abs(p.x));
  if(box(p,vec2(.49,.486),.009)>.0)discard;
  float perforation=box(vec2(fract((st.x+.019)*13.)-.5,(edge-.435)*8.),vec2(.20,.115),.093);
  if(perforation<0.)discard;
  float tick=smoothstep(.374,.378,edge)*(1.-smoothstep(.392,.395,edge));
  float face=1.-smoothstep(-.002,.002,box(p,vec2(.438,.333),.018));
  vec3 film=mix(vec3(.058,.041,.032),vec3(.286,.129,.044),k*.64+.22);
  film+=vec3(.519,.253,.063)*tick*(.37+.62*fract(st.x*7.));
  film+=vec3(.926,.581,.224)*(.13+.53*develop)*smoothstep(.485,.499,rim);
  float light=bell((p.x+.25+.23*sin(angle+.88*time)) * 4.)*.126;
  vec3 photograph=printFrame(p/vec2(.91,.69)+.5,number+2.2);
  film=mix(film,photograph*(.86+.19*k)+vec3(.107,.038,.008)*(1.-develop),face);
  film+=vec3(.995,.71,.35)*(light+.39*bell((abs(p.x)-.49)*123.)+.068*k);
  film+=vec3(.92,.57,.21)*.19*bell((edge-.357)*289.);
  film+=.047*grain();
  gl_FragColor=vec4(film,1.);
}`;

function negative(parent: T.Group, index: number, time: T.IUniform<number>) {
  const colors = [
    [0.148, 0.256, 0.405],
    [0.461, 0.154, 0.128],
    [0.136, 0.315, 0.287],
    [0.342, 0.184, 0.37],
    [0.41, 0.29, 0.212],
  ];
  const uniforms = {
    time,
    motif: { value: 0 },
    number: { value: index },
    angle: { value: 0 },
    exposure: { value: new T.Vector3(...colors[index]) },
    develop: { value: 0 },
  };
  const shape = new T.PlaneGeometry(0.522, 0.357, 46, 16);
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `varying vec2 st;varying float k;
    uniform float time,develop,angle;
    void main(){
      vec3 p=position;
      float x=uv.x-.5;
      k=sin(uv.x*3.9+time*.86+angle);
      p.z+=(.066*x*x+.012*k+.021*sin(uv.y*2.2+angle+time*.75)*x)*(2.8-1.9*develop);
      p.y+=.011*k*(1.-develop);
      st=uv;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
    }`,
    fragmentShader: celluloid,
  });
  const anchor = new T.Mesh(shape, mat);
  parent.add(anchor);
  return { anchor, uniforms };
}

const slots = [
  [0.27],
  [-0.32, 0.47],
  [0.08, 0.69, -0.6],
  [-0.13, 0.37, -0.63, 0.86],
  [0.06, 0.474, -0.374, 0.92, -0.82],
];
function arc(p: T.Vector3, u: number, spread: number, tall: number, t: number) {
  const n = u * u;
  p.x = u * spread;
  p.y = -1.36 - 0.36 * tall + 0.16 * u + (0.64 + 0.12 * tall) * n + 0.043 * Math.sin(5 * u + 0.38 * t);
  p.z = 1.72 - 0.96 * n + 0.044 * Math.cos(0.55 * t + 4 * u);
}
function embers(scene: T.Scene, time: T.IUniform<number>) {
  const rng = random(315),
    points: number[] = [];
  for (let i = 0; i < 2100; i++) points.push(rng() * 2 - 1, rng() - 0.5, rng() - 0.5);
  const path = new T.BufferGeometry();
  path.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  const spread = { value: 3.1 },
    tall = { value: 0 };
  const sparks = new T.Points(
    path,
    new T.ShaderMaterial({
      uniforms: { time, spread, tall },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform float time,tall,spread;varying float strength;
      void main(){
        float f=fract(.5*(position.x+1.)-.028*time);
        float u=(2.*f-1.)*1.26;
        float w=fract(abs(position.y)*1592.);
        float drift=.23+.67*w*w*w;
        vec3 p=vec3(u*spread,-1.36-.36*tall+.16*u+(.64+.12*tall)*u*u+.043*sin(5.*u+.38*time),
         1.72-.96*u*u+.044*cos(.55*time+4.*u));
        p.yz+=position.yz*drift;
        p.z-=.29;
        vec4 v=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((2.+9.*w*w)/max(.41,-v.z),.63,3.8);
        strength=(.062+.43*pow(.5+.5*cos(9.*position.x+time*.62+w*341.),10.))*sin(f*3.14159);
      }`,
      fragmentShader: `varying float strength;
      void main(){vec2 p=gl_PointCoord-.5;gl_FragColor=vec4(1.,.742,.39,exp(-7.*dot(p,p))*strength);}`,
    }),
  );
  sparks.frustumCulled = false;
  scene.add(sparks);
  return { spread, tall };
}
export function negatives(scene: T.Scene, camera: T.PerspectiveCamera, time: T.IUniform<number>) {
  const cast = createEnsemble(scene, camera, 5, (parent, index) => negative(parent, index, time), false);
  const dust = embers(scene, time);
  return {
    targets: cast.targets,
    frame(f: MotionFrame) {
      const narrow = (dust.tall.value = 1 - T.MathUtils.smoothstep(camera.aspect, 0.65, 1.35));
      const spread = (dust.spread.value = Math.min(2.77, 1.659 * camera.aspect + 0.242 * narrow));
      cast.frame(
        f,
        (a, m, cue) => {
          const phase = 2.39996 * m.ordinal;
          const amount = T.MathUtils.smootherstep(m.presence, 0, 1);
          const away = 1 - amount;
          const u =
            m.layout(slots[m.count - 1][m.slot]).x +
            0.034 * Math.sin(f.time * 0.271 + phase) +
            (m.arriving ? 1 : -1) * away * 0.43 * m.direction;
          const center = a.anchor.position;
          arc(center, u, spread, narrow, f.time);
          center.y += 0.051 * Math.sin(phase + 0.53 * f.time);
          center.z += 0.09 * Math.sin(0.37 * f.time + phase) + 0.16 * m.hover + 0.16 * m.focus;
          const size = amount * (0.964 + 0.066 * Math.cos(phase) + narrow * 0.13 + 0.12 * m.hover);
          const loose = 1 - 0.91 * m.focus - 0.48 * m.hover;
          a.anchor.scale.setScalar(size);
          a.anchor.rotation.set(
            0.29 * Math.cos(f.time * 0.416 + phase) * loose + 0.06,
            0.58 * Math.sin(phase + f.time * 0.335) * loose - 0.13 * u,
            0.21 * u + 0.157 * Math.sin(f.time * 0.29 + phase) * loose - 0.1 * m.focus + 0.69 * away * m.direction,
          );
          if (m.arriving) a.uniforms.motif.value = cue.motifs?.[m.slot] ?? 0;
          a.uniforms.number.value = m.ordinal;
          a.uniforms.angle.value = phase;
          a.uniforms.develop.value = m.focus + 0.57 * m.hover;
          return 0.31 * size;
        },
        (goal, p) => {
          const portrait = camera.aspect < 0.94;
          goal.eye.set(
            p.x + 0.115 + f.pan * 0.058,
            p.y + 0.047 + 0.05 * f.tilt,
            p.z + (portrait ? Math.max(1.34, 0.92 / camera.aspect) : 1.05),
          );
          goal.aim.copy(p);
        },
      );
    },
  };
}
