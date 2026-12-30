import * as T from 'three';
import { prairieHeightAt } from '../earthNature';
import { gl, random } from './common';

// Sunlit tops and cool bases sit at different apparent distances. Both banks drift with the prevailing wind.
export const highSummer = `
float pillow(vec2 p,vec2 c,vec2 rad){
  vec2 q=(p-c)/rad;
  return (length(q)-1.)*min(rad.x,rad.y);
}
float cloudMass(vec2 p){
  float d=pillow(p,vec2(-.01,.112),vec2(1.,.261));
  d=min(d,pillow(p,vec2(-.62,.248),vec2(.349,.271)));
  d=min(d,pillow(p,vec2(-.36,.419),vec2(.279,.338)));
  d=min(d,pillow(p,vec2(-.09,.572),vec2(.304,.366)));
  d=min(d,pillow(p,vec2(.197,.374),vec2(.243,.357)));
  d=min(d,pillow(p,vec2(.486,.336),vec2(.241,.211)));
  d=min(d,pillow(p,vec2(.694,.178),vec2(.326,.184)));
  return d;
}
vec3 cloudLayer(vec3 backdrop,vec2 u,float scale,float seed){
  vec2 p=vec2(mod(u.x+1.56,3.12)-1.56,u.y);
  if(p.y>1.12||p.y<-.31)return backdrop;
  float detail=evFbm2(p*3.9+seed);
  float billow=evFbm2(p*10.6-.71*detail+seed);
  float wisp=evFbm2(p*vec2(37.,41.)+detail);
  float signature=.248*(detail-.481)+.145*(billow-.481)+.06*(wisp-.486);
  vec2 q=p+vec2(.048*(billow-.5),signature*.83);
  float curve=cloudMass(q)+.21*signature;
  float shape=1.-smoothstep(-.017,.013,curve);
  float base=cloudMass(q+vec2(.042,-.156));
  float white=smoothstep(.13,.41,p.y-.62*signature);
  float bounce=(1.-smoothstep(-.35,-.059,base))*.28+.053*detail;
  vec3 shadows=mix(vec3(.472,.693,.902),vec3(.786,.881,.971),.47+detail*.21+bounce);
  vec3 glow=mix(shadows,vec3(1.,.986,.928),white*.83+.139*billow);
  glow+=.121*bell(curve*46.)*smoothstep(-.093,.13,p.y);
  float ridge=smoothstep(.126,.172,p.y-.67*signature);
  glow=mix(glow,vec3(.957,.972,.971),.21*ridge+.1*wisp);
  glow-=.093*smoothstep(.318,.741,detail+signature)*smoothstep(.0,.156,-curve);
  return mix(backdrop,glow,shape*scale);
}
vec3 paintSky(vec3 d,vec2 uv){
  float h=max(.0,d.y);
  vec3 blue=mix(vec3(.646,.891,.987),vec3(.023,.486,.843),smoothstep(.0,.537,h));
  blue=mix(blue,vec3(.023,.297,.662),smoothstep(.47,.912,h));
  vec2 lit=uv-vec2(.79,.664);
  float glow=bell(length(lit)*3.21);
  blue+=vec3(.186,.132,.061)*glow;
  vec2 w=vec2(uv.x-.0023*time,uv.y);
  float high=evFbm2(w*vec2(2.8,29.)-vec2(uv.y*2.,.268*uv.x));
  blue=mix(blue,vec3(.962,.975,.974),.225*smoothstep(.51,.874,high));
  blue=cloudLayer(blue,vec2((w.x-.38)*3.72,(w.y-.101)*9.),.72,1.64);
  blue=cloudLayer(blue,vec2((w.x+.064)*3.02,(w.y-.145)*3.75),.94,2.92);
  blue=cloudLayer(blue,vec2((w.x-.868+.0013*time)*2.38,(w.y-.087)*3.42),1.,.196);
  blue+=vec3(.576,.336,.129)*bell(length(lit)*9.1);
  blue+=vec3(1.,.927,.72)*(1.-smoothstep(.017,.019,length(lit)));
  return blue;
}`;

