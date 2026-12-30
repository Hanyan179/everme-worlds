// SPDX-License-Identifier: AGPL-3.0-only
import { landingGlow } from './landingGlow';
import { approachLights } from './approachLights';
import { opticalPaths as path } from './crossings';

// Both buffers are live camera views. Direction only reverses time and the
// two inputs; the path of an individual ray is the same on the way back.
export const followLight = `
  uniform float journey;
  uniform vec4 eventHorizon;
  ${landingGlow}
  float gauze(vec2 p,float clock){
    vec2 v=p*vec2(3.18,4.11)+vec2(clock*.074,-.13*clock);
    float broad=evFbm2(v);
    float detail=evFbm2(2.53*v+1.84*broad);
    float tufts=evNoise2(v*18.+detail*4.);
    return .56*broad+.34*detail+.10*tufts;
  }
  ${approachLights}
  vec3 voyage(vec2 st,vec3 first,vec3 last,float t,float key,vec2 start,vec2 end){
    vec2 ratio=vec2(aspect,1.);
    float u=smoothstep(.0,1.,t);
    float life=sin(u*3.14159265);
    vec2 p=(st-.5)*ratio;
    if(key==${path.window}.){
      return landing(st,start,end,first,last,clamp(t/.433,0.,1.));
    }
    if(key==${path.orbit}. && hasRing) {
      // A glowing wake sweeps the incoming plane before it settles into
      // thousands of separate suns. Its radial width follows perspective.
      vec3 local=rim*vec3(st,1.);
      vec2 q=local.xy/max(.03,abs(local.z));
      float r=length(q);
      float angle=atan(q.y,q.x);
      float phase=mod(angle-2.607+6.2831853,6.2831853);
      float arc=flightPoint.z-2.607;
      float wake=arc-phase;
      float grain=evNoise2(178.*st*ratio+vec2(-time*.157,0.));
      float width=min(.071,max(.0027,fwidth(r)));
      float warp=.021*cos(3.*angle-.42)+.014*sin(5.*angle+.82);
      float dust=evFbm2(q*5.+vec2(.011*time,.42));
      float lane=smoothstep(.02,.6,wake+.061+.21*dust);
      float bow=smoothstep(.12,.28,t)*(1.-smoothstep(.805,.972,t));
      float distance=r-1.-warp*min(1.,max(0.,wake));
      float cloud=bell(distance*3.38);
      float ink=smoothstep(.157,.696,t+.128*(dust-.5)-.187*cloud);
      float draw=max(ink,cloud*lane*smoothstep(.08,.47,t));
      float ripple=sin(angle*19.+6.*dust)*.0039;
      float fade=smoothstep(-.36,.08,wake)*(1.-smoothstep(.25,2.76,wake));
      float hair=bell((distance+ripple)/(width+.006+.011*max(0.,wake)));
      float flank=bell((distance-ripple+max(0.,wake)*.061)/(width+.009));
      float streak=hair*.66+flank*.23+bell(distance*17.)*(.316+.26*grain);
      vec3 silver=mix(vec3(.37,.76,1.23),vec3(1.,.778,.484),smoothstep(.04,2.94,wake));
      vec3 color=mix(first,last,max(draw,smoothstep(.623,.949,t)));
      color+=silver*streak*fade*bow*(.44+.68*grain);
      color+=vec3(.26,.294,.57)*cloud*lane*pow(grain,3.)*bow*.53;
      vec2 tip=(st-flightPoint.xy)*ratio;
      color+=gleam(tip,vec3(.574,.867,1.),.74)*smoothstep(.127,.41,t)*(1.-smoothstep(.677,.95,t));
      return color;
    }
    if(key==${path.starlight}.){
      // Look past the same comet into the orbital view. Both night skies
      // darken from above, leaving the bright horizon until the eye is high.
      float cirrus=gauze(vec2(p.x*.67,p.y*.57)+.12*t,time*.114);
      float seam=t+.203*(st.y-.42)+.119*(cirrus-.48);
      float night=smoothstep(.091,.881,seam);
      vec3 sky=mix(first,last,night);
      float haze=bell((st.y-.269+.176*p.x-.084*cirrus)*6.47);
      return sky+vec3(.089,.104,.141)*haze*life*cirrus;
    }
    if(key==${path.orbit}.){
      vec2 light=vec2(.548,.538);
      vec2 q=(st-light)*ratio;
      float r=length(q);
      float a=atan(q.y,q.x);
      float dust=gauze(p+st*.37,time*.21);
      float space=r*.94+.13*sin(2.*a+5.4*r);
      float field=space+.29*(dust-.5);
      float open=1.-smoothstep(-.241,.291,field-(mix(-.37,1.79,u)));
      float limit=smoothstep(.033,.421,t);
      open=mix(min(limit,open),1.,smoothstep(.626,.964,t));
      vec3 sky=mix(first,last,open);
      float arc=q.y-.34*q.x+.069*sin(7.*q.x+u*3.);
      float lane=bell(arc*6.);
      float lights=evNoise2(vec2(a*77.,q.y*6.31+time*.081));
      float stream=pow(lights,10.)*.086*bell(r*2.2);
      vec3 ray=vec3(.351,.688,1.);
      sky+=life*(ray*lane*pow(dust,3.)*.47+ray*stream);
      sky+=gleam(q,vec3(1.,.643,.394),.85+.47*life)*life*.92;
      return sky;
    }
    if(key==${path.clock}.){
      // The selected instant is extinguished first. The cold inner
      // edge grows from that star while the outer dust is still turning.
      vec2 centre=mix(start,eventHorizon.xy,smoothstep(.114,.542,t));
      vec2 q=(st-centre)*ratio;
      float radius=length(q);
      float occlusion=smoothstep(.108,.48,t);
      float shadow=eventHorizon.z*occlusion;
      float rim=radius-shadow;
      float core=1.-smoothstep(-.014,.018,rim);
      float tilt=mix(.313,.167,u);
      q=mat2(cos(tilt),-sin(tilt),sin(tilt),cos(tilt))*q;
      q.y/=.831-.583*smoothstep(.024,.66,t);
      float a=atan(q.y,q.x+.000001);
      float r=length(q);
      float loop=a+4.75*u-.43*time;
      vec2 arc=vec2(cos(loop),sin(loop));
      float trace=evNoise2(arc*4.16+24.1*r);
      float stream=evNoise2(arc*2.31+vec2(r*173.2+trace*4.73,7.4*r-time*.593));
      float orbit=bell((r-(.612-.364*occlusion))*(8.72-3.58*life));
      float edge=bell(rim*157.)+.541*bell(rim*48.);
      float exchange=smoothstep(.258,.694,t+.097*(.42-r)+.047*trace);
      exchange=max(exchange,smoothstep(.574,.744,t));
      vec3 turning=first*(1.-core*smoothstep(.131,.247,t));
      vec3 light=mix(turning,last,exchange);
      vec3 copper=mix(vec3(.938,.614,.34),vec3(.378,.658,.991),occlusion);
      float tip=smoothstep(.0,.096,t)*(1.-smoothstep(.149,.418,t))*eventHorizon.w;
      light+=gleam((st-centre)*ratio,copper,.242+.179*tip)*tip;
      light+=copper*life*(.083+.664*stream*stream*trace)*orbit*(1.-core);
      light+=copper*edge*(.24+.36*trace)*life*occlusion*(1.-exchange);
      return light;
    }
    if(key==${path.needle}.){
      // Light from the stylus moves over the brass groove.
      vec2 q=p;
      q.y*=1.08+.331*(1.-u);
      float r=length(q);
      float wave=.75*u-.014;
      float pass=smoothstep(.228,.914,t+.127-.343*r);
      float rip=bell((wave-r)*11.53);
      float glint=.5+.5*sin(236.*(r-wave)+evFbm2(p*11.)*1.373);
      vec3 gold=vec3(1.,.513,.152);
      vec3 c=mix(first,last,max(pass,smoothstep(.739,1.,t)));
      return c+gold*rip*(.091+.184*glint)*life;
    }
    if(key==${path.grove}.){
      // The distant lake comes into view between real trunks. Trees,
      // stones and leaves cover it until the camera walks past them.
      float leave=1.-t;
      float depth=texture2D(ground,st).x;
      vec4 scan=fieldInverse*vec4(st*2.-1.,depth*2.-1.,1.);
      vec3 delta=scan.xyz/max(.00001,scan.w)-lakeOrigin;
      float d=depth>.99999?127.:length(delta);
      float fog=evNoise2(p*9.73+vec2(.06*time,0.));
      float reach=exp(mix(4.63,.209,smoothstep(.024,.937,leave)));
      float thicket=.47*pow(abs(p.x),1.241)+.19*max(.0,-p.y);
      float beyond=d*(1.-min(.64,thicket));
      float lake=smoothstep(reach*.79,reach*1.49,beyond*(.872+.202*fog));
      float arc=smoothstep(.043,.389,leave)*smoothstep(.02,.376,leave+.131*p.y-.13*abs(p.x));
      float crossing=mix(lake*arc,1.,smoothstep(.836,.969,leave));
      vec3 rgb=mix(last,first,crossing);
      float rays=evNoise2(vec2(34.74*p.x-28.84*p.y+time*.14,time*.111));
      float edge=bell((beyond-reach)/max(.47,reach*.431));
      rgb+=vec3(.147,.173,.081)*edge*life*(.481+.519*rays);
      return rgb;
    }
    if(key==${path.shelf}.){
      // Enter through the leaf embossed on the atlas.
      float phase=smoothstep(.16,.946,t);
      vec2 q=p-vec2(.02,-.02)*(1.-phase);
      float d=length(q*vec2(1.35,.84));
      float border=evFbm2(q*8.7+.043*time);
      float turn=-.36*d;
      float edge=phase+turn+.26*(border-.5);
      float open=max(smoothstep(.813,1.,t),smoothstep(.391,.723,edge)*smoothstep(.236,.531,t));
      vec3 c=mix(first,last,open);
      vec3 day=vec3(.672,.593,.249);
      c+=day*life*bell((edge-.516)*8.71)*(.073+.39*border);
      return c;
    }
    if(key==${path.stargaze}.||key==${path.cluster}.){
      float veil=evFbm2(4.72*p+vec2(.327,.518*u));
      // Keep the last treetops against the night until a band of light
      // has crossed overhead. Leave the coast last, in both directions.
      float climb=key==${path.stargaze}.?(.518*p.y+.056*p.x):(.172*p.y-.126*p.x);
      float arc=t+.172*(veil-.5)+climb;
      float gate=smoothstep(.177,.783,arc)*smoothstep(.014,.227,t);
      gate=mix(gate,1.,smoothstep(.76,.981,t));
      vec3 space=mix(first,last,gate);
      float band=bell((p.y-.347*p.x-.32+.531*u)*5.13);
      return space+vec3(.063,.083,.157)*band*life*(.136+.637*veil);
    }
    if(key==${path.jetty}.){
      // The hull and its oars stay crisp. Sea mist moves through
      // the distant gap, revealing the new shoreline before the pier.
      float z=texture2D(ground,st).r;
      float metres=.04/max(.00009,1.-z*(1.-.04/440.));
      float farBank=smoothstep(3.2,9.1,metres);
      float noise=evFbm2(p*vec2(4.5,7.8)+vec2(time*.09,-time*.027));
      float cloud=clamp(.72+noise*.63,0.,1.);
      float air=bell((st.y-.741-.038*noise)*3.9);
      // See the arch first across the open water. The tide reaches the
      // hull later, after the skyline is established beyond the stays.
      float shore=smoothstep(.327,.564,t);
      float veil=.041*p.x+.07*(noise-.51);
      float coast=smoothstep(.179,.679,t+veil+.063*smoothstep(.451,.81,st.y));
      float shoal=smoothstep(.334,.744,t+.087*st.y-.041*noise);
      float distant=mix(shoal,coast,smoothstep(.274,.746,st.y));
      float afternoon=smoothstep(.19,.411,t)*(1.-smoothstep(.433,.804,t));
      vec3 haze=mix(vec3(.924,.672,.497),vec3(.693,.874,.886),smoothstep(.33,.72,t));
      vec3 color=mix(first,last,mix(shore,distant,farBank));
      color=mix(color,haze,farBank*cloud*air*afternoon*.336);
      color+=vec3(.088,.042,.021)*afternoon*bell(1.76*(p.x+.243))*air;
      // Resolve wind ripples in the plane of the water, excluding the
      // gunwale, oars, rocks and landing by their actual depth.
      vec4 projected=fieldInverse*vec4(st*2.-1.,z*2.-1.,1.);
      vec3 at=projected.xyz/max(.00001,projected.w);
      float wet=1.-smoothstep(.009,.069,abs(at.y));
      float crossing=smoothstep(.218,.361,t)*(1.-smoothstep(.729,.897,t));
      vec2 v=at.xz-lakeOrigin.xz;
      vec2 run=vec2(dot(v,vec2(.24,.971)),dot(v,vec2(.971,-.24)));
      float visible=smoothstep(1.,1.61,run.y)*(1.-smoothstep(11.,34.,run.y));
      float fine=1.-smoothstep(.014,.196,fwidth(run.y));
      if(wet*crossing*visible>.0001){
        vec2 rip=at.zx*vec2(1.97,7.96)+vec2(.178,-.71)*time;
        float shape=evNoise2(rip);
        float silk=evNoise2(rip*2.762+2.19*shape+.947*time);
        float grain=evNoise2(rip*5.79-silk*.77-time*.36);
        float shimmer=(shape-.44)*(.64+(silk-.49)*1.72)+(grain-.5)*.141;
        float glitter=pow(clamp(silk*.709+grain*.391+.06,0.,1.),16.);
        float gap=abs(run.x)-.214*max(0.,3.514-run.y)-.213;
        float foam=bell((gap+.108*shape-.026)*28.)*(1.-smoothstep(2.36,3.07,run.y));
        vec3 crest=mix(vec3(.476,.943,1.),vec3(1.,.791,.551),shore);
        color+=crossing*wet*visible*(.36+.64*fine)*(
          color*shimmer*.54+crest*(glitter*.43+foam*silk*.218)+vec3(.051,.132,.159)*(silk-.64)
        );
      }
      return color;
    }
    if(key==${path.meadow}.){
      // The viewer turns towards an adjacent hill. The bank and
      // individual grass blades stay in front until physically passed.
      float z=texture2D(ground,st).x;
      vec4 at=fieldInverse*vec4(st*2.-1.,z*2.-1.,1.);
      vec3 world=at.xyz/max(.00001,at.w);
      vec3 dir=normalize(world-lakeOrigin);
      float sight=length(world-lakeOrigin);
      float edge=world.x-6.411+.094*world.z;
      float beyond=smoothstep(.217,.477,dir.x+.185*dir.z+.017*dir.y);
      float farBank=mix(smoothstep(-.183,.276,edge),beyond,smoothstep(12.,32.,sight));
      // The hill is visible across the water before the nearby tree
      // has cleared the lens. Reveal only the world beyond its branches.
      float distant=farBank*smoothstep(.13,.381,t)*smoothstep(4.516,7.941,sight);
      float field=1.-smoothstep(.472,.729,t);
      float woods=1.-smoothstep(.784*field+.099,1.117*field+.191,sight);
      float soil=smoothstep(.423,.789,t-.087*(.5-st.y)+.048*(st.x-.5));
      float finalStep=smoothstep(.682,.951,t+.034*(st.y-.46)+.025*(st.x-.5));
      float next=max(finalStep,max(distant,soil*(1.-woods)));
      // Keep the trunk opaque while the field appears behind it. The
      // silhouette leaves the left edge before the last blades are passed.
      float grove=smoothstep(1.32,1.76,world.y)*(1.-smoothstep(9.3,17.,sight));
      next=mix(next,finalStep,grove);
      vec3 meadow=mix(first,last,next);
      // A short focus pull onto the real butterfly (drawn in the next
      // pass). Soften the passing stems, never the flight or the text.
      float close=smoothstep(.189,.418,t)*(1.-smoothstep(.492,.718,t))*(1.-.46*grove);
      if(close>.0){
        vec2 spread=vec2(1./aspect,1.)*close*.00273;
        vec3 fringe=vec3(.0);
        for(int i=0;i<4;i++){
          float a=.398+1.5708*float(i);
          vec2 tap=st+spread*vec2(cos(a),sin(a));
          vec3 A=texture2D(from,tap).rgb;
          vec3 B=texture2D(to,tap).rgb;
          fringe+=mix(A,B,journey>.0?next:1.-next);
        }
        meadow=mix(meadow,fringe*.25,close*.68);
      }
      return meadow;
    }
    if(key==${path.descent}.){
      // The cape is already visible under the wings. Both cameras
      // agree about its horizon and the departing bird at this point.
      return mix(first,last,smoothstep(.915,.996,t));
    }
    if(key==${path.dawn}.){
      vec2 v=p+vec2(-.25*u,-.19*u);
      float mist=gauze(v*1.87,time*.39);
      float detail=evFbm2(v*vec2(8.,17.)+1.86*mist);
      float breeze=.42*(mist-.53)+.126*(detail-.51)+.091*sin(5.*v.x);
      float e=mix(-.893,1.578,u)-(1.-st.y-breeze);
      float upper=smoothstep(-.51,-.073,e);
      float beach=smoothstep(.081,.419,e);
      vec3 cloud=mix(vec3(.486,.522,.741),vec3(1.,.884,.787),mist+.287*detail);
      cloud+=vec3(1.,.632,.284)*bell((p.x+.287)*3.42)*life*.314;
      vec3 edge=mix(mix(first,cloud,upper),last,beach);
      return mix(mix(edge,first,1.-smoothstep(.0,.274,t)),last,smoothstep(.779,1.,t));
    }
    if(key==${path.boarding}.){
      // The actual window stays registered. Let the sky and track beyond
      // the windows change first, then the warm reflection in the glass.
      float side=clamp(p.x,-1.1,1.1);
      float band=(t-.528)*11.32+.635*side-.079*p.y;
      float sweep=t+.046*side+.037*smoothstep(.12,.31,abs(p.y));
      float sun=smoothstep(.422,.494,t)*(1.-smoothstep(.548,.62,t));
      float pane=1.-smoothstep(.081,.219,abs(p.y));
      vec3 reflected=vec3(.446,.346,.226)*bell(band*3.73);
      reflected+=vec3(.292,.337,.358)*bell((band+.118)*26.);
      vec3 light=mix(first,last,smoothstep(.45,.598,sweep));
      return light+reflected*sun*(.164+.231*pane);
    }
    if(key==${path.page}.){
      // The inner leaves show the live composition. Only remove
      // the window light and paper grain when the lens fills the frame.
      return mix(first,last,smoothstep(.842,.979,t));
    }
    if(key==${path.rail}.){
      // The landscape is already playing inside the train material.
      // Switch renders only once no part of the frame can still be seen.
      return mix(first,last,smoothstep(.899,.989,t));
    }
    if(key!=${path.return}.)return mix(first,last,u);
    // Resolve the station lantern and the house pendant at the end of the tunnel.
    // Their projected positions, not the viewport, lead the eye home.
    vec2 middle=(landingLights.xy+landingLights.zw)*.5;
    float opening=smoothstep(handover,.503,t);
    vec2 aim=mix(vec2(.5),middle,opening*.34);
    vec2 offset=lampOffset(aspect);
    vec2 firstLamp=mix(vec2(.5)-offset,landingLights.xy,opening);
    vec2 lastLamp=mix(vec2(.5)+offset,landingLights.zw,opening);
    float r=length((st-aim)*ratio);
    float mist=evFbm2((st-aim)*4.89+.071*time);
    // Open the far end of the tunnel around the lights first. The
    // outer bank passes the lens before daylight reaches the trees.
    float iris=smoothstep(.098,.781,t);
    float radius=.027+1.724*iris*iris;
    float gate=smoothstep(-.121,.142,radius-r+.079*(mist-.48));
    float clear=max(gate*smoothstep(.121,.37,t),smoothstep(.579,.784,t));
    vec3 c=mix(first,last,clear);
    float halo=sin(3.14159*smoothstep(.0,.811,t));
    vec3 gold=vec3(1.,.632,.278);
    float catchLight=smoothstep(.0,handover,t);
    float lampPower=mix(firstLight,halo,smoothstep(handover,.337,t));
    c+=catchLight*homeLights(st,ratio,firstLamp,lastLamp,lampPower);
    c+=gold*halo*.148*mist*bell((r-radius)*16.);
    return c;
  }
`;
