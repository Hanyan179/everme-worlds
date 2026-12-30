// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { gl } from './common';

// Fold two curtains at different distances. The lower edge is narrow and
// greener, while the higher rays spread apart and shift through blue and lilac.
export const polarNight = `
uniform float dusk,year;
vec3 returningDay(vec3 d,vec2 uv,vec3 night){
   // The long winter night lifts on the far bank. The bright opening
   // travels over the ridge while the layer of cirrus moves east.
   float sunrise=smoothstep(.074,.437,year);
   float noon=smoothstep(.352,.927,year);
   float a=clamp(d.y,0.,1.);
   vec3 toward=normalize(vec3(mix(-.618,.417,year),-.102+.763*year-.347*noon,-1.));
   float distanceToSun=length(d-toward);
   vec3 gold=vec3(1.,.788,.474);
   vec3 dawn=mix(vec3(1.,.667,.368),vec3(1.,.482,.488),smoothstep(.0,.189,a));
   dawn=mix(dawn,vec3(.336,.32,.651),smoothstep(.108,.42,a));
   dawn=mix(dawn,vec3(.058,.152,.341),smoothstep(.365,.76,a));
   vec3 blue=mix(vec3(.891,.948,.895),vec3(.271,.668,.898),smoothstep(.016,.318,a));
   blue=mix(blue,vec3(.073,.382,.746),smoothstep(.32,.719,a));
   vec3 day=mix(dawn,blue,noon);
   vec2 p=vec2(atan(d.x,-d.z)*2.84,a*12.36);
   p.x-=.012*time+year*3.04;
   float w=evFbm2(p+evNoise2(p*2.76)*.411);
   float feather=evFbm2(p*vec2(6.,5.)+w);
   float cloud=smoothstep(.501,.731,w+.157*(feather-.4));
   day=mix(day,mix(vec3(.98,.628,.461),vec3(.986,.98,.916),noon),cloud*.82);
   float disc=1.-smoothstep(.021,.026,distanceToSun);
   float corona=exp(-28.*distanceToSun)+.26*exp(-5.9*distanceToSun);
   vec3 sunlit=mix(vec3(1.,.533,.211),gold,noon);
   day+=sunlit*(corona+.126*exp(-1.71*distanceToSun))*(1.-.61*cloud);
   day+=vec3(.327,.212,.061)*exp(-2.13*distanceToSun)*noon;
   day=mix(day,vec3(1.,.982,.897),disc*(1.-.41*cloud));
   vec3 start=mix(night,night*vec3(.928,.626,.792)+vec3(.13,.05,.137),smoothstep(0.,.235,year));
   start+=vec3(.845,.351,.122)*exp(-4.78*distanceToSun)*smoothstep(.0,.25,year);
   return mix(start,day,smoothstep(.062,.721,year+.177*sunrise-.121*a));
}
vec3 curtain(vec2 uv,float t,float offset,float layer){
 float x=uv.x;
 float y=uv.y;
 float a=atan(x);
 float base=a+.13*y+.096*x*y;
 float kink=evNoise2(vec2(base*6.7+offset,t*.081))-.5;
 float u=base+.065*sin(6.*base+t*.096+offset)+.044*kink;
 float roll=.152*sin(4.56*u+.193*t+offset)+.061*cos(8.15*u+.084*t+offset);
 float twist=.058*evNoise2(vec2(u*16.7+offset*2.-.101*t,.063*t+offset));
 float bend=.277+layer*.181+roll+twist+.034*sin(u*17.9+.173*t+.71*offset);
 float delta=y-bend;
 float fall=exp(-max(0.,delta)*5.92);
 float b=u+.021*sin(18.88*u-.11*t+offset)+.007*kink;
 float broad=evNoise2(vec2(23.*b-.36*t,3.86*delta+.09*t));
 float fibres=evNoise2(vec2(187.*b-1.21*t,2.53*y+.187*t));
 float filaments=evNoise2(vec2(573.*b-1.75*t,1.381*y+.196*t));
 float bank=.69+.26*sin(7.2*u-.217*t+offset)+.17*cos(14.*u+.311*t);
 float rays=(.28+.74*broad)*(.44+.71*fibres+.31*filaments);
 float y0=delta+.009*fibres+.021*(broad-.5);
 float emanate=smoothstep(-.031,.025,y0);
 float density=fall*emanate*bank*rays;
 float ribbon=bell(y0*37.)*(.16+.58*broad)*bank;
 vec3 emerald=mix(vec3(.064,.977,.519),vec3(.111,.441,.925),layer);
 vec3 violet=mix(vec3(.459,.154,.777),vec3(.684,.112,.431),layer);
 vec3 shade=mix(emerald,violet,smoothstep(.049,.289,delta+.046*broad));
 vec3 col=shade*density+vec3(.11,.346,.209)*ribbon;
 col+=vec3(.024,.166,.148)*bell(delta*6.4)*bank*(.86+.29*layer);
 col+=vec3(.461,.053,.204)*bell((y0+.007)*172.)*bank*bank*broad;
 return col*smoothstep(.04,.185,y)*(1.-smoothstep(.78,1.6,abs(a)));
}
vec3 paintSky(vec3 d,vec2 uv){
 float h=abs(d.y);
 float t=time*.638+dusk*3.4;
 vec3 color=mix(vec3(.293,.513,.696),vec3(.033,.128,.279),smoothstep(-.069,.27,h));
 color=mix(color,vec3(.004,.015,.083),smoothstep(.128,.58,h));
 float orange=bell((uv.x+.451)*3.12);
 color+=vec3(.42,.131,.078)*orange*bell((h-.055)*10.6);
 color+=vec3(.21,.138,.267)*bell((uv.y-.104+.106*uv.x)*9.1);
 vec2 vapour=uv*vec2(4.7,21.1)+vec2(time*.008,3.3);
 float milky=evFbm2(uv*4.79+evFbm2(uv*8.54));
 float cirrus=evFbm2(vapour+1.37*evFbm2(vapour*.62));
 color+=vec3(.064,.142,.239)*milky*milky;
 color+=vec3(.196,.199,.263)*(cirrus-.51)*bell((h-.12)*12.);
 float fine=stars(uv,227.,.63)+stars(uv+1.,105.,.9)+stars(uv-4.,63.,1.14);
 color+=mix(vec3(.58,.816,1.),vec3(1.,.806,.687),cirrus)*fine*smoothstep(.079,.26,h);
 float strength=.845+.137*sin(.362*t)+.104*dusk;
 vec3 flare=curtain(uv,t,1.62,0.)+.82*curtain(uv,t+14.3,5.61,1.);
 color+=1.-exp(-flare*strength*1.48);
 // A thin moon behind the curtains and a brief meteor near the end of the glide.
 vec2 moon=uv-vec2(.192+.793*year,.243+.584*year);
 float r=length(moon);
 float phase=smoothstep(.026,.027,length(moon-vec2(-.011,.008)));
 float disk=1.-smoothstep(.023,.0242,r);
 color=mix(color,vec3(.149,.232,.312),.212*disk);
 color+=vec3(1.,.972,.86)*disk*phase+vec3(.52,.747,.92)*(.28*exp(-r*13.)+.39*exp(-r*44.));
 float age=fract(.047*time+.07);
 float u=smoothstep(.008,.15,age);
 vec2 p=uv-mix(vec2(.22,.697),vec2(-.211,.248),u);
 float along=dot(p,vec2(.693,.721));
 float residual=dot(p,vec2(-.721,.693));
 float tail=bell(residual*1704.)*exp(-max(0.,along)*38.)*step(0.,along);
 color+=vec3(.673,.91,1.)*sin(u*3.14159)*(.73*tail+bell(length(p)*220.))*smoothstep(.19,.52,dusk);
 return returningDay(d,uv,color);
}`;

