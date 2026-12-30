import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { gl, field, positionVS } from './common';
import { launchWaves } from '../launchWake';
import { waveShape } from './waterline';

// Put the dense part of the mesh along the last few metres of the swim.
// The rest of the bay only needs a handful of very large triangles.
function baySurface(scene: T.Scene, camera: T.PerspectiveCamera, uniforms: Record<string, T.IUniform>) {
  const n = 152;
  const geometry = new T.PlaneGeometry(2, 2, n, n);
  const points = geometry.attributes.position;
  const spread = (x: number) => x * (2.79 + x * x * (7.4 + x * x * (53 + x * x * 235)));
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      y = points.getY(i);
    points.setXYZ(i, -5.826 + spread(x), 11.76 + spread(y), 0);
  }
  // Reflect the very same cape, boats, lamp and trees the traveller sees.
  // The waving grass on the near bluff is above and behind this sightline.
  const mesh = new Reflector(geometry, {
    clipBias: 0.0014,
    textureWidth: 672,
    textureHeight: 384,
    multisample: 0,
    shader: {
      name: 'TidalInlet',
      uniforms: { tDiffuse: { value: null }, textureMatrix: { value: null }, color: { value: null } },
      vertexShader: swellVS,
      fragmentShader: water,
    },
  });
  mesh.rotation.x = -Math.PI / 2;
  const material = mesh.material as T.ShaderMaterial;
  Object.assign(material.uniforms, uniforms);
  if (Object.hasOwn(uniforms, 'seaArch')) material.defines.COVE = 1;
  const reflected = mesh.getRenderTarget();
  reflected.texture.type = T.UnsignedByteType;
  material.addEventListener('dispose', () => reflected.dispose());
  camera.layers.enable(1);
  mesh.getReflectionCamera(camera).layers.set(0);
  mesh.name = 'headland-reflection';
  scene.add(mesh);
  return mesh;
}
const swellVS =
  waveShape +
  `
uniform float time, closeWater;
uniform mat4 textureMatrix;
varying vec3 P; varying vec4 reflectedUV;
void main(){
  P=(modelMatrix*vec4(position,1.)).xyz;
  reflectedUV=textureMatrix*vec4(position,1.);
  float nearLens=1.-smoothstep(2.048,7.2,distance(P.xz,cameraPosition.xz));
  P.y+=closeWater * nearLens * waveHeight(P.xz,time);
  gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
}`;

