// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { paint, stable } from './model';

const coast =
  paint +
  `
uniform float clock,travel,twilight,mileage;
uniform vec3 colorway;
float mass(vec2 p){
  float n=soft(p*vec2(3.8,7.3)+1.36*soft(p*7.64));
  float loft=sin(5.*p.x+1.8)*.046+.087*sin(8.46*p.x-.59);
  float bank=.204+loft+.131*bell((p.x-.485)*5.76)+.16*bell((p.x+.769)*6.14);
  float fine=noiseP(68.*p+n);
  return .695*soft(p*vec2(7.39,9.2)+.77*n)+.298*n+.093*fine+(bank-p.y)*1.8;
}
vec3 afternoon(vec2 uv,vec3 ray){
  float h=max(0.,ray.y);
  vec3 coral=vec3(1.,.631,.454);
  vec3 blue=mix(vec3(.996,.947,.784),vec3(.198,.682,.952),smoothstep(.002,.206,h));
  blue=mix(blue,vec3(.046,.287,.691),smoothstep(.154,.56,h));
  blue=mix(blue,coral,.527*travel*exp(-4.43*h));
  float sun=length(uv-vec2(mix(-.274,-.025,smoothstep(.14,.99,travel)),.187+.079*sin(travel*3.142)));
  blue+=vec3(.938,.623,.326)*.32*exp(-4.12*sun);
  float sail=.038*soft(uv*vec2(3.45,42.)+clock*.013);
  float wisp=bell((.372-uv.y+.172*uv.x-.074*uv.x*uv.x+sail)*52.);
  blue+=vec3(.329,.317,.221)*wisp*smoothstep(.412,.75,soft(uv*9.75));
  vec2 q=vec2(uv.x-clock*.0065-.083*travel,uv.y);
  float g=mass(q);
  float cloud=smoothstep(.587,.622,g);
  float cloudStep=mass(q+vec2(-.023,.014));
  float detail=.62*noiseP(q*vec2(187.,219.))+.38*noiseP(q*67.);
  float edge=smoothstep(.029,.091,g-cloudStep+.084*(detail-.51));
  float light=smoothstep(.618,.697,cloudStep+.72*(1.-h)*.067);
  vec3 ice=mix(vec3(.411,.607,.874),vec3(.598,.689,.873),light);
  ice=mix(ice,vec3(.924,.94,.953),.323*edge+.48*smoothstep(.057,.223,h+.027*detail));
  ice+=vec3(.231,.226,.206)*edge*(.47+.49*sin(h*4.8));
  ice=mix(ice,vec3(1.,.934,.802),.427*travel);
  ice+=vec3(.137,.119,.071)*bell((g-.639)*12.);
  ice+=.032*(detail-.44);
  blue=mix(blue,ice,cloud);
  blue+=vec3(.087,.097,.104)*exp(-abs(h-.071)*12.);
  blue+=vec3(.79,.548,.32)*(.146*exp(-7.*sun)+.551*exp(-21.*sun));
  blue+=vec3(.639,.624,.411)*fill(sun-.034);
  // By the last bend the carriage windows and the clouds already reflect
  // the peach light of the shore ahead.
  float evening=smoothstep(.495,.994,travel);
  float gold=sun;
  vec3 sunset=mix(vec3(1.,.712,.371),vec3(.931,.463,.514),smoothstep(.024,.343,h));
  sunset=mix(sunset,vec3(.231,.28,.614),smoothstep(.242,.581,h));
  vec3 rose=mix(vec3(.576,.423,.594),vec3(1.09,.81,.631),light*.618+edge*.473);
  sunset=mix(sunset,rose,cloud*.688);
  sunset+=vec3(.29,.372,.253)*exp(-5.46*gold)+vec3(.281,.447,.37)*fill(gold-.036);
  blue=mix(blue,sunset,evening*.953);
  vec3 change=colorway*smoothstep(.103,.974,travel);
  // A faint first fold of the curtain marks the same pass as the lake.
  float arch=h-.26-.093*sin(4.981*uv.x+.983+clock*.063);
  float glow=smoothstep(-.041,.02,arch)*exp(-max(0.,arch)*8.36);
  vec3 dusk=mix(vec3(.275,.458,.693),vec3(.019,.077,.217),smoothstep(.063,.414,h));
  dusk+=vec3(.094,.77,.457)*glow*(.411+.56*noiseP(vec2(122.*uv.x-.213*clock,h)));
  dusk+=ice*.153*cloud;
  blue=mix(blue,dusk,change.x);
  vec3 spring=mix(vec3(1.,.828,.775),vec3(.243,.61,.834),smoothstep(.055,.443,h));
  spring=mix(spring,vec3(1.,.886,.864)*ice+vec3(.078,.044,.062),cloud*.97);
  vec3 noon=mix(vec3(.758,.937,.959),vec3(.037,.472,.873),smoothstep(.014,.377,h));
  noon=mix(noon,ice*vec3(.957,.991,1.),cloud*.974);
  float disk=.49*fill(sun-.034)+.118*exp(-7.*sun);
  blue=mix(blue,spring+disk*.76,change.y*.933);
  blue=mix(blue,noon+disk,change.z*.935);
  if(twilight>.001){
    float late=smoothstep(.04,.921,travel);
    float w=uv.y-.024*sin(2.13*uv.x-.178);
    float plume=noiseP(vec2(7.3*q.x,71.*w+.541*detail+.873*noiseP(8.*q)));
    float gauze=smoothstep(.36,.89,plume-.74*h);
    vec3 glow=mix(vec3(1.,.543,.372),vec3(.479,.48,.713),late);
    vec3 border=mix(vec3(.511,.241,.448),vec3(.154,.237,.438),late);
    vec3 vault=mix(vec3(.094,.071,.242),vec3(.023,.065,.184),late);
    vec3 rose=mix(glow,border,smoothstep(-.019,.141,h));
    rose=mix(rose,vault,smoothstep(.078,.402,h));
    rose+=vec3(.214,.092,.067)*gauze*(1.-.72*late);
    rose=mix(rose,rose*vec3(.641,.672,.812)+vec3(.163,.063,.066)*light,cloud*.518);
    rose+=vec3(1.,.453,.24)*edge*.112*cloud*(1.-late);
    vec2 point=q*72.;
    float star=seed(floor(point));
    rose+=vec3(.762,.861,1.)*step(.945,star)*bell(length(fract(point)-.5)*11.)*smoothstep(.146,.348,h)*(.675+.267*sin(477.*star+1.1*clock));
    blue=mix(blue,rose,twilight);
  }
  return mix(blue,min(blue,vec3(1.018,.991,.957)),.833);
}
float ridge(vec2 p,float a,float depth){
  float x=p.x*1.46+depth*.991;
  float roll=.481+.476*sin(x*3.6+.4)+.199*sin(7.6*x);
  float y=depth*(.217+.632*soft(vec2(6.08*x,a))+.053*noiseP(vec2(x*77.,a*4.)))*roll;
  return y-p.y;
}
vec3 shore(vec2 p,vec3 c){
  // The nearest hill overtakes its distant silhouette slowly. Never
  // scroll the painted sky at the speed of the track.
  p.x+=.047*travel;
  float edge=ridge(p,2.64,.172);
  float ridge2=ridge(p+vec2(.179+.047*travel,.012),12.1,.126);
  p.x+=.121*travel;
  float ridge3=ridge(p+vec2(-.517,.016),4.62,.109);
  float granite=soft(vec2(p.x*57.+p.y*39.,p.y*86.));
  vec3 remote=mix(vec3(.378,.687,.853),vec3(1.,.723,.604),.51*travel);
  vec3 hills=mix(vec3(.20,.488,.681),vec3(.739,.501,.55),.665*travel);
  float light=step(.462,granite+sin(p.x*56.)*.088);
  vec3 change=colorway*smoothstep(.142,.951,travel);
  float summit=fill(edge-.031+.038*(granite-.381));
  remote=mix(remote,mix(vec3(.148,.241,.405),vec3(.684,.788,.872),.911*summit),change.x);
  hills=mix(hills,mix(vec3(.036,.087,.148),vec3(.246,.321,.452),light),change.x);
  hills=mix(hills,vec3(.326,.498,.467)+vec3(.376,.218,.226)*step(.58,granite),change.y);
  hills=mix(hills,vec3(.089,.38,.368)+vec3(.131,.287,.054)*light,change.z);
  remote=mix(remote,vec3(.281,.224,.389)+vec3(.103,.041,.023)*(1.-travel),twilight);
  hills=mix(hills,vec3(.092,.079,.193)+vec3(.064,.038,.061)*(1.-travel),twilight);
  c=mix(c,remote+.024*light,fill(-edge));
  c=mix(c,hills+(.078*light+.061*granite)*(1.-.714*twilight),fill(-ridge2));
  c=mix(c,hills*vec3(.572,.678,.789)+vec3(.134,.175,.121)*light*(1.-.743*twilight),fill(-ridge3));

  if(twilight>.001){
    vec2 lane=p*vec2(133.,262.);
    float light=seed(floor(lane));
    float lit=step(.851,light)*fill(-ridge3)*smoothstep(-.013,.005,p.y)*(1.-smoothstep(.015,.052,p.y));
    vec2 lamp=(fract(lane)-.5)*vec2(.62,.37);
    c+=twilight*lit*vec3(1.,.607,.271)*(bell(length(lamp)*8.41)+.181);
  }
  float bank=noiseP(vec2(11.*p.x+.042*clock,34.*p.y));
  float mist=exp(-abs(p.y-.006-.018*bank)*26.)*(1.-.788*twilight);
  vec3 air=mix(vec3(.56,.803,.851),vec3(1.,.687,.416),smoothstep(.457,.98,travel));
  return mix(c,air,mist*(.194+.146*bank))+.034*granite;
}`;