// A mirrored camera shares the actual snowbanks, ice flowers, mountain
// profile and moving sky. Fractures and frozen bubbles stay fixed to the ice.
const ice =
  gl +
  `
  varying vec3 P;
  varying vec4 projected;
  uniform sampler2D tDiffuse;
  uniform sampler2D universe;
  uniform vec2 lens;
  uniform float layer,melt;
  uniform vec3 pulse,drip;
  uniform vec4 lamps[8];

  // Distance to a pressure seam between adjacent plates. Perturb the two
  // layers at different depths so a passing viewer sees a blue inner edge.
  float fissure(vec2 p){
    vec2 cell=floor(p),f=fract(p);
    vec2 best=vec2(10.);
    float first=10.,second=10.;
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 key=vec2(float(i),float(j));
      vec2 q=key+vec2(evHash21(cell+key),evHash21(cell+key+17.31))-f;
      float val=dot(q,q);
      if(val<first){
        second=first;first=val;best=q;
      }else second=min(second,val);
    }
    return (sqrt(second)-length(best))*.5;
  }
  void main(){
    vec2 st=projected.xy/projected.w;
    vec2 q=P.xz;
    vec3 eye=cameraPosition-P;
    float range=length(eye);
    float front=1.-smoothstep(3.3,16.,range);
    float face=max(.0,normalize(eye).y);
    float cloud=evFbm2(q*.61);
    float fog=evFbm2(q*vec2(1.33,2.7)+1.67*cloud);
    float grainy=evNoise2(q*33.+fog*2.);
    float score=evNoise2(q*vec2(1.5,66.)+.21*grainy+fog);
    vec2 stress=mat2(.816,.448,-.621,.917)*q*vec2(.291,.483)+vec2(.174*cloud,.144*fog);
    stress+=.023*vec2(1.-grainy,evNoise2(q*27.));
    stress.x+=.096*sin(q.y*2.24+cloud*.54);
    stress.y+=.16*evNoise2(q*vec2(2.6,.84));
    float seam=fissure(stress);
    float minor=fissure(stress*2.911+.0384*fog);
    float channel=smoothstep(.328,.747,evNoise2(q*.728)+.13*cloud);
    float corner=bell(seam*19.)*channel;
    float crack=bell(seam*231.)*channel;
    float fracture=bell(minor*247.)*smoothstep(.24,.72,cloud);
    float broken=clamp(.86*corner+.61*fracture,0.,1.);
    vec2 shift=vec2(grainy-.5,fog-.5)*(.0016+.0018*front+.0068*broken);
    shift.y+=.0038*(score-.5)*(1.-front*.83);
    vec3 reflected=texture2D(tDiffuse,clamp(st+shift,.002,.998)).rgb;
    vec3 deep=mix(vec3(.009,.044,.126),vec3(.073,.235,.359),.49*cloud+.53*fog);
    float snow=smoothstep(.702,.876,.7*fog+.24*cloud+.13*grainy);
    vec3 lake=mix(deep,reflected*vec3(.81,.963,1.05),(.812-face*.318)*(1.-.27*broken));
    lake+=front*vec3(.097,.202,.27)*(.416*corner+.574*bell(seam*96.)*channel+.413*bell((seam-.016-face*.034)*140.)*channel);
    lake+=vec3(.554,.828,.99)*(.82*crack+.22*fracture)*(.18+.82*front)*(.58+grainy*.61);
    lake=mix(lake,vec3(.548,.743,.916),snow*.76*front);
    vec2 bubble=q*vec2(23.,42.);
    vec2 id=floor(bubble);
    float glint=evHash21(id);
    float sub=length(fract(bubble)-.12-.76*vec2(evHash21(id+1.8),evHash21(id+39.6)));
    glint*=bell(sub*6.7);
    lake+=(.061*(score-.5)+.048*(grainy-.43))*front;
    lake+=vec3(.72,.88,1.)*smoothstep(.56,.963,glint)*front*(.553+.419*sin(time*2.7+293.*glint));
    for(int i=0;i<8;i++){
      vec4 l=lamps[i];
      if(l.w<=.001) continue;
      vec2 v=l.xz-q;
      // A dark patch below the facets, then a broken rim of thin ice.
      // Fissures stay fixed in the lake as the eye approaches or backs up.
      float span=length(v);
      float shadow=1.-smoothstep(.15,.801,span+.22*(fog-.43));
      float rim=bell((span-.637+.216*(fog-.49)+.053*grainy)*23.);
      float filaments=(.247+.713*corner+.383*grainy)*rim;
      lake*=1.-.541*l.w*shadow;
      lake+=vec3(.121,.473,.689)*l.w*exp(-span*1.741)*(.481+.61*corner);
      lake+=vec3(.387,.683,.82)*l.w*filaments;
      lake+=vec3(1.,.63,.214)*l.w*bell(span*5.31)*.46;
    }
    float age=time-pulse.z;
    float distanceFromTap=length(q-pulse.xy);
    float echo=bell((distanceFromTap-3.27*age)*3.56);
    float shimmer=echo*(1.-smoothstep(.03,1.73,age));
    lake+=vec3(.156,.823,.927)*shimmer*(.51*corner+.18*fracture+.861*crack+.046);
    if(melt>.001){
      // Ice thins from shore and splits along its own fissures. Every
      // value is in lake coordinates. The water has no downstream flow.
      float edge=abs(q.x)*.092+.081*abs(q.y)*.1;
      float weak=.137*bell(seam*57.)+.053*bell(minor*37.);
      float brash=evFbm2(q*.927+vec2(fog,.36*cloud));
      float cover=.271*cloud+.396*brash+.23*seam+.191*fog+.117*grainy;
      float wet=1.398*smoothstep(.231,.764,melt)-cover+weak+min(.22,edge*.58)-.169;
      float meltEdge=bell(31.*wet);
      float open=smoothstep(-.041,.067,wet);
      float tide=evNoise2(q*vec2(4.137,13.32)+.174*time);
      float fine=evNoise2(q*vec2(13.53,34.16)-.216*time);
      float flow=sin(7.2*q.y+.912*time+3.54*tide)*.31+sin(8.6*q.x-.923*time+4.*fine)*.173;
      float lily=length(q-vec2(2.618,.111));
      float still=1.-smoothstep(.29,1.82,lily);
      // A moving capillary wave breaks the actual reflection of the
      // stamens. The water nearest the petals stays almost still.
      float radial=sin(lily*113.-time*2.3+2.14*tide)*smoothstep(.12,.28,lily);
      float ripplePhase=length(q-drip.xy)-.393*drip.z;
      float rings=sin(ripplePhase*202.)*bell((ripplePhase+.018)*30.);
      rings*=smoothstep(.0,.037,drip.z)*(1.-smoothstep(.064,1.417,drip.z));
      vec2 drift=vec2((tide-.5)*.011,flow*.013+(fine-.5)*.017);
      drift*=1.-.538*still;
      drift.y+=.0021*radial*still+.013*shimmer+.012*rings;
      vec3 sky=texture2D(tDiffuse,clamp(st+drift,.0,1.)).rgb;
      float depth=evFbm2(q*1.18);
      float dapples=evFbm2(q*vec2(2.9,4.13)+flow*.127+.041*time);
      float light=smoothstep(.324,.656,.31*depth+.73*dapples);
      vec3 bed=mix(vec3(.017,.083,.089),vec3(.216,.371,.215),depth*light);
      // Most of the shallow cove is in the shade of the near canopy.
      // Keep the sky blue only on the distant bend of open water.
      float canopy=(1.-smoothstep(1.54,6.28,lily))*(.8+.19*cloud);
      float blue=smoothstep(.021,.249,sky.b-sky.r);
      sky=mix(sky,vec3(.097,.247,.173)*(.642+1.096*light),blue*canopy);
      float fresnel=.467+.429*pow(1.-clamp(face,0.,1.),2.);
      vec3 pool=mix(bed,sky*vec3(.843,.904,.867),fresnel);
      float az=mix(-.618,.417,melt);
      float plane=(q.x-cameraPosition.x-az*abs(q.y-cameraPosition.z));
      float reflection=bell((plane+.316*flow)*1.424);
      float moving=evNoise2(q*vec2(18.36,53.32)+tide+vec2(-.279,.519)*time);
      float glitter=.39*fine+.431*moving+.179*tide;
      float glitterPath=bell((plane+.197*flow+.091*(tide-.5))*3.26);
      float fleeting=smoothstep(.652,.824,glitter);
      float mask=smoothstep(.178,.391,lily);
      float shine=(.026+.102*fine)*reflection+shimmer*.147;
      float strip=glitterPath*(.123+.683*light);
      pool*=1.-.246*canopy*(1.-light);
      pool*=.682+.318*smoothstep(.024,.267,lily);
      pool+=vec3(1.,.838,.544)*mask*(shine+strip*(.039+1.93*fleeting));
      pool+=vec3(1.,.984,.841)*reflection*fleeting*.51*mask;
      pool+=vec3(.883,.921,.949)*smoothstep(.831,.93,tide*.47+fine*.61)*.127;
      pool+=vec3(.318,.302,.237)*pow(max(0.,rings),3.)*(.47+.59*light);
      pool*=1.-.168*max(.0,-rings);
      float day=smoothstep(.034,.518,melt);
      lake=mix(lake,lake*.597+vec3(.212,.269,.331)+sky*.145,day);
      lake=mix(lake,pool,open);
      lake+=vec3(.333,.374,.416)*meltEdge*(.381+.616*fine);
      lake+=vec3(1.,.652,.257)*bell((melt-.357)*6.622)*reflection*.324;
    }
    gl_FragColor=vec4(lake+.013*grain(),1.);
  }`;