const water =
  gl +
  waveShape +
  `
varying vec3 P;
#ifndef CREEK
  varying vec4 reflectedUV;
  uniform sampler2D tDiffuse;
#endif
#ifdef COVE
  uniform sampler2D seaArch;
  uniform vec3 floating, floatCenter;
  ${launchWaves}
  float shelf(vec2 point){
    vec2 u=(point+vec2(25.,29.))/44.;
    if(min(u.x,u.y)<0.||max(u.x,u.y)>1.)return 0.;
    return texture2D(seaArch,u).b;
  }
#endif
uniform vec3 ripple;uniform vec4 bodies[10];uniform int living;
uniform vec4 colors[10];
uniform float dusk,current,closeWater;
float chop(vec2 p){
  vec2 u=p*vec2(.79,2.2);
  vec2 a=vec2(time*.196,time*.315);
  float k=evNoise2(u*1.8-a);
  return .43*k+.31*evNoise2(u*4.+a*1.71+k*.75)+.21*evNoise2(u*8.3-a*2.22+k*1.31)
    +.12*evNoise2(u*17.+a*2.55);
}
void main(){
  vec3 v=normalize(cameraPosition-P);
  float d=distance(P,cameraPosition);
  vec2 uv=P.xz;
  #ifdef CREEK
    // The lens and the blossoms look downstream, toward negative Z.
    uv.y+=time*.523+current;
    uv.x+=.041*sin(P.z*.84)+.012*time;
  #endif
  float n=chop(uv);
  float g=chop(uv+vec2(.067,.031));
  #ifdef COVE
  float filterChop=1.-smoothstep(.046,.67,length(fwidth(uv)));
  n=mix(.508,n,.217+.783*filterChop);
  g=mix(.511,g,.17+.83*filterChop);
  #endif
  float age=time-ripple.z;
  vec2 radial=P.xz-ripple.xy;
  float wave=length(radial)-1.61*age;
  vec2 ring=radial/max(.001,length(radial))*sin(wave*22.)*bell(wave*1.88)*max(0.,1.-age*.37);

  #ifndef CREEK
    if(d<6.8){
      vec2 ripples=uv*vec2(41.,146.)+vec2(.217*time,1.251*time);
      float fine=evNoise2(ripples+.663*n)-.5;
      float ruffle=1.-smoothstep(.76,6.72,d);
      n+=.159*ruffle*fine;
      g+=.177*ruffle*(evNoise2(ripples*1.91+11.*fine)-.5);
    }
  #endif
  float amp=.205*(1.-.91*smoothstep(13.,82.,d));
  vec3 normal=normalize(vec3((n-.49)*amp+ring.x*.11,1.,(g-n)*amp*.92+ring.y*.1));
  #ifndef CREEK
  if(closeWater>.001 && d<6.91){
    float nearLens=closeWater*(1.-smoothstep(1.4,6.9,d));
    const float e=.019;
    float y=waveHeight(uv,time);
    vec2 slope=(vec2(waveHeight(uv+vec2(e,0.),time),waveHeight(uv+vec2(0.,e),time))-y)/e;
    normal.xz-=nearLens*slope*.74;
    normal=normalize(normal);
  }
  #endif
  #ifdef COVE
  vec3 stern=hullWake(P.xz,floating,time,n-.5)*filterChop;
  normal=normalize(normal+vec3(stern.x,0.,stern.y));
  #endif
  vec3 reflected=reflect(-v,normal);
  float t=evNoise2(vec2(P.x*.21,P.z*1.32)+vec2(0.,time*.37));
  vec3 col;
  #ifdef CREEK
    vec2 q=P.xz+normal.xz*.93;
    float under=evFbm2(q*.63);
    float sand=evNoise2(q*18.)*.15+evNoise2(q*41.)*.067;
    // Caustics under running water. A second flow crosses the first at the bend.
    float web=evNoise2(q*4.+time*.17+evNoise2(q*2.-time*.29));
    float light=bell((web-.47)*22.)+.52*bell((evNoise2(q*7.4-time*.23)-.6)*17.);
    float depth=clamp(.85-length(q.x-.58*sin(q.y*.63))*.39,0.,1.);
    float mask=smoothstep(.29,.77,under);
    vec3 bottom=mix(vec3(.485,.461,.265),vec3(.066,.35,.398),depth);
    bottom*=.58+mask*.63+sand;
    bottom+=vec3(.49,.441,.188)*light*(.12+mask*.49);
    float fres=pow(1.-max(dot(v,normal),0.),3.);
    vec3 env=mix(vec3(.125,.32,.257),vec3(.83,.924,.99),smoothstep(.071,.87,reflected.y+normal.z*2.36-.24*abs(reflected.x)+.24*(t-.5)));
    col=mix(bottom,env,.245+fres*.42);
    float foam=bell((P.x+1.729-.362*n-.47*(P.z+5.))*5.8)*smoothstep(.28,.59,n)*bell((P.z+5.)*1.41);
    col=mix(col,vec3(.935,.971,.923),foam);
    col+=vec3(1.,.97,.76)*smoothstep(.565,.65,n+.3*(t-.5))*.178;
    col+=vec3(1.,.96,.73)*pow(max(0.,dot(normalize(vec3(.29,.36,-.89)),reflected)),300.)*.85;
    col=mix(col,vec3(.72,.826,.784),smoothstep(10.,52.,d));
    for(int i=0;i<10;i++){
      if(i>=living)break;
      vec4 body=bodies[i];
      float offset=length(P.xz-body.xy+normal.xz*.043);
      if(offset>.81)continue;
      float r=offset/max(.012,body.z);
      col*=1.-.53*bell(r*7.2);
      if(r<.39){
        vec2 ghost=(P.xz-body.xy+normal.xz*.241)/body.z-v.xz*(.022/max(v.y,.19));
        float a=atan(ghost.x,ghost.y)-colors[i].a;
        float outline=.121+.019*cos(a*8.);
        float edge=1.-smoothstep(outline-.023,outline+.014,length(ghost));
        vec3 echo=mix(colors[i].rgb,vec3(.977,.939,.737),smoothstep(.018,.19,length(ghost)));
        col=mix(col,echo,edge*(.273+.32*g));
      }
      col+=vec3(.105,.121,.112)*bell((r-.142-.014*g)*187.);
      col+=.052*bell((r-.22-.032*sin(time*2.+float(i))-.02*t)*123.);
      float pulse=fract(time*.53+.193*float(i));
      float crest=bell((offset-.122*body.z-pulse*.55-.027*g)*118.);
      col+=vec3(.58,.67,.62)*crest*(.09+.34*body.w)*(1.-pulse)*smoothstep(.0,.22,pulse)*body.z;
    }
  #else
    float sky=clamp(reflected.y*2.8+.3*n-.03,0.,1.);
    float glow=bell((reflected.x+.296)*4.6);
    vec3 horizon=mix(vec3(.755,.55,.607),vec3(1.,.616,.395),glow);
    vec3 deep=mix(vec3(.097,.161,.284),vec3(.411,.369,.568),n);
    col=mix(horizon,deep,smoothstep(-.06,1.06,sky));
    col=mix(col,vec3(.406,.36,.531),.34*smoothstep(44.,163.,d));
    float strip=bell((reflected.x+.296+(n-.5)*.12)*(12.+32./(1.+d*.014)));
    float flare=bell((reflected.x+.296+(g-.47)*.19)*6.);
    float sparkle=smoothstep(.39,.72,g+(n-.5)*1.16+.11*(t-.5));
    col+=vec3(1.,.57,.21)*(sparkle+.16)*strip*1.47;
    col+=vec3(.419,.189,.091)*flare*(.19+sparkle)*.67;
    col+=vec3(.28,.155,.17)*(n+g-1.)*(1.-smoothstep(51.,201.,d));
    col+=vec3(.264,.203,.202)*smoothstep(.57,.69,g)*smoothstep(.45,.8,t);
    vec3 evening=mix(vec3(.61,.32,.391),vec3(.062,.108,.254),clamp(sky*1.4,0.,1.));
    evening+=vec3(.21,.143,.236)*(n+g-.9)+vec3(.15,.106,.056)*flare*sparkle;
    float shade=smoothstep(.15,1.,dusk);
    col=mix(col,evening,shade);
    vec2 shore=reflectedUV.xy/max(.001,reflectedUV.w);
    // The largest waves carry the island silhouette. The shorter ripples
    // split vertical glints, dissolving from a reflection into deep water.
    vec2 wobble=vec2(normal.x*.327,normal.z*.87+(g-.52)*.214);
    wobble*=.89-.59*smoothstep(27.,113.,d);
    float visible=smoothstep(-.035,.073,min(shore.y,1.-shore.y))*
      smoothstep(-.024,.053,min(shore.x,1.-shore.x));
    // At grazing angles the finite sky sphere lies below the oblique
    // reflection clip plane. Let distant water disappear into the haze.
    visible*=(1.-smoothstep(41.,93.,d))*smoothstep(.017,.062,v.y);
    vec2 q=clamp(shore+wobble,.002,.998);
    vec3 echo=texture2D(tDiffuse,q).rgb;
    vec3 reflection=.57*echo+.235*texture2D(tDiffuse,clamp(q+.21*wobble,.002,.998)).rgb+
      .195*texture2D(tDiffuse,clamp(q-.227*wobble,.002,.998)).rgb;
    float face=clamp(dot(v,normal),.0,1.);
    float transmission=pow(1.-face,3.51);
    vec3 bodyColor=mix(vec3(.027,.188,.237),vec3(.011,.041,.111),.32+.62*shade);
    vec3 layer=mix(bodyColor,reflection,clamp(.38+.572*transmission,.0,1.));
    float weight=visible*(.761+.096*shade)*(1.-.32*sparkle*flare)*(1.-.457*closeWater);
    col=mix(col,layer,weight);
    col+=vec3(.92,.56,.187)*sparkle*strip*(1.-.81*shade)*.674;
    col+=vec3(.922,.487,.107)*max(.0,echo.r-.739)*smoothstep(.26,1.,dusk)*.789*visible;
    vec3 distanceTint=mix(vec3(.91,.62,.55),vec3(.532,.329,.391),shade);
    col=mix(col,distanceTint,.664*smoothstep(69.,209.,d));
    #ifdef COVE
    // Sun through the arch. A pale bottom is visible from above and
    // disappears into the reflected rock as the eye nears the waves.
    vec2 world=(P.xz+vec2(25.,29.))/44.;
    vec2 field=texture2D(seaArch,clamp(world,0.,1.)).rg;
    float cover=smoothstep(.011,.392,field.g+.059*(n-.49));
    float pool=evFbm2(P.xz*.384+.24*g);
    float bed=evNoise2(uv*vec2(4.1,6.386)+vec2(.261*time,.421*time)+.83*pool);
    float web=bell((bed-.515)*24.)*.71+bell((g-.497)*38.)*.406;
    float shoal=1.-smoothstep(.0,5.47,abs(P.x+5.42+.61*sin(.67*P.z)));
    vec3 jade=mix(vec3(.013,.365,.448),vec3(.176,.788,.714),.513*pool+.281*shoal+.177*bed);
    jade+=vec3(.276,.338,.181)*(web*.423+.512*pow(bed,3.))*pool;
    jade*=.724+.416*n;
    vec3 blue=mix(vec3(.008,.106,.184),vec3(.019,.387,.418),pool*.931);
    vec3 refracted=mix(jade,blue,cover);
    vec3 horizonColor=mix(vec3(.114,.341,.458),vec3(.714,.861,.913),smoothstep(18.,117.,d));
    vec3 above=mix(horizonColor,max(reflection,.158*horizonColor),visible);
    float fresnel=pow(1.-face,3.31);
    col=mix(refracted,above,.143+.67*fresnel);
    float glitter=pow(max(.0,dot(normalize(vec3(.431,.416,-.83)),normalize(reflected))),41.);
    col+=vec3(1.,.891,.631)*glitter*pow(max(.0,g+.17),4.)*(1.-cover)*1.431;
    col+=vec3(.319,.417,.461)*smoothstep(.693,.866,n)*(.24+sparkle)*(.41+.59*fresnel);
    col+=vec3(.102,.165,.153)*bell((g-.461)*15.)*filterChop*(.27+.38*pool);
    vec2 wind=vec2(n-.512,g-.461);
    vec2 offshore=normalize(vec2(-.036,.117)+wind);
    vec2 point=P.xz+wind*.791+.106*sin(P.z*2.3+time);
    float surf=shelf(point)+.57*(shelf(point+.426*offshore)+shelf(point-.412*offshore));
    float foam=smoothstep(.25,1.79,surf)*smoothstep(.43,.78,t+.29*g);
    col=mix(col,vec3(.842,.926,.914),foam*(.41+.46*bed));
    float swell=evNoise2(uv*vec2(.257,.78)-.19*time);
    float slick=smoothstep(.513,.724,swell+.107*(n-.5));
    col*=.923+.089*slick;
    col+=vec3(.098,.137,.096)*slick*(.12+.73*g);
    // The bell displaces the same rippled surface as the hull. The
    // oscillating crest loses energy as it separates from the collar.
    vec2 tether=P.xz-floatCenter.xz;
    if(floatCenter.y>0. && dot(tether,tether)<2.56) {
      float r=length(tether+wind*.131);
      float crest=.5+.5*cos(21.*(r-.343)-4.86*time+.75*g);
      float ring=pow(crest,6.)*smoothstep(.26,.45,r)*(1.-smoothstep(.41,1.32,r));
      col*=1.-.52*bell(1.87*length(tether+vec2(.094,-.072)));
      col+=vec3(.21,.388,.36)*(ring*(.29+.87*bed)+bell((r-.396)*35.)*.55)*(.264+.84*g);
    }
    vec2 lateral=P.xz-floating.xy;
    vec2 keel=mat2(cos(floating.z),sin(floating.z),-sin(floating.z),cos(floating.z))*lateral;
    float reach=length(keel*vec2(.379,.983)+wind*.168);
    col*=1.-.619*bell(1.02*reach);
    col=mix(col,vec3(.877,.953,.939),clamp(stern.z*(.174+.36*sparkle)*smoothstep(.21,.71,g+.19*n),.0,.72));
    col+=vec3(.275,.462,.426)*bell((reach-.817)*14.)*sparkle;
    col=mix(col,horizonColor,.396*smoothstep(49.,145.,d));
    #endif
    if (closeWater>.001 && d<5.2){
      float nearLens=(1.-smoothstep(.66,5.2,d))*closeWater;
      float front=smoothstep(-.18,.22,-normal.z-.43*normal.x);
      vec3 shadow=mix(vec3(.012,.04,.109),vec3(.036,.218,.278),front);
      float fresnel=pow(1.-clamp(dot(v,normal),0.,1.),3.7);
      col=mix(col,shadow,nearLens*(.83-.63*fresnel));
      col+=vec3(.48,.743,.919)*nearLens*(.058+.217*fresnel)*pow(max(0.,g),3.);
      col+=vec3(.56,.783,.931)*nearLens*smoothstep(.022,.058,P.y)*smoothstep(.32,.76,t)*.124;
    }
    // Recover a narrow filament of sail light across the chopped reflection.
    for(int i=0;i<10;i++){
      if(i>=living)break;
      vec4 body=bodies[i];
      vec3 marker=vec3(body.x,0.,body.y);
      vec3 refl=(P+reflected*((marker.z-P.z)/min(-.018,reflected.z))-marker)/max(.01,body.z);
      float wind=cos(colors[i].w);
      float roughness=(g-.46)*.13+(t-.51)*.065;
      float link=(refl.x+.16)/wind+roughness;
      float streak=bell(link*10.)*bell((refl.y-1.97)*1.47);
      float size=link<0.?.76*(1.-refl.y*.49):.98*(1.-refl.y*.52);
      float shape=(1.-smoothstep(size-.048,size+.041,abs(link)))*smoothstep(.0,.29,refl.y);
      vec3 cloth=mix(vec3(1.,.794,.48),colors[i].rgb,step(.0,link)*.888);
      col=mix(col,cloth,shape*(.107-.058*dusk));
      float glow=bell((link-.399)*2.72)*bell((refl.y-.254)*4.1);
      col+=vec3(1.,.486,.147)*(streak+glow*.46)*min(1.15,.08+dusk*.88+body.w*.64);
      vec2 local=(P.xz-marker.xz)/max(.01,body.z);
      float yaw=colors[i].w;
      local=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*local;
      float hull=bell(local.y*3.8)*bell(local.x*1.45);
      col*=1.-.53*hull;
      float lengthwise=(local.x+.91);
      float nose=abs(local.y)-.28*pow(max(.0,lengthwise),.64);
      float sillage=smoothstep(-.09,.059,lengthwise)*bell((nose-.041*(n-.5))*43.)*bell(lengthwise*.64);
      float trail=.58+.42*sin(time*1.492-5.946*lengthwise+3.*t);
      float froth=bell((nose+.04*sin(3.*lengthwise-time)+.068*(t-.45))*39.)*bell((lengthwise-.544)*.784);
      col+=vec3(.981,.861,.753)*(sillage+.764*froth*trail)*(.058+g*.38);
      float dist=length(local*vec2(.66,1.));
      float span=fract(time*.32+.205*float(i));
      col+=vec3(.31,.182,.093)*bell((dist-.64-span*1.95+(g-.51)*.157)*31.)*
        body.w*bell((span-.27)*3.19)*smoothstep(.29,.71,t);
    }
  #endif
  col+=length(ring)*vec3(.29,.285,.296);
  gl_FragColor=vec4(col+.014*grain(),1.);
}
`;

