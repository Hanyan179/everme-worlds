// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { kit, paint } from './model';

// In carriage coordinates. Both the station and the illustration look at
// this pane while the roofs, landscape and light outside it change.
export const carriageView = {
  eye: [-0.36, 1.986, 5.44],
  pane: [0, 1.672, 1.0515],
} as const;

const enamel =
  paint +
  `
  varying vec3 p,N,sight;
  uniform float number,clock,travel,night,at;
  uniform vec3 selected,season;
  uniform sampler2D nextShore;
  uniform float through;
  uniform vec2 pixels;
  // One quiet passenger leans towards a visitor and blinks occasionally.
  vec3 passenger(vec3 sky,vec2 p){
     float breath=sin(clock*1.83);
     float notice=max(selected.y,selected.z);
     p.y+=.153-.01*breath-.062*notice;
     p.x+=.013*sin(clock*.972);
     float tilt=.164*sin(clock*.77)+.204*(selected.y-selected.z);
     p=mat2(cos(tilt),sin(tilt),-sin(tilt),cos(tilt))*p;
     vec2 side=vec2(abs(p.x),p.y);
     float ear=abs(side.x-.101-.192*side.y)-.053+.317*(side.y-.039);
     ear=max(ear,max(.037-side.y,side.y-.16));
     float head=length(p*vec2(.819,1.))-.113;
     float body=length((p+vec2(0.,.196))*vec2(1.35,.817))-.148;
     float outline=min(min(ear,head),body);
     vec3 coat=mix(vec3(.994,.614,.211),vec3(.999,.906,.75),fill(-.015+p.y+.49*abs(p.x)));
     float blaze=step(.014,p.y)*fill(.126-abs(p.x)*.36-p.y);
     coat=mix(coat,vec3(.764,.28,.047),blaze*.424);
     float down=fill(ear+.018);
     coat=mix(coat,vec3(1.,.577,.486),down);
     float blink=pow(.5+.5*cos(clock*1.43+.4),144.);
     // A red neckerchief echoes the travel sketch in the study.
     float tie=p.y+.103+.019*p.x+.003*breath;
     float silk=max(abs(tie)-.012,side.x-.077);
     coat=mix(coat,vec3(.827,.121,.055),fill(silk));
     coat=mix(coat,vec3(1.,.721,.261),fill(length(vec2(p.x,tie+.013))-.014));
     coat=mix(coat,vec3(.653,.227,.037),.49*fill(length((side-vec2(.032,.094)) * vec2(3.6,.74))-.029));
     vec2 eye=side-vec2(.061,.002);
     eye.x+=sign(p.x)*(.008*sin(clock*.623)+.013*through);
     eye.y*=1.+8.*blink;
     float iris=fill(length(eye*vec2(1.44,.931))-.018);
     float nose=fill(length((p+vec2(0.,.026))*vec2(1.,1.53))-.014);
     float smile=fill(abs(length((side-vec2(.017,-.027))*vec2(.93,1.15))-.016)-.0027)*step(p.y,-.029);
     vec3 ink=vec3(.181,.086,.053);
     coat=mix(coat,ink,max(max(iris,nose),smile));
     coat+=vec3(.96)*fill(length(eye-vec2(.002,.007))-.005);
     vec3 color=mix(sky,ink,fill(outline-.006));
     color=mix(color,coat,fill(outline));
     vec2 whisker=side-vec2(.1,-.051);
     float hair=abs(abs(whisker.y+.119*whisker.x)-.012-.093*whisker.x);
     color=mix(color,ink,.78*fill(max(hair-.0016,abs(whisker.x-.022)-.052)));
     return color;
  }
  // The same lighthouse as the one on the viaduct. An old ticket
  // rises from the sill, leaving the coats, faces and straps visible.
  vec3 keepsake(vec3 glass,vec2 v,float lift){
    vec2 q=v-vec2(.015,-.443+.248*lift);
    q=mat2(.991,-.134,.134,.991)*q;
    vec2 size=vec2(.241,.105);
    float notch=length(vec2(q.x-.123,abs(q.y)-.105))-.019;
    float paper=box(q,size,.014)*(1.-fill(notch));
    vec3 stock=vec3(1.,.933,.729);
    vec3 ink=vec3(.073,.136,.197);
    vec3 red=vec3(.831,.214,.104);
    vec3 ground=mix(vec3(.979,.54,.362),vec3(.26,.463,.724),season.x);
    ground=mix(ground,vec3(.998,.667,.726),season.y);
    ground=mix(ground,vec3(.25,.698,.831),season.z);
    vec2 p=q+vec2(.059,.0);
    vec3 sky=mix(ground,stock,smoothstep(.031,.039,length(p-vec2(.046,.029)))*.14);
    sky=mix(sky,stock,fill(length(p-vec2(.046,.029))-.031));
    float coast=-.053+.051*bell(12.*(p.x+.115))+.008*sin(p.x*57.);
    sky=mix(sky,ink,fill(p.y-coast));
    sky=mix(sky,stock,.62*fill(abs(p.y+.067+.003*sin(p.x*96.))-.002));
    p.x+=.064;
    float shaft=fill(max(abs(p.x)-.022+.072*p.y,abs(p.y-.008)-.041));
    sky=mix(sky,mix(stock,red,fill(abs(p.y-.015)-.011)),shaft);
    sky=mix(sky,ink,fill(max(abs(p.x)-.026,abs(p.y-.043)-.005)));
    sky=mix(sky,ink,fill(max(abs(p.x)-.019,abs(p.y-.054)-.011)));
    sky=mix(sky,stock,fill(max(abs(p.x)-.01,abs(p.y-.054)-.007)));
    vec3 c=mix(stock,sky,box(q+vec2(.059,.0),vec2(.159,.083),.003));
    c=mix(c,ink,fill(abs(q.x-.123)-.002)*step(.43,fract(q.y*57.)));
    vec2 stamp=q-vec2(.181,.024);
    c=mix(c,red,fill(abs(length(stamp)-.032)-.006));
    c=mix(c,red,box(stamp+vec2(.0,.069),vec2(.034,.005),.001));
    return mix(glass*(1.-.41*box(q+vec2(.014,.015),size,.019)),c,paper);
  }
  vec3 glass(vec2 v,float id){
    float u=seed(vec2(id,number+3.035));
    float pane=id-12.*number;
    float held=pane==0.?selected.y:(pane==-2.?selected.x:(pane==2.?selected.z:0.));
    vec3 sky=mix(vec3(.074,.234,.317),vec3(.207,.537,.625),v.y+.4);
    float route=p.x+at;
    vec3 eye=normalize(sight);
    float field=.11*sin(route*.15+eye.x*.7)+.027*noiseP(vec2(route*.84+eye.x,18.));
    vec3 c=mix(sky,vec3(.07,.144,.214),smoothstep(.01,.024,field-v.y));
    float pole=fill(abs(v.x-.169)-.013);
    c=mix(c,vec3(.416,.542,.539),pole*.52);
    // Glimpses of seats and other passengers, fixed to each window.
    float warm=smoothstep(.236,.921,night+.147*travel);
    float ceiling=smoothstep(-.28,.31,v.y);
    vec3 cabin=mix(vec3(.264,.159,.158),vec3(1.06,.782,.456),.276+.71*ceiling);
    c=mix(c,cabin*(.74+.28*u),warm);
    c+=vec3(1.,.764,.437)*warm*bell(49.*(v.y-.251))*.207;
    // Passing water and wooded hills stay visible through the far panes.
    float slope=route*.217+eye.x*.37;
    float coast=.061*sin(slope*3.1)+.036*cos(slope*9.4)+.013*sin(21.*slope)+.017;
    c=mix(c,vec3(.122,.172,.216)+vec3(.233,.039,.066)*warm,
          smoothstep(.0,.014,coast-v.y)*(.31+.25*ceiling));
    float sea=smoothstep(.097,.104,-v.y);
    c=mix(c,vec3(.106,.246,.312)+vec3(.292,.018,.023)*warm,.46*sea);
    c+=vec3(.432,.327,.281)*sea*bell(83.*(v.y+.139+.014*sin(slope*15.)))*.21;
    // Hand straps, a small rucksack and profiles turned to face the view.
    float rope=v.x-.171-.017*sin(clock*2.134+id)*(.4-v.y);
    vec2 loop=vec2(rope,v.y-.052);
    float strap=min(max(abs(rope)-.004,.089-v.y),abs(length(loop)-.037)-.005);
    vec3 ink=vec3(.068,.091,.147);
    c=mix(c,ink,.67*fill(strap));
    vec2 bench=v-vec2(.227,-.303);
    c=mix(c,ink,box(bench,vec2(.166,.143),.047));
    c+=vec3(.227,.118,.05)*box(bench-vec2(.0,.122),vec2(.124,.004),.004)*warm;
    if(u>.392&&abs(id-13.)>.1){
      vec2 pose=v-vec2((u-.61)*.372,-.046+.042*sin(id*3.));
      pose.x*=sign(u-.637);
      pose.y+=.009*sin(clock*1.75+id)-.071*held;
      vec2 face=pose+vec2(.009,.0);
      float fringe=length((face-vec2(-.005,.015))*vec2(1.104,1.))-.073;
      float hair=min(fringe,length((face+vec2(.043,.021))*vec2(1.45,.75))-.041);
      if(u>.79)hair=min(hair,length(face+vec2(.071,-.047))-.034);
      float chin=length((face-vec2(.018,-.015))*vec2(1.087,.94))-.057;
      float nose=max(abs(face.y+.019+.28*(face.x-.057))-.008,max(.051-face.x,face.x-.081-.52*(face.y+.021)));
      float neck=abs(face.x+.009)-.029;
      float jacket=length((pose+vec2(.042,.248))*vec2(1.21,.741))-.122;
      float collar=length((pose+vec2(.019,.112))*vec2(.617,1.344))-.052;
      float figure=min(min(min(hair,chin),min(nose,max(neck,abs(face.y+.081)-.048))),min(jacket,collar));
      vec3 rim=vec3(.682,.394,.158)*(.33+.67*warm);
      vec2 temple=face-vec2(.023,.0);
      float fringeLine=.017+.009*cos(122.*temple.x+.85)-.009*sin(151.*temple.x);
      float shade=fill(min(chin,nose))*smoothstep(-.018,.001,temple.x)*(1.-smoothstep(fringeLine-.003,fringeLine+.004,temple.y));
      vec2 eye=temple-vec2(.024,-.009);
      float lid=fill(max(abs(eye.y-.217*eye.x)-.0024,abs(eye.x)-.009));
      vec3 tint=ink+vec3(.046,.027,.017)*warm;
      tint+=rim*(.45*shade+.139*fill(nose))*(1.-lid);
      tint=mix(tint,vec3(.398,.113,.062),.858*fill(collar));
      tint+=rim*.163*fill(max(abs(pose.y+.107-.18*pose.x)-.004,collar));
      tint+=rim*.41*bell(208.*figure)*smoothstep(-.271,.124,pose.x+.6*pose.y);
      c=mix(c,tint,fill(figure));
    }
    float k=fract(.109*route+.162*v.y+.35*eye.x);
    float streak=smoothstep(.68,.714,k)*(1.-smoothstep(.89,.99,k));
    c+=vec3(.42,.721,.815)*(.21*streak+.105*bell((k-.744)*72.))*(1.-.86*night);
    c+=.066*bell((k-.416)*41.);
    if(abs(id-13.)<.01){
      c=passenger(c,v);
      vec2 paw=vec2(abs(v.x)-.089,v.y+.302+.003*cos(clock*1.83));
      c=mix(c,vec3(.987,.822,.663),fill(length(paw*vec2(.84,1.))-.034));
      c*=1.-.41*fill(max(abs(abs(paw.x)-.011)-.0015,paw.y-.017));
    }
    // Skylight rolls over the glass, including its passengers.
    float tint=bell((v.y-.201-v.x*.12)*7.74);
    c+=vec3(.086,.137,.162)*tint*(.96-.731*warm);
    if(held>.001){
      c+=vec3(.58,.327,.098)*held*smoothstep(-.214,.274,v.y)*.63;
      c=keepsake(c,v,held);
    }
    return c;
  }
  void main(){
    float y=p.y;
    vec3 ink=vec3(.097,.129,.175);
    vec3 tomato=vec3(.823,.131,.088);
    vec3 body=mix(tomato,vec3(.988,.885,.677),step(-.381,y));
    body=mix(body,vec3(.976,.847,.611),step(.835,y));
    body=mix(body,ink,step(.984,y));
    body=mix(body,vec3(.996,.916,.821),step(.09,abs(N.y))*.493);
    body=mix(body,tomato,step(.69,y)*(1.-step(.816,y)));
    body=mix(body,vec3(.983,.707,.329),fill(abs(y+.674)-.032));
    body=mix(body,vec3(.461,.06,.083),fill(abs(y+.934)-.067));
    float shine=0.;
    float pane=0.;
    if(abs(N.z)>.31){
       float x=p.x;
       float i=floor(x/.864+.5);
       float center=abs(i);
       bool door=abs(x)>2.24&&abs(x)<3.36;
       vec2 pos=vec2(x-.864*i,y-.103);
       vec2 size=vec2(.342,.316);
       if(door){
         float frame=abs(abs(x)-2.804);
         body=mix(body,ink,fill(abs(frame-.433)-.014)*step(y,.641));
         body=mix(body,vec3(.49,.199,.15),fill(frame-.416)*step(y,.621)*.13);
         body=mix(body,ink,fill(frame-.009)*step(y,.621));
         pos=vec2(frame-.217,y-.093);size.x=.139;
         body=mix(body,vec3(.912,.743,.591),step(.417,frame)*.37);
       }
       if(center<=2.||door||abs(x)>3.389){
         float windowId=i+number*12.;
         if(abs(x)>3.389){pos.x=abs(x)-3.627;size.x=.152;}
         body=mix(body,ink,box(pos,size+.047,.081));
         body=mix(body,vec3(.485,.567,.61),box(pos,size+.023,.056));
         body=mix(body,glass(pos,windowId)*(.87+.17*smoothstep(-.279,.093,pos.y)),box(pos,size,.05));
         shine=box(pos,size,.05);
         if(center<.5&&number==1.&&N.z>.95)pane=shine;
         body=mix(body,ink,box(pos-vec2(.0,.151),vec2(size.x,.008),.004));
         vec2 lip=pos-vec2(.0,-size.y-.068);
       body*=1.-.14*box(lip+vec2(.0,.013),vec2(size.x,.016),.008);
       body+=.187*box(lip,vec2(size.x,.009),.005);
       }
       float seam=fill(abs(abs(x)-3.316)-.013);
       body=mix(body,ink,seam*.553);
       if(abs(x)<1.056)body=mix(body,vec3(1.,.946,.724),box(vec2(x,y+.76),vec2(.107,.031),.036));
    }else if(abs(N.x)>.47){
       float x=abs(p.z);
       vec2 pos=vec2(x-.431,y-.08);
       body=mix(body,ink,box(vec2(p.z,y-.186),vec2(.879,.566),.13));
       body=mix(body,glass(pos,11.),box(pos,vec2(.366,.395),.067));
       body=mix(body,vec3(1.,.83,.421),box(vec2(p.z,y-.624),vec2(.342,.049),.025));
       body=mix(body,ink,box(vec2(p.z,y+.971),vec2(.93,.083),.046));
       float light=length(vec2(x-.742,y+.561));
       body=mix(body,ink,fill(light-.142));
       body=mix(body,vec3(1.28,1.13,.743),fill(light-.09));
       body+=vec3(.498,.241,.096)*bell(light*4.);
       shine=box(vec2(p.z,y-.186),vec2(.879,.566),.13)+fill(light-.099);
    }
    vec3 shade=mix(vec3(.722,.682,.729),vec3(.998,.984,.916),.5+.5*dot(normalize(N),normalize(vec3(-.62,.66,.34))));
    vec3 color=body*shade+.067+vec3(.114,.083,.024)*step(.52,N.y);
    color=mix(color,mix(color*color*vec3(.33,.357,.481),body,min(1.,shine)),night);
    float spill=exp(-max(.0,-y-.262)*3.21)*(1.-smoothstep(-.4,.751,y));
    color+=vec3(.165,.084,.032)*spill*night*(1.-shine);
    color*=.935+.065*smoothstep(-.961,.38,y);
    // The same enamel catches the changing light on the way home.
    vec3 view=normalize(sight);
    float sun=mix(-.274,-.025,smoothstep(.14,.99,travel));
    float angle=view.x+sun+.083*y;
    float stripe=bell(angle*8.34);
    vec3 amber=mix(vec3(.617,.835,1.),vec3(1.,.669,.311),smoothstep(.36,.872,travel));
    // The silhouette of each overhead mast sweeps the sill and the
    // same pane together. Their interval matches the physical viaduct.
    float pole=mod(at+p.x+.317*y+5.224,10.448)-5.224;
    float shadeLine=bell(pole*4.91)+.39*bell(pole*1.36);
    float day=1.-.87*night;
    color*=1.-day*.113*shadeLine;
    color+=amber*day*stripe*(.054+.146*shine);
    color+=amber*day*bell(57.*angle)*(.186*shine+.31*bell((y-.739)*27.));
    color+=vec3(.085,.056,.034)*bell((y-.697)*82.)*(1.-night*.56);
    if(pane>.001&&through>.001){
       vec2 screen=gl_FragCoord.xy/pixels;
       float glare=.5+.5*cos(9.52*screen.x+1.73*screen.y-clock*.76);
       float ridge=bell((p.y-.254)*103.)*(1.-smoothstep(.43,.713,through));
       float warmth=sin(3.141593*through);
       // The central pane reflects the new shore before the camera reaches
       // it. Bring the horizon to full size with the pane, without a jump.
       vec2 crop=vec2(p.x,p.y-.103)/.644;
       vec2 frame=.5+crop*min(vec2(1.),pixels.yx/max(vec2(1.),pixels));
       vec3 coast=texture2D(nextShore,mix(clamp(frame,.001,.999),screen,smoothstep(.18,.964,through))).rgb;
       vec3 reflection=vec3(.161,.246,.289)*(.24+.62*glare);
       color=mix(color,coast+reflection*warmth,
          pane*smoothstep(.054,.809,through)*(1.-ridge*.864));
    }
    gl_FragColor=vec4(color+grit()*.022*(1.-night)*(1.-through),1.);
  }`;