export function frozenLake(
  scene: T.Scene,
  time: T.IUniform<number>,
  lights: T.IUniform<T.Vector4[]>,
  drip?: T.IUniform<T.Vector3>,
) {
  const glass = new Reflector(new T.PlaneGeometry(198, 163), {
    clipBias: 0.001,
    textureHeight: 464,
    textureWidth: 864,
    multisample: 0,
    shader: {
      name: 'PolarIce',
      uniforms: { tDiffuse: { value: null }, color: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix;varying vec3 P;varying vec4 projected;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        projected=textureMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: ice,
    },
  });
  glass.getRenderTarget().texture.type = T.UnsignedByteType;
  const material = glass.material as T.ShaderMaterial;
  const skyReflection: T.IUniform<T.Texture | null> = { value: null };
  const layer = { value: 0 },
    lens = { value: new T.Vector2() },
    pulse = { value: new T.Vector3(0, 0, -100) };
  const melt = { value: 0 };
  material.uniforms.melt = melt;
  material.uniforms.universe = skyReflection;
  material.uniforms.layer = layer;
  material.uniforms.lens = lens;
  material.uniforms.pulse = pulse;
  material.uniforms.drip = drip ?? { value: new T.Vector3(0, 0, -1) };
  const ray = new T.Raycaster(),
    surface = new T.Plane(new T.Vector3(0, 1, 0), 0),
    hit = new T.Vector3();
  material.uniforms.time = time;
  material.uniforms.lamps = lights;
  glass.rotation.x = -Math.PI / 2;
  glass.position.set(0, 0, -63);
  scene.add(glass);
  return {
    skyReflection,
    tap(pointer: T.Vector2, camera: T.Camera) {
      ray.setFromCamera(pointer, camera);
      if (ray.ray.intersectPlane(surface, hit) && hit.distanceTo(camera.position) < 48)
        pulse.value.set(hit.x, hit.z, time.value);
    },
    aim(camera: T.PerspectiveCamera, u: number, thaw = 0) {
      melt.value = thaw;
      const aspect = camera.aspect;
      const span = 2 * Math.tan((camera.fov * Math.PI) / 360);
      lens.value.set(span * aspect, span);
      layer.value = 1 - T.MathUtils.smootherstep(u, 0.307, 0.728);
      const w = Math.max(260, Math.min(940, Math.round(562 * aspect)));
      const h = Math.min(690, Math.round(w / aspect));
      glass.getRenderTarget().setSize(w, h);
    },
    dispose() {
      glass.removeFromParent();
      glass.dispose();
      glass.geometry.dispose();
    },
  };
}
