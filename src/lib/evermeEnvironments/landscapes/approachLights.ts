// SPDX-License-Identifier: AGPL-3.0-only
// A fictional city seen from night altitude. The projection expands around
// the home light on the globe and meets the actual lamp on the harbor set.
// The broken coast, road grid and both layers of cloud move at different rates.
export const approachLights = `
  float highway(float width,float d,float px) {
    float edge=max(width,px);
    return exp(-abs(d)/edge)*width/edge;
  }
  vec3 shoreAtNight(vec2 p,float turn,float seconds) {
    float px=max(.0004,length(fwidth(p)));
    vec2 q=p;
    q.y+=.092*q.x;
    float coast=.39*evFbm2(q*1.45+4.16)+.071*evFbm2(q*6.12+.71)-.265;
    float inlet=q.x+.153*sin(2.4*q.y+.352)+coast;
    float channel=.121+.082*sin(q.y*4.17-.72)+.243*smoothstep(.28,.831,q.y);
    float west=-channel-inlet;
    float jetty=.131*sin(4.67*q.x+.31)+.039*sin(17.47*q.x+.75);
    float east=min(inlet-channel*.862,-q.y-.263+.182*q.x-coast*.96+jetty);
    float harbour=max(west,east);
    harbour=mix(harbour,max(-.136-q.x,min(q.x-.136,-q.y-.118)),turn*.461*bell(length(q)*1.84));
    float land=smoothstep(-px,px,harbour);
    float swell=evNoise2(q*vec2(28.,110.)+.164*seconds);
    float sparkle=evNoise2(q*vec2(244.,547.)+seconds*.24);
    vec3 deep=vec3(.015,.034,.078)+vec3(.027,.065,.144)*(.317+.39*swell);
    deep+=vec3(.097,.139,.191)*highway(.26,harbour,px)*swell*sparkle;
    float ridges=evFbm2(q*4.+17.13);
    float lit=1.-smoothstep(.153,1.833,harbour+1.707*(ridges-.366));
    vec3 rock=vec3(.032,.053,.094)+vec3(.032,.053,.117)*ridges;
    vec2 v=q*mat2(.988,.154,-.154,.988);
    v+=.047*vec2(ridges-.5,coast);
    float crossroad=evNoise2(q*3.13);
    v+=.16*vec2(crossroad-.49,-.48*crossroad);
    float district=evNoise2(floor(v*2.11)+71.);
    v+=.042*vec2(sin(5.3*v.y),sin(3.46*v.x));
    vec2 cell=v*vec2(24.,17.);
    vec2 ij=floor(cell);
    vec2 lane=abs(fract(cell)-.5);
    vec2 fine=abs(fract(cell*vec2(4.,3.))-.5);
    float glow=evHash21(31.378+ij);
    float salt=evHash21(floor(cell*vec2(4.,3.)));
    float road=max(highway(.00089,(.5-lane.x)/17.,px),highway(.0011,(.5-lane.y)/13.,px));
    float quarter=evNoise2(v*8.+13.);
    float lum=.041+.926*smoothstep(.034,.719,salt*.77+quarter*.373-.198);
    float lights=highway(.0036,length(fine)*.023,px)*lum;
    float ribbon=highway(.0032,harbour-.022,px)+.183*highway(.031,harbour-.019,px);
    float band=q.y-.37*q.x+.22+.12*sin(3.21*q.x)+.04*sin(8.3*q.x);
    float highwayLine=highway(.0034,band,px)+.19*highway(.018,band,px);
    float avenue=q.x+.224+sin(2.98*q.y)*.123+coast*.34;
    highwayLine+=highway(.0032,avenue,px)+.21*highway(.014,avenue,px);
    vec3 flame=vec3(1.,.572,.245);
    vec3 lightsAtNight=mix(flame,vec3(.513,.777,1.17),smoothstep(.2,.848,district)*salt);
    float city=lit*(.246+.77*glow)*(.37+.91*smoothstep(.24,.62,quarter));
    float artery=highway(.0056,min(.5-lane.y,.5-lane.x)*.137,px);
    float pinlights=smoothstep(.58,.73,sparkle+(swell-.5)*.252)*lum;
    vec3 windows=lightsAtNight*(.841*road+2.036*lights+.082+.963*pinlights)*city;
    windows+=vec3(.927,.541,.221)*artery*.323*city*(.54+.69*sparkle);
    vec3 streets=flame*(.439*ribbon+.593*highwayLine)*(.36+.796*sparkle)*(.221+.67*quarter);
    float span=highway(.0023,q.y-.237+.11*q.x,px)*bell((q.x-.094)*1.68);
    return mix(deep+span*flame*.83,rock+windows+streets,land)+.075*flame*city*highway(.139,harbour,px);
  }
  vec3 landing(vec2 st,vec2 pair,vec2 home,vec3 globe,vec3 bay,float z) {
    vec2 ratio=vec2(aspect,1.);
    float near=smoothstep(.12,.874,z);
    vec2 pin=mix(pair,home,near);
    vec2 v=(st-pin)*ratio;
    float radius=length(v);
    float altitude=exp2(4.934-4.26*near);
    float pitch=.29*near;
    vec2 town=v*altitude/max(.61,1.-v.y*pitch);
    float bank=sin(.417*(1.-near));
    float level=cos(.417*(1.-near));
    town=mat2(level,bank,-bank,level)*town;
    vec3 lamps=shoreAtNight(town,near,time);
    float scale=1.+(1.-near)*3.21;
    vec2 swell=v*vec2(.89,1.21)*scale+.17*near;
    float low=evFbm2(2.41*swell+vec2(.018*time,1.648));
    float ragged=evFbm2(6.31*swell+vec2(5.1,.027*time)+low);
    float plume=smoothstep(.26,.736,low+.357*(ragged-.5));
    float approach=smoothstep(.156,.407,z-.231*radius+.141*(plume-.45));
    float clear=smoothstep(.623,.868,z-.069*radius+.133*(.53-plume)+.077*v.y);
    clear=max(clear,smoothstep(.894,.992,z));
    vec3 air=mix(mix(globe,lamps,approach),bay,clear);
    // Leave a window through the cloud bank, so the lens can hold the
    // same warm light while the distant city resolves into streets.
    vec2 swift=v*(1.21+7.13*(1.-near))+.19*near;
    float vapour=gauze(swift+vec2(1.21,.819),time*.41);
    float tuft=smoothstep(.382,.67,vapour+.074*(ragged-.48));
    float weight=.55*plume+.45*tuft;
    float envelope=.521*bell((z-.312)*6.3)+1.117*bell((z-.739)*7.42);
    float cloud=min(.977,weight*envelope)*smoothstep(.026,.381,radius+.127*tuft);
    vec3 dusk=mix(vec3(.064,.128,.243),vec3(.431,.476,.615),.44*tuft+.41*plume+.13*ragged);
    dusk+=vec3(.292,.137,.083)*(.31+plume*.68)*(.38+.52*low)*exp(-radius*1.19);
    air=mix(air,dusk,cloud*smoothstep(.05,.278,z)*(1.-smoothstep(.838,.998,z)));
    float sun=sin(3.14159265*z);
    air+=gleam(v,vec3(1.,.515,.208),.947+.171*plume)*sun*.93;
    return air;
  }
`;