export function trainCar(clock: T.IUniform<number>, travel: T.IUniform<number>, index: number, night = false) {
  const parts = kit(night);
  const graphite = 0x243440,
    slate = 0x526370,
    shadow = 0x151c2d,
    silver = 0xb1b2a8;
  parts.block([0, 0.446, 0], [7.68, 0.268, 2.03], graphite);
  parts.block([0, 0.25, 0], [2.92, 0.364, 1.71], slate);
  parts.block([0, 2.681, 0], [7.46, 0.141, 1.844], slate);
  for (let j = -1; j <= 1; j++) {
    parts.block([j * 2.08, 2.869, 0], [1.563, 0.237, 1.14], silver);
    for (let i = 0; i < 6; i++) parts.block([j * 2.08 - 0.63 + i * 0.249, 3, 0], [0.138, 0.019, 0.847], slate);
  }
  for (const side of [-1, 1]) {
    for (const x of [-2.89, -1.96, 1.96, 2.89]) {
      parts.wheel([x, 0.243, 0.797 * side], 0.289, 0.166, shadow);
      parts.wheel([x, 0.243, 0.894 * side], 0.182, 0.032, slate);
      parts.wheel([x, 0.243, 0.923 * side], 0.067, 0.031, silver);
    }
    for (const x of [-2.382, 2.382]) parts.block([x, 0.239, 0.939 * side], [1.711, 0.143, 0.064], graphite);
    parts.block([0, 0.548, side * 1.051], [7.661, 0.073, 0.072], slate);
    parts.block([0, 2.528, side * 0.966], [7.681, 0.059, 0.073], silver);
    for (const x of [-3.36, 3.36]) parts.pipe([x, 0.58, side * 1.059], [x, 2.11, side * 1.059], 0.019, slate);
    if (index === 1) {
      parts.pipe([0.557, 3.01, side * 0.328], [-0.532, 3.521, side * 0.328], 0.03, graphite);
      parts.pipe([-0.532, 3.521, side * 0.328], [0.53, 4.027, side * 0.328], 0.03, graphite);
    }
  }
  if (index === 1) parts.block([0.523, 4.032, 0], [0.187, 0.057, 1.475], slate);
  for (const direction of [-1, 1]) {
    const end = (index === 0 && direction === 1) || (index === 2 && direction === -1);
    if (!end) {
      parts.block([direction * 4.035, 1.498, 0], [0.213, 1.703, 1.61], shadow);
      for (let j = 0; j < 3; j++) {
        parts.block([direction * (3.998 + j * 0.063), 1.498, 0], [0.022, 1.772, 1.686], graphite);
      }
    }
    parts.block([direction * 3.878, 0.517, 0], [0.313, 0.152, 1.81], slate);
    parts.block([direction * 4.063, 0.396, 0], [0.361, 0.192, 0.329], graphite);
  }
  const base = parts.finish();
  const selected = { value: new T.Vector3() },
    season = { value: new T.Vector3() },
    dusk = { value: Number(night) };
  const at = { value: (1 - index) * 8.249 };
  const nextShore: T.IUniform<T.Texture | null> = { value: null };
  const pixels = { value: new T.Vector2(1, 1) },
    through = { value: 0 };
  const coach = new T.Mesh(
    new RoundedBoxGeometry(7.97, 2.123, 2.103, 3, 0.196),
    new T.ShaderMaterial({
      uniforms: {
        number: { value: index },
        at,
        clock,
        travel,
        night: dusk,
        selected,
        season,
        nextShore,
        pixels,
        through,
      },
      vertexShader: `varying vec3 p,N,sight;
     void main(){
       p=position; N=normal;
       vec4 world=modelMatrix*vec4(position,1.);
       sight=(cameraPosition-world.xyz)*mat3(modelMatrix);
       gl_Position=projectionMatrix*viewMatrix*world;
     }`,
      fragmentShader: enamel,
    }),
  );
  coach.position.y = 1.569;
  coach.onBeforeRender = (renderer) => {
    if (nextShore.value) renderer.getDrawingBufferSize(pixels.value);
  };
  base.add(coach);
  return { base, selected, season, nextShore, through, dusk, at };
}