export function saltAir(
  scene: T.Scene,
  clock: T.IUniform<number>,
  travel: T.IUniform<number>,
  colorway: T.IUniform<T.Vector3>,
  twilight: T.IUniform<number>,
  mileage: T.IUniform<number>,
) {
  const sky = new T.Mesh(
    new T.SphereGeometry(224, 48, 32),
    new T.ShaderMaterial({
      uniforms: { clock, travel, colorway, twilight, mileage },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 dir;void main(){
     dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
    }`,
      fragmentShader:
        coast +
        `
    varying vec3 dir;
    void main(){
      vec3 d=normalize(dir);
      vec2 q=vec2(atan(d.x,-d.z),d.y);
      vec3 c=afternoon(q,d);
      c=shore(q,c);
      gl_FragColor=vec4(c+.031*grit(),1.);
    }`,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -20;
  scene.add(sky);
  const water = new T.PlaneGeometry(348, 213);
  water.rotateX(-Math.PI / 2);
  water.translate(0, -5.8, -64);
  const sea = new T.Mesh(
    water,
    new T.ShaderMaterial({
      uniforms: { clock, travel, colorway, twilight, mileage },
      vertexShader: `varying vec3 P;void main(){
      P=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
      fragmentShader:
        paint +
        `
      uniform float clock,travel,twilight,mileage;uniform vec3 colorway;varying vec3 P;
      void main(){
        vec3 ray=normalize(P-cameraPosition);
        vec2 x=P.xz;
        float dist=length(P-cameraPosition);
        vec2 p=x*vec2(.286,1.81);
        float tide=noiseP(p*.247+clock*.13);
        float wave=soft(p*.681+vec2(.13,-.36)*clock+tide);
        float lane=sin(p.y*2.37+wave*4.5+clock*.8+p.x*.7);
        float crest=noiseP(p*vec2(1.74,2.531)-.638*clock+wave*1.981);
        float foam=smoothstep(.746,.853,.5*wave+.73*crest);
        float swash=step(.523,wave)*.28+.122*step(.46,tide)+.246*step(.831,lane);
        vec3 sea=mix(vec3(.036,.314,.573),vec3(.148,.709,.818),.67*swash+wave*.371);
        sea=mix(sea,vec3(.114,.331,.597),.37*travel);
        float horizonLight=mix(-.27,-.024,smoothstep(.14,.99,travel));
        float glow=bell((ray.x-horizonLight+(wave-.5)*.41)*6.5);
        float sun=glow*(.024+.367*step(.681,crest)+.38*step(.69,wave));
        sea+=vec3(.394,.651,.694)*foam*.46;
        sea+=mix(vec3(1.,.877,.617),vec3(1.,.573,.24),travel)*sun;
        sea=mix(sea,vec3(.647,.896,.929),smoothstep(28.,144.,dist)*.48);
        float shadow=bell((P.z+3.)*.341)*.434;
        float evening=smoothstep(.498,.998,travel);
        float horizon=smoothstep(0.,.889,-ray.y);
        vec3 violet=mix(vec3(.893,.511,.493),vec3(.195,.259,.527),horizon);
        float ember=bell((ray.x-horizonLight+(wave-.435)*.182)*9.5);
        violet+=vec3(.42,.257,.164)*swash+vec3(.924,.576,.187)*(.222+1.15*step(.555,crest))*ember;
        sea=mix(sea,violet,.879*evening);
        vec3 air=smoothstep(.21,.955,travel)*colorway;
        sea=mix(sea,vec3(.034,.088,.219)+vec3(.176,.554,.816)*(.026*foam+.452*swash)+vec3(.122,.742,.431)*glow*crest*.164,air.x);
        sea=mix(sea,vec3(.187,.387,.459)+swash*vec3(.259,.441,.315)+vec3(.824,.727,.617)*sun,air.y);
        sea=mix(sea,vec3(.032,.27,.579)+swash*vec3(.214,.517,.346)+vec3(.954,.843,.593)*sun,air.z);
        if(twilight>.001){
          float evening=smoothstep(.1,.961,travel);
          vec3 dusk=mix(vec3(.242,.142,.267),vec3(.027,.088,.187),evening);
          dusk+=vec3(.213,.178,.321)*(.471*swash+.277*foam+.195*wave);
          float path=bell((ray.x+.612+(wave-.53)*.41)*7.53);
          dusk+=vec3(.427,.194,.131)*(1.-evening)*path*(.47+step(.565,crest));
          float lights=noiseP(vec2(184.*ray.x+(wave-.453)*6.7,18.));
          dusk+=vec3(1.,.581,.238)*smoothstep(.761,.866,lights)*swash;
          vec2 direction=normalize(vec2(7.78,-25.7)-cameraPosition.xz);
          float flare=bell((dot(normalize(ray.xz),vec2(-direction.y,direction.x))+.114*(wave-.478))*26.);
          float flash=.61+.65*pow(.5+.5*sin(clock*.937),22.);
          dusk+=vec3(1.,.613,.286)*flare*flash*(.242+swash*1.618);
          sea=mix(sea,dusk,twilight);
        }
        sea*=1.-shadow;
        // Reflect the curved viaduct. Intersect the reflected view with
        // the support cylinder, then measure each pier in track units.
        vec2 v=ray.xz;
        vec2 ro=vec2(P.x,P.z+64.);
        float angle=dot(ro,v);
        float k=dot(v,v);
        float d=angle*angle-k*(dot(ro,ro)-4096.);
        if(d>0.&&angle<0.&&k>.001){
          float hit=(-angle-sqrt(d))/k;
          vec2 rail=ro+v*hit;
          float height=P.y-ray.y*hit+.51*(crest-.492)+.91*(wave-.54);
          float side=atan(rail.x,rail.y)*64.+mileage;
          float pillar=abs(mod(side+5.224+.91*(wave-.486)+.73*(tide-.5),10.448)-5.224);
          float pillarShade=fill(pillar-mix(1.,.642,smoothstep(-5.,-3.91,height)));
          float below=1.-smoothstep(-1.451,-.674,height);
          float dark=step(0.,hit)*(.21+.323*tide);
          sea=mix(sea,vec3(.062,.198,.297),dark*pillarShade*below);
          sea=mix(sea,vec3(.819,.227,.097),dark*.643*bell((height+.81)*1.46));
        }
        gl_FragColor=vec4(sea+.036*grit(),1.);
      }`,
    }),
  );
  scene.add(sea);

  // A loose flock follows the wind from offshore, then scatters on a tap.
  const rng = stable(285),
    shape = new T.BufferGeometry();
  const verts: number[] = [],
    seed: number[] = [];
  for (let j = 0; j < 26; j++) {
    const x = rng(),
      y = rng(),
      z = rng();
    for (const sign of [-1, 1])
      for (const [s, h] of [
        [0, 0],
        [0.482, 0.154],
        [1, 0.326],
        [0, 0],
        [0.374, 0.24],
        [0.482, 0.154],
      ]) {
        verts.push(sign * s, h, 0);
        seed.push(x, y, z);
      }
  }
  shape.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  shape.setAttribute('bird', new T.Float32BufferAttribute(seed, 3));
  const gust = { value: 0 };
  const flock = new T.Mesh(
    shape,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { clock, travel, gust },
      vertexShader: `attribute vec3 bird;uniform float clock,travel,gust;varying float warm;
      void main(){
       float k=bird.z;
       vec3 p=position;
       p.y+=abs(p.x)*(.316*sin(clock*(3.74+1.303*k)+43.*k)-.11);
       p*=.224+.244*k;
       p.x+=-16.+23.*bird.x+.991*sin(clock*.287+k)+travel*7.;
       p.y+=5.43+3.298*bird.y+1.57*bird.x+.35*sin(bird.x*27.+clock*.829)+gust*(1.+3.*k);
       p.z-=12.+9.*k;
       warm=k;
       gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `varying float warm;void main(){gl_FragColor=vec4(mix(vec3(.121,.213,.312),vec3(1.,.994,.843),step(.693,warm)),1.);}`,
    }),
  );
  flock.frustumCulled = false;
  scene.add(flock);
  // Flakes blow behind the moving carriages, with a few close to the
  // lens. They are occluded by the real train, glass and viaduct.
  const r = stable(3112);
  const drift = new T.BufferGeometry();
  drift.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: 3 * 622 }, () => r()),
      3,
    ),
  );
  const flurry = new T.Points(
    drift,
    new T.ShaderMaterial({
      uniforms: { clock, travel, colorway, twilight, mileage },
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform vec3 colorway;uniform float clock,travel,mileage,twilight;varying float fade,angle,seedHead;
    void main(){
      vec3 p=position;float lamina=colorway.y;
      float t=clock*.05+travel*.694;
      angle=clock*1.611+p.z*643.;
      vec3 w=vec3((fract(p.x-t*(1.226+p.z*1.21))-.5)*52.,
             17.*fract(p.y-t*(.833+p.x*.428)) - 4.+.41*sin(angle),p.z*32.-21.);
      // Low seeds lift just above the verge. Snow and blossom retain
      // their own heights and drift when heading to the other seasons.
      seedHead=1.-smoothstep(.17,.51,colorway.x+colorway.y);
      float wind=mod(64.*p.x-mileage+.36*clock,64.)-32.;
      float lift=.5+.5*sin(1.21*clock+p.z*106.);
      vec3 tuft=vec3(wind,-3.07+2.84*p.y+.41*lift,12.7+5.36*p.z);
      w=mix(w,tuft,seedHead);
      vec4 q=modelViewMatrix*vec4(w,1.);
      gl_Position=projectionMatrix*q;
      float d=max(.96,-q.z);
      float power=colorway.x+.346*lamina;
      fade=power*smoothstep(.19,.818,travel)*smoothstep(3.,12.,-q.z);
      float sparkle=lift*lift*step(.71,p.y)*(.58+.29*travel);
      fade=mix(fade,sparkle*smoothstep(6.,16.,-q.z)*(1.-twilight),seedHead);
      gl_PointSize=clamp(mix(64.+32.*p.y+86.*lamina,23.+39.*p.z,seedHead)/d,1.,11.);
    }`,
      fragmentShader: `uniform vec3 colorway;varying float fade,angle,seedHead;
      void main(){
        vec2 v=gl_PointCoord-.5;
        float c=cos(angle),s=sin(angle);
        v=mat2(c,s,-s,c)*v;
        float r=length(v*vec2(1.,1.1+colorway.y));
        vec3 tint=mix(vec3(.814,.911,1.),vec3(1.,.731,.678),colorway.y);
        gl_FragColor=vec4(mix(tint,vec3(1.,.88,.46),seedHead),fade*(1.-smoothstep(.16,.51,r))*.88);
      }`,
    }),
  );
  flurry.frustumCulled = false;
  scene.add(flurry);
  return gust;
}