// Fill the gaps at ankle height with slender second growth and a few seed heads.
// The existing tall grass still describes the motion and silhouette of the hill.
export function summerFieldData() {
  const r = random(7012);
  const roots: number[] = [],
    forms: number[] = [];
  const seeds: number[] = [],
    flowers: number[] = [];
  for (let i = 0; i < 14240; i++) {
    const x = -16 + r() * 37,
      z = 9.8 - r() * 24.7;
    const y = prairieHeightAt(x, z);
    const l = 0.225 + 0.334 * r();
    for (let j = 0; j < 4; j++) {
      roots.push(x, y, z);
      forms.push(l * (0.639 + 0.581 * r()), r(), r());
    }
    if (r() < 0.143 && z < 6.46) {
      seeds.push(x, y, z);
      flowers.push(0.27 + 0.61 * r(), r(), r());
    }
  }
  return {
    roots: new Float32Array(roots),
    forms: new Float32Array(forms),
    seeds: new Float32Array(seeds),
    flowers: new Float32Array(flowers),
  };
}
export function summerField(parent: T.Group, time: T.IUniform<number>, sprigs: ReturnType<typeof summerFieldData>) {
  const { roots, forms, seeds, flowers } = sprigs;
  const sway = `
    attribute vec3 base,form;
    uniform float time;
    float wind(vec3 p,float seed){
      return sin(p.x*.34-time*2.1+p.z*.22)*.44+sin(p.x*.72-time*3.+seed*6.)*.15;
    }
  `;
  function field(head: boolean) {
    const at = head ? seeds : roots,
      how = head ? flowers : forms;
    const geo = new T.InstancedBufferGeometry();
    const plane = new T.PlaneGeometry(1, 1, 1, head ? 4 : 3);
    geo.setIndex(plane.index);
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('base', new T.InstancedBufferAttribute(at, 3));
    geo.setAttribute('form', new T.InstancedBufferAttribute(how, 3));
    geo.instanceCount = at.length / 3;
    const mat = new T.ShaderMaterial({
      uniforms: { time },
      side: T.DoubleSide,
      defines: head ? { SEED_HEAD: 1 } : {},
      vertexShader:
        sway +
        `
        varying vec3 v;varying float hue;varying vec2 st;
        #ifdef SEED_HEAD
          float wave;
        #else
          varying float wave;
        #endif
        void main(){
          float h=position.y+.5;
          wave=wind(base,form.z);
          st=position.xy*2.;
          float a=form.y*6.283;
          hue=form.z;
          #ifdef SEED_HEAD
            vec3 q=base+vec3(wave*.32,form.x,.0);
            float r=.061+.062*form.y;
            st.y=(position.y-.25)*4.;
            v=q+vec3(position.x*r,st.y*r*.37,.037*st.y);
            if(h<.5){
              float k=h*2.;
              v=base+vec3(position.x*.008+wave*.32*k*k,form.x*k-.042,-.013);
            }
          #else
            vec3 p=vec3(cos(a)*.19+wave*.657,0.,sin(a)*.31+wave*.23)*h*h*form.x;
            float l=form.x*h-.034-.038*h*h*wave;
            v=base+p+vec3(position.x*.036*(1.-h),l,0.);
          #endif
          gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
        }`,
      fragmentShader:
        gl +
        `
        varying vec3 v;varying float hue;varying vec2 st;
        #ifndef SEED_HEAD
          varying float wave;
        #endif
        void main(){
          float edge=st.y*.5+.5;
          float shade=evNoise2(v.xz*.37);
          #ifdef SEED_HEAD
            float r=length(st);
            float a=atan(st.y,st.x);
            float outLine=.73+.151*cos(6.*a+12.*hue);
            if(r>outLine&&st.y>=-1.)discard;
            if(st.y< -1.&&abs(st.x)>.143)discard;
            vec3 c=mix(vec3(1.,.718,.118),vec3(1.,.972,.808),step(.36,hue));
            c=mix(c,vec3(.995,.571,.049),1.-smoothstep(.17,.33,r));
            if(st.y< -1.)c=vec3(.317,.546,.221);
          #else
            float l=.64+.47*hue+.26*wave;
            vec3 base=mix(vec3(.072,.219,.166),vec3(.343,.539,.177),shade);
            vec3 c=mix(base,vec3(.705,.891,.259),.66*edge*edge)*l;
            c+=.073*smoothstep(.13,.54,wave)*edge;
          #endif
          c=mix(c,vec3(.46,.704,.667),haze(length(v-cameraPosition),.027));
          gl_FragColor=vec4(c,1.);
        }`,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = false;
    parent.add(mesh);
  }
  field(false);
  field(true);
}