export function addWater(
  scene: T.Scene,
  time: T.IUniform<number>,
  creek: boolean,
  camera: T.PerspectiveCamera,
  dusk: T.IUniform<number> = { value: 0 },
  cove?: { arch: T.Texture; wash: T.Vector4; floatCenter: T.Vector3 },
) {
  const ripple = { value: new T.Vector3(0, 0, -99) },
    living = { value: 0 };
  const bodies = { value: Array.from({ length: 10 }, () => new T.Vector4()) };
  const colors = { value: Array.from({ length: 10 }, () => new T.Vector4()) };
  const current = { value: 0 },
    closeWater = { value: 0 };
  const floating = { value: new T.Vector3() };
  const uniforms = {
    time,
    ripple,
    bodies,
    living,
    dusk,
    colors,
    current,
    closeWater,
    ...(cove
      ? {
          seaArch: { value: cove.arch },
          floatCenter: { value: cove.floatCenter },
          floating,
          wash: { value: cove.wash },
        }
      : {}),
  };
  const surface = creek
    ? field(
        scene,
        new T.ShaderMaterial({
          uniforms,
          defines: { CREEK: 1 },
          vertexShader: positionVS,
          fragmentShader: water,
        }),
        29,
        10,
        -36,
        2,
        2,
        () => 0,
      )
    : baySurface(scene, camera, uniforms);
  const ray = new T.Raycaster();
  const press = (pointer: T.Vector2) => {
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(surface, false).at(0);
    if (hit && hit.distance < 65) ripple.value.set(hit.point.x, hit.point.z, time.value);
  };
  return {
    floating,
    current,
    closeWater,
    press,
    startFrame() {
      living.value = 0;
    },
    wake(this: void, position: T.Vector3, scale: number, strength: number, tone?: T.Vector3, angle = 0) {
      if (living.value >= 10 || scale <= 0.04) return;
      if (tone) colors.value[living.value].set(tone.x, tone.y, tone.z, angle);
      bodies.value[living.value++].set(position.x, position.z, scale, strength);
    },
  };
}
