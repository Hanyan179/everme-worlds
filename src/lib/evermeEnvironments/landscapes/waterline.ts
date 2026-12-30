// SPDX-License-Identifier: AGPL-3.0-only
import { bowLight, mastLight } from '../launchLights';

// The meshed bay and the wet lens evaluate the same waves in metres.
export const waveShape = `
float waveHeight(vec2 p,float t){
  float r=sin(dot(p,vec2(1.9,3.15))-t*1.624);
  float q=sin(dot(p,vec2(-4.31,6.64))-t*2.1+.517*r);
  float cap=sin(dot(p,vec2(11.24,8.557))-t*2.774+.39*q);
  float ripple=sin(p.x*23.143-p.y*6.314+t*3.153+r);
  return .028*r+.016*q+.009*cap+.0041*ripple+.0023*sin(p.x*47.+p.y*33.+t*5.135+1.6*cap);
}`;

// A ray near the pupil meets air, the meniscus, or water. Trace the
// submerged part of the nearest hull at its live position and heading.
export const waterSurface =
  waveShape +
  `
vec3 throughWater(vec2 uv,bool sinking){
  vec2 q=clamp(uv,.001,.999);
  return sinking?texture2D(to,q).rgb:texture2D(from,q).rgb;
}
vec3 throughAir(vec2 uv,bool sinking){
  vec2 q=clamp(uv,.001,.999);
  return sinking?texture2D(from,q).rgb:texture2D(to,q).rgb;
}

vec3 belowHull(vec3 light,vec3 eye,vec3 ray,float extent,float rough){
  if(moored.z<.042||extent<.001)return light;
  // Use the boat's entire moving frame, including pitch and roll.
  // The turn of the bilge wraps from its painted planks into shadow.
  vec3 o=(inverseBoat*vec4(eye,1.)).xyz;
  vec3 d=normalize(mat3(inverseBoat)*ray);
  if(d.z>=-.042||o.z<.0)return light;
  vec3 q=o-d*(o.z/d.z);
  // The passage gives the full-size launch the same 2.73 m longitudinal
  // unit on departure and on return. A collection sloop retains its own
  // model units. Account for the model scale before testing that metric.
  vec3 longitudinal=vec3(inverseBoat[0].x,inverseBoat[1].x,inverseBoat[2].x);
  bool launch=abs(length(longitudinal)*moored.z*2.73-1.)<.001;
  if(abs(q.x)>.99||q.y<-.437||q.y>(launch?.418:.252))return light;
  float y=q.y+.007*(rough-.5);
  float u=clamp((q.x+.873)/1.718,.0,1.);
  float beam=pow(max(0.,sin(3.141593*u)),.718);
  float deepest=(.079+.044*u)*beam;
  float lip=.184*beam*max(.0,d.y);
  float top=.032+lip;
  float base=deepest+lip*.817;
  if(launch){
    // The 4.879 m launch in landingLife has a square transom at -X
    // and a rising stem at +X. InverseBoat has normalised it by the
    // compositor's 2.73/2.141 m units. Tilt rides with the actual boat.
    u=clamp(.5+q.x*(2.73/4.879),0.,1.);
    float section=pow(max(.0,1.-pow(u,2.1)),.718)*(.708+.26*sin(4.021*u));
    beam=smoothstep(-.901,-.876,q.x)*section;
    lip=.258*beam*clamp(d.y/max(.12,-d.z),.0,.91);
    base=(.285-.273*u*u*u)/2.141+.852*lip;
    top=.017+lip+.006*(rough-.5);
  }
  float body=smoothstep(-.012,.012,min(base+y,top-y))*smoothstep(.0,.116,beam);
  // Fair the centreboard and rudder at their roots and round both tips.
  float cut=clamp((-y-.078)*3.52,0.,1.);
  float finX=q.x+.067-.082*cut;
  float width=.145-.061*cut+.071*(1.-smoothstep(.08,.39,cut));
  float fin=min(width-abs(finX),y+.332-.028*pow(min(1.,abs(finX)/.083),2.));
  float tail=min(.032-.014*cut-abs(q.x-.641-.054*cut),y+.185-.192*pow(abs(q.x-.641-.054*cut),.61));
  if(launch){
    // Rudder aft, centreboard amidships. Neither is a separate craft.
    float stern=q.x+.864+.026*cut;
    tail=min(.041-.009*cut-abs(stern),y+.216-.167*pow(abs(stern),.61));
    finX=q.x+.084+.063*cut;
    fin=min(width-abs(finX),y+.332-.026*pow(min(1.,abs(finX)/.096),2.));
  }
  float keel=smoothstep(-.007,.003,max(fin,tail))*(1.-smoothstep(-.09,-.031,y));
  float silhouette=max(body,keel);
  float round=clamp(1.+y/max(.046,base),.0,1.);
  float caustic=evNoise2(q.xy*vec2(5.11,24.)+vec2(.662*time,rough*1.26));
  float seam=bell((y+base*.787+.004)*164.);
  vec3 wood=mix(vec3(.009,.024,.041),vec3(.093,.107,.167),round);
  wood+=vec3(.15,.253,.299)*pow(caustic,3.)*(.47+.753*round);
  wood+=vec3(.176,.305,.386)*(.417*bell((base+y)*87.)+.19*seam);
  wood+=vec3(.34,.156,.048)*bell((y+.047)*61.)*bell((u-.671)*6.);
  float swell=evNoise2(q.xy*vec2(8.21,17.16)+.538*caustic-vec2(.762,.417)*time);
  float pool=bell((swell-.533)*12.)*(.216+.784*caustic);
  float bottom=bell((y+base-.007)*174.);
  wood+=vec3(.137,.487,.551)*pool*(.27+.63*round);
  wood+=vec3(.289,.481,.438)*bottom*rough;
  float toe=smoothstep(-.349,-.059,y);
  vec3 iron=vec3(.016,.039,.062)+vec3(.071,.164,.196)*(.43*caustic+.68*bell(fin*167.));
  iron+=vec3(.034,.187,.219)*(.692*pool+.33*swell)*(1.-toe*.84);
  vec3 hull=mix(iron,wood,body);
  if(launch){
    // Dark paint thins at the chine. A pair of narrow seams and the
    // grazing light follow the same curved waterline as the timber.
    float plank=(y+base)/max(.008,top+base);
    float stripe=bell((plank-.758)*24.);
    float ridge=bell((plank-.268)*27.);
    hull*=1.-.387*body*(ridge+.437*stripe);
    hull+=body*vec3(.319,.194,.087)*stripe*(.53+.47*caustic);
    hull+=body*vec3(.054,.188,.189)*bell((plank-.126)*12.);
    // Project the two physical lamps into the moving underside of the
    // surface. Flicker breaks up each reflection, without a fixed HUD.
    float drift=(rough-.5)*.092+(swell-.5)*.051;
    float bow=q.x-(${(bowLight[0] / 2.73).toFixed(6)})+drift;
    float mast=q.x-(${(mastLight[0] / 2.73).toFixed(6)})+.84*drift;
    float height=max(.0,y-top);
    float flicker=.197+.599*pool+.226*swell;
    float bowGlow=bell(bow*24.)*bell(height*11.);
    float mastGlow=bell(mast*(17.-13.*height))*bell(height*6.1);
    light+=vec3(1.247,.691,.219)*extent*flicker*(bowGlow+.887*mastGlow)*smoothstep(-.037,.019,y);
    hull+=vec3(.381,.166,.066)*pool*body*(bell(bow*12.)+bell(mast*12.));
  }
  float suspended=1.-smoothstep(.428,1.93,-eye.y);
  hull=mix(hull,light,.19*(1.-suspended));
  light+=vec3(.29,.434,.478)*extent*bell((y-.044)*57.)*pool*beam;
  return mix(light,hull,silhouette*extent*.946);
}
float foamPearls(vec2 uv,float scale,float flown,float song){
  vec2 k=uv*scale;
  k.y-=time*song+flown*scale;
  k.x+=.241*sin(k.y*.794+1.94*time);
  vec2 cell=floor(k);
  float seed=evHash21(cell+21.517);
  if(seed<.471)return 0.;
  vec2 j=vec2(evHash21(cell+6.1),evHash21(cell-2.64));
  vec2 p=fract(k)-.5+.192*(j-.5);
  p.y*=1.11+.134*sin(time*2.37+seed*16.);
  float r=.018+.146*pow(j.x,3.);
  float d=length(p)/r;
  float line=bell((d-1.)*min(12.,4.+56.*r));
  float pearl=bell(length(p/r-vec2(-.48,.6))*5.45);
  float glint=bell(length(p/r-vec2(.571,-.531))*3.427);
  return smoothstep(.475,.933,seed)*(.54*line*(.24+.75*abs(p.y/r))+.92*pearl+.64*glint);
}
vec3 immersion(vec2 st,vec3 above,vec3 below,float descent,bool sink){
  if(descent<.326)return above;
  if(descent>.996)return below;
  vec4 edge=fieldInverse*vec4(st*2.-1.,.457,1.);
  vec3 ray=normalize(edge.xyz/edge.w-lakeOrigin);
  vec3 eye=lakeOrigin;eye.y-=waterLevel;
  // Cross at walking speed, bobbing lightly with the same wave as
  // the free surface. The camera accelerates only once below the keel.
  float drop=smoothstep(.426,.778,descent);
  float level=.168-.344*drop;
  float ebb=waveHeight(eye.xz+vec2(.0,-.285),time);
  eye.y=mix(eye.y,level+.36*ebb,smoothstep(.369,.51,descent))-2.062*smoothstep(.69,.968,descent);
  float swell=sin(time*1.15+descent*2.25);
  vec3 probe=eye+ray*.288;
  float wave=waveHeight(probe.xz,time);
  float gap=(probe.y-wave)/.285;
  vec2 metre=(st-.5)*vec2(aspect,1.);
  float fleck=evNoise2(probe.xz*vec2(54.3,39.7)+vec2(time*.61,time*1.047));
  float crest=bell(gap*25.);
  float sheet=bell(gap*9.);
  float side=waveHeight(probe.xz+vec2(.023,.0),time)-wave;
  vec2 wetRay=vec2(.39*side,.017+.016*fleck)*sheet;
  float wet=1.-smoothstep(-.003,.004,gap);

  // Light at a grazing angle goes back into the water. Near the
  // surface the mast lamp survives as a broken, amber reflection.
  float phase=sin(3.141593*smoothstep(.444,.98,descent));
  vec2 salt=evFbm2(probe.xz*14.93+time*.213)*vec2(1.,.54);
  vec2 ripple=vec2(.023*(salt.x-.48)+side*.612,.016*(fleck-.53))*phase;
  vec3 sky=throughAir(st+wetRay+ripple*sheet,sink);
  vec3 sea=throughWater(st-wetRay*.411+ripple,sink);
  float almost=1.-smoothstep(.004,.144,gap);
  // Displace one sample across the meniscus. Mixing a bent copy with
  // its unbent original would briefly double a cabin or its lights.
  above=sky;
  float glass=smoothstep(.334,.595,descent)*almost;
  above=mix(above,sea,glass*(.071+.238*fleck));

  float envelope=smoothstep(.393,.561,descent)*(1.-smoothstep(.828,.993,descent));
  float surface=smoothstep(-.041,.283,ray.y+.176*(salt.x-.5));
  vec2 lens=vec2(.5+.85*(st.x-.5),.507+.38*surface)+ripple*vec2(2.51,4.07);
  lens.x+=.044*(salt.x-.5);
  vec3 through=throughAir(lens,sink);
  vec3 dusk=vec3(.021,.261,.294)+vec3(.181,.316,.271)*salt.x;
  float spec=pow(clamp(.488+.382*fleck+.34*salt.x,0.,1.),12.);
  float lace=evNoise2(vec2(19.*ray.x+3.4*salt.x,74.*ray.y+2.9*fleck+time*.47));
  vec3 window=mix(dusk,through,(.26+.378*spec)*(.43+.57*lace))+vec3(.139,.267,.37)*spec;
  float trail=bell((ray.x+side*4.8+.026*(fleck-.5))*18.);
  vec3 transmitted=mix(sea*vec3(.698,.966,.994),window,.767*surface);
  transmitted+=vec3(.519,.669,.563)*trail*(.046+.69*spec)*(.26+.74*surface);
  // See the underside of the same moving water above the hull. Rays
  // below the critical angle catch long reflections. The view overhead
  // breaks into shorter, brilliant ripples beside the mooring.
  float lift=max(.0,-eye.y);
  vec2 path=eye.xz+ray.xz*(lift+.061)/max(.073,ray.y+.008);
  float roof=evFbm2(path*vec2(1.361,3.297)+vec2(.117*time,-.319*time));
  float ribs=evNoise2(path*vec2(3.12,8.68)+2.8*roof+time*.38);
  float silver=bell((roof-.47+.116*ribs)*14.)+bell((ribs-.46)*32.)*.607;
  float grazing=smoothstep(-.009,.134,ray.y)*(1.-smoothstep(.612,.952,descent));
  float warm=bell((ray.x+.051*ribs-.023)*6.38);
  vec3 skyFilm=mix(vec3(.141,.474,.59),vec3(.923,.929,.714),warm);
  vec3 ceiling=mix(vec3(.024,.079,.152),skyFilm,.143+.69*roof*roof+.492*silver*ribs);
  ceiling+=spec*vec3(.369,.537,.662)*silver*.753;
  transmitted=mix(transmitted,ceiling,grazing*.81);
  float dist=length(path-moored.xy+vec2(salt.x-.51,.31*ribs-.16)*.29);
  float shimmer=bell((dist-1.154)*2.836)*(.061+.262*silver);
  transmitted+=vec3(.449,.761,.941)*grazing*shimmer;
  float mast=bell((ray.x+.022*(ribs-.46))*9.4);
  transmitted+=vec3(.511,.462,.269)*mast*(.061+.394*silver)*grazing*skyFilm;
  vec3 submerged=mix(sea,transmitted,envelope);

  // The keel rises out of sight overhead as the eye continues down.
  vec3 refracted=normalize(ray+vec3(side*.274,.016*(fleck-.47),0.));
  submerged=belowHull(submerged,eye,refracted,envelope,fleck);
  float belly=bell((gap+.013)*46.);
  submerged+=vec3(.153,.388,.519)*(belly*.61+.15*sheet)*(.197+fleck);
  vec3 color=mix(above,submerged,wet);
  float edgeLine=bell((gap-.003)*247.);
  color+=vec3(.752,.874,1.)*(edgeLine*.671+crest*.16)*(.28+.73*spec)*phase;
  color+=vec3(.3,.43,.56)*bell((gap+.046)*136.)*spec*phase;
  // Air escaping around the lens rises faster than a travelling camera.
  float rush=smoothstep(.541,.926,descent);
  vec2 column=metre+vec2(.017*swell,.0);
  float air=foamPearls(column,8.97,1.47*rush,2.45)+.703*foamPearls(column,19.17,1.88*rush,4.91);
  float arcs=.261+.811*smoothstep(.027,.35,abs(metre.x+.09*sin(9.*metre.y+2.*swell)));
  color+=vec3(.612,.854,.986)*air*wet*arcs*(1.-smoothstep(.752,.993,descent))*smoothstep(.513,.671,descent);
  return mix(color,below,smoothstep(.924,.996,descent));
}`;
