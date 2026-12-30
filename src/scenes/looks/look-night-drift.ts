// SPDX-License-Identifier: AGPL-3.0-only
import { palette } from '../ocean/echoColors';
import * as T from 'three';
import { lightCurrent, seaSnow } from '../ocean/phosphorescence';
import {
  channelWidth,
  eagleRay,
  guidingStroke,
  lightCourse,
  passBend,
  passHeight,
  rayCourse,
  swimRun,
  trailingStroke,
  type SurfaceLight,
} from '../ocean/eagleRay';
import { passSun, reefPass } from '../ocean/reefPass';
import { shoals } from '../ocean/shoals';
import { seaDepthAt } from '../gesture';
import { reef, shelfRun, gardenRun, type ReefTerrain } from '../ocean/reef';
import { bloom } from '../ocean/bloom';
import { dropoff } from '../ocean/dropoff';
import { blueWhale } from '../ocean/blueWhale';
import { distantLayer } from '../distance';
import { createEnsemble, disposeScene, stillLife, type SceneMarker, type SceneView } from '../scene';

const waterMath = `
uniform float time;
float sq(float a){return a*a;}
float bell(float a){return exp(-a*a);}
float hash(vec2 p){
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise2(vec2 p){
 vec2 cell=floor(p),q=fract(p);
 q=q*q*(3.-2.*q);
 return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),q.x),
            mix(hash(cell+vec2(0.,1.)),hash(cell+1.),q.x),q.y);
}
float fbm(vec2 p){
 float s=0.,w=.51;
 for(int i=0;i<4;i++){
   s+=w*noise2(p);
   p=mat2(1.72,-1.12,1.12,1.72)*p+5.7;
   w*=.494;
 }
 return s;
}`;

function ocean(
  scene: T.Scene,
  time: T.IUniform<number>,
  depth: T.IUniform<number>,
  entry: T.IUniform<number>,
  tap: T.IUniform<T.Vector3>,
  ascent: T.IUniform<number>,
  light: SurfaceLight,
) {
  const back = new T.Mesh(
    new T.SphereGeometry(159, 60, 36),
    new T.ShaderMaterial({
      uniforms: { time, depth, entry, tap, ascent, ...light },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 direction;varying vec4 clip;
      void main(){
        direction=position;
        clip=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
        gl_Position=clip;
      }`,
      fragmentShader:
        waterMath +
        passSun +
        `
      varying vec3 direction;varying vec4 clip;
      uniform float depth,entry,ascent,seek;uniform vec3 tap,sunPool;
      float glimmer(vec2 q){
        vec2 flow=vec2(time*.13,time*.34);
        float grain=noise2(q*4.8+flow*.66);
        float p=fbm(q+flow+.32*grain);
        float line=bell((p-.525)*23.);
        float doublet=bell((noise2(q*2.6-flow*.51+.47*p)-.58)*59.);
        return line*.7+doublet*.51;
      }
      void main(){
        vec3 ray=normalize(direction);
        vec2 uv=ray.xy/max(.27,-ray.z);
        float sky=smoothstep(-.51,.56,uv.y);
        vec3 water=mix(vec3(.007,.011,.064),vec3(.029,.266,.466),sky);
        vec2 sun=vec2(-.196,.52);
        float luminous=bell((uv.x-sun.x)*2.-.12)*bell((uv.y-.505)*2.04);
        float dive=smoothstep(.0,.436,depth);
        float surface=smoothstep(.037+dive*.37,.42+dive*.34,uv.y)*(1.-.96*dive);
        vec2 q=(uv-sun)*vec2(2.77,2.13);
        float fan=(uv.x+.213)/max(.125,.79-uv.y);
        float tide=time*.037;
        float plumes=fbm(vec2(fan*6.5,tide*2.3));
        float fine=noise2(vec2(fan*56.+plumes*2.4,tide*4.));
        float shafts=.075+.67*pow(plumes,3.)+.08*fine;
        float haze=fbm(uv*vec2(7.,3.)+time*.032+plumes*.1);
        water+=vec3(.0,.281,.359)*(haze-.26)*sky;
        water+=vec3(.006,.486,.581)*shafts*(.14+1.31*sky)*exp(-abs(fan)*.79);
        water+=vec3(.016,.373,.397)*luminous;
        water+=vec3(.194,.174,.483)*bell((uv.x-.57)*3.8)*bell(uv.y*1.86)*haze;
        if(surface>.005){
          vec2 sea=vec2(ray.x,-ray.z)*2.06/max(.075,ray.y);
          float height=fbm(sea*vec2(1.,2.4)+time*.143);
          float lace=glimmer(sea*vec2(1.61,2.41)+height*1.6);
          vec3 foam=vec3(.619,.955,1.)*(.15+.86*smoothstep(.31,.85,height)+.44*lace);
          water=mix(water,foam,surface*(.21+.61*luminous)*(.7+.28*height));
        }
        water+=vec3(.642,.898,1.)*.34*bell(length(q)*2.18);
        // Look out from the shadow of the arch into scattering daylight.
        // Lower rays meet a second ridge before the open blue water.
        float shelf=1.-smoothstep(.066,.329,depth);
        if(shelf>.001){
          vec2 angle=uv+vec2(.0015*cameraPosition.x,0.);
          float glade=bell((angle.x+.039)*2.09);
          float column=(angle.x+.221)/max(.261,.65-angle.y);
          float beams=fbm(vec2(column*23.4-tide*.512,tide+.062*column));
          float soft=fbm(vec2(column*8.38+.159*beams,tide*.617));
          // Distant spurs below the sand shelf stay in world coordinates.
          vec2 farPoint=cameraPosition.xy+uv*(cameraPosition.z+17.);
          vec2 nearPoint=cameraPosition.xy+uv*(cameraPosition.z+9.);
          float mark=fbm(vec2(farPoint.x*.224,3.743));
          float shelfLine=-19.449+4.73*mark+1.165*sin(farPoint.x*.784-.79)+noise2(farPoint)*.766;
          float sandLine=-15.2+3.763*fbm(vec2(nearPoint.x*.251,21.55))+.861*noise2(nearPoint)-.14*nearPoint.x;
          float farReef=1.-smoothstep(shelfLine-.201,shelfLine+.498,farPoint.y);
          float nearReef=1.-smoothstep(sandLine-.094,sandLine+.254,nearPoint.y);
          float reefFade=1.-smoothstep(.091,.27,depth);
          float turquoise=smoothstep(-.82,.081,angle.y);
          float daylight=glade*(.14+.56*soft+.36*beams);
          vec3 pool=mix(vec3(.004,.166,.218),vec3(.053,.671,.764),turquoise);
          pool*=.566+.896*daylight;
          pool=mix(pool,vec3(.011,.274,.352)+.108*pool,farReef*reefFade*.451);
          pool=mix(pool,vec3(.005,.095,.131)+.182*pool,nearReef*reefFade*.521);
          float lap=1.-smoothstep(.013,.39,angle.y);
          float flare=bell(length((angle+vec2(.074,.078))*vec2(3.2,3.9)));
          float shaft=pow(max(0.,1.23*beams),3.);
          pool+=vec3(.126,.571,.547)*shaft*glade*(.183+.36*turquoise);
          pool+=vec3(.328,.244,.172)*flare*(.52+beams)*daylight;
          water=mix(water,pool+water*.12,.791*shelf*lap);
          water+=vec3(.058,.082,.067)*glade*shelf*soft;
        }
        // The same jade light as the shallow bay above the meniscus.
        if(entry>.001){
          vec3 shore=water*vec3(.504,.746,.728)+vec3(.007,.041,.039);
          float wake=bell((uv.x+.046+.043*plumes-.026)*18.);
          shore+=vec3(.421,.689,.605)*wake*surface*(.18+1.651*haze);
          shore+=vec3(.164,.319,.322)*surface*pow(1.-haze,2.);
          water=mix(water,shore,entry);
        }
        // The last light is a sloping window in the surface, not a
        // second horizon. Its caustics wash over the whale's shoulder.
        float windowLight=smoothstep(.025,.293,depth)*(1.-smoothstep(.287,.489,depth));
        float plume=exp(-abs(fan)*1.27)*(.124+shafts*1.57);
        float upper=smoothstep(-.396,.596,uv.y);
        vec3 openWater=mix(vec3(.004,.028,.065),vec3(.007,.217,.358),upper);
        openWater+=vec3(.004,.431,.658)*pow(max(.0,sky),1.67)*(.167+plume);
        openWater+=vec3(.013,.349,.458)*luminous+vec3(.016,.079,.131)*haze;
        openWater+=windowLight*vec3(.849,.942,1.)*bell((uv.x+.152)*2.88)*bell((uv.y-.546)*3.51)*(.367+shafts*1.415);
        water=mix(water,openWater,smoothstep(.053,.367,depth));
        // Extinction is progressive and wavelength dependent. Leave a
        // little blue bounce in the twilight zone behind the first bells.
        float dusk=smoothstep(.237,.542,depth);
        float dark=smoothstep(.391,.609,depth);
        float trench=smoothstep(.967,1.276,depth);
        vec3 blue=mix(vec3(.002,.009,.033),vec3(.007,.072,.148),sky);
        blue+=vec3(.008,.133,.225)*plume*sky+vec3(.032,.031,.129)*haze;
        water=mix(water,blue,dusk);
        // The sloping shaft stays visible behind both backs. Keep a
        // seam of cold, open water between the receding island walls.
        float breakwater=smoothstep(.101,.297,depth)*(1.-smoothstep(.488,.793,depth));
        float rayBand=exp(-abs(fan-.311)*1.86);
        float rimLight=bell((uv.x+.094+.265*uv.y)*1.55)*smoothstep(-.592,.364,uv.y);
        water+=vec3(.024,.341,.363)*breakwater*rimLight*(.37+rayBand*.54+shafts*1.21);
        water*=1.-dark*.663;
        water*=vec3(1.)-vec3(.632,.261,.081)*smoothstep(.024,.523,depth);
        water+=vec3(.001,.003,.009)*dark;
        float band=fbm(uv*vec2(2.93,4.05)+vec2(.239,.016*time));
        float ribbon=uv.y-.17*uv.x+.23*(band-.5)+.171;
        vec3 dust=vec3(.046,.026,.131)*bell(ribbon*3.71)*(.142+.917*band);
        dust+=vec3(.009,.102,.163)*bell((ribbon+.088)*7.89)*haze*.727;
        water+=dust*smoothstep(.513,.861,depth);
        float blueVent=smoothstep(.45,.732,depth)*(1.-smoothstep(.063,.226,ascent));
        float creek=bell((uv.x+.095+.241*uv.y)*2.37);
        water+=vec3(.031,.152,.213)*creek*blueVent*(.661+shafts+band)*(.48+.66*sky);
        // On the return the opening is fixed on the surface. Its
        // bearing and apparent size change as the swimmer approaches.
        vec3 toLight=sunPool-cameraPosition;
        float rangeToLight=length(toLight);
        vec3 axis=toLight/max(.001,rangeToLight);
        // A gap in the reef lets in a fan of light. At the high end
        // of the look the underside of the swell breaks up the source.
        float window=smoothstep(.139,.327,depth)*(1.-smoothstep(.478,.72,depth));
        if(window>.001){
          vec2 lamp=mix(vec2(-.143+.012*sin(.138*time),.432),axis.xy/max(.27,-axis.z),seek);
          vec2 d=uv-lamp;
          float e=max(.045,-d.y);
          float shaftAngle=atan(d.x,e);
          float streaks=fbm(vec2(14.78*shaftAngle+time*.143,.152*time+.56*e));
          float thin=noise2(vec2(67.1*shaftAngle-time*.24,.287*time+.71*e));
          float beams=.236+.773*streaks*streaks+.166*thin*thin;
          float disc=bell(length(d*vec2(2.43,2.957)));
          float prism=bell(length(d*vec2(1.37,1.42)));
          float refraction=bell(d.x*3.72+.291*d.y);
          float shelf=smoothstep(-.607,.413,uv.y);
          vec3 wash=mix(vec3(.001,.022,.091),vec3(.013,.253,.479),shelf);
          wash+=vec3(.014,.324,.361)*prism*beams;
          wash+=vec3(.173,.484,.518)*disc*(.229+.668*beams);
          wash+=vec3(.082,.267,.334)*refraction*(.07+streaks)*shelf;
          wash+=vec3(.359,.336,.262)*disc*disc*beams;
          wash+=vec3(.062,.19,.309)*(.471*streaks+.164*thin+.216*haze)*shelf;
          float opening=smoothstep(.181,.401,uv.y+.061*(band-.43));
          if(opening>.0){
            vec2 q=vec2(ray.x, -ray.z)/max(.106,ray.y);
            q=q*2.961+cameraPosition.xz*.0471+vec2(time*.053,-time*.092);
            float wave=fbm(q*vec2(2.38,4.815)+.12*time);
            float crest=noise2(q*vec2(6.31,11.82)+wave*2.321-.131*time);
            float curl=noise2(q*vec2(12.,19.)+wave*1.24+.041*time);
            float bright=bell((wave-.572+.207*(crest-.51))*23.)*(.37+.53*crest);
            float foam=bell((crest-.52+.135*curl)*21.);
            vec3 sea=vec3(.008,.152,.296)+vec3(.109,.397,.516)*wave;
            sea+=vec3(.573,.762,.781)*(.749*bright+.11*foam+.117*curl);
            sea+=disc*vec3(.393,.732,.636)*(.119+.513*crest+.241*bright);
            wash=mix(wash,sea,opening*(.594+.246*disc));
            wash+=vec3(.27,.282,.208)*bell(length((d+vec2(.034,.012))*vec2(6.123,9.67)))*opening;
          }
          float gradient=bell(d.x+uv.y*.061);
          wash*=.516+.517*gradient*gradient;
          float penumbra=(.823+.25*haze+.116*band);
          wash=mix(wash,wash*vec3(.942,1.08,.972),shelf);
          wash+=disc*vec3(.193,.161,.087)*pow(max(0.,beams-.505),1.76);
          water=mix(water,wash*penumbra,.881*window);
        }
        // The camera passes through the same three layers of plankton
        // drawn below. Integrate the glow of distant, unresolved motes.
        float migrating=smoothstep(.219,.371,depth)*(1.-smoothstep(.774,.952,depth))*(1.-smoothstep(.0,.147,ascent));
        if(migrating>.0){
          vec2 q=cameraPosition.xy+uv*(8.727+cameraPosition.z);
          float backscatter=.0;
          float hazeField=.0;
          for(int lane=0;lane<3;lane++){
            float k=float(lane);
            float x=q.x-1.421*k*uv.x;
            float y=q.y-1.421*k*uv.y;
            float ripple=.658*sin(.443*x+.201*time+k*.754);
            float crest=y+13.11+3.042*k-.181*x-ripple;
            float swash=crest+.467*(haze-.513)+.186*(band-.41);
            float lit=.53+.47*sin(.76*x-.193*time+2.13*k);
            backscatter+=bell(swash*1.991)*(.31+.69*lit);
            hazeField+=bell(crest*.557)*(.27+.73*lit);
          }
          float blue=.37+.63*band;
          vec3 vapor=vec3(.004,.109,.158)*hazeField*blue;
          vapor+=vec3(.018,.119,.124)*backscatter*(.138+.862*haze);
          float cut=1.-smoothstep(.438,.613,depth);
          float twilight=bell((uv.x+.161+.372*uv.y)*1.97)*smoothstep(-.42,.526,uv.y);
          vapor+=vec3(.058,.213,.263)*twilight*cut*(plume+.146);
          water+=vapor*migrating*(.261+.473*cut+.266*smoothstep(.587,.719,depth));
        }
        // A feeble blue return from below arrives before the bell can be resolved.
        float breath=.64+.36*sin(time*1.74);
        vec2 glowAt=uv-vec2(.066,-.173+.211*smoothstep(.64,.91,depth));
        float scattered=bell(length(glowAt*vec2(3.9,2.81)));
        water+=vec3(.018,.101,.154)*scattered*(.35+.65*breath)*smoothstep(.617,.826,depth)*(1.-trench);
        water+=vec3(.037,.342,.543)*bell(length(glowAt)*17.)*smoothstep(.611,.677,depth)*(1.-smoothstep(.681,.771,depth))*breath*.387;
        water*=1.-.681*trench;
        float night=smoothstep(.988,1.196,depth);
        water+=vec3(.004,.009,.027)*night*(.627+.573*band);
        float channel=smoothstep(19.,29.,-cameraPosition.z)*(1.-smoothstep(.04,.213,ascent));
        if(channel>0.){
          float gap=bell((uv.x-.07)*1.76)*smoothstep(-.32,.85,ray.y);
          vec3 light=vec3(.048,.257,.318)*(.158+.73*gap)*(.61+.65*band);
          water+=channel*(passSun(ray,28.)+light*(1.-smoothstep(.21,.69,water.g)));
        }
        // On the way back the view follows a column of bubbles, through
        // a silver window above the animals and out to the waiting boat.
        if(ascent>.0){
          vec2 hit=ray.xz/max(.137,ray.y);
          vec2 surfacePoint=hit*max(.32,-cameraPosition.y)+cameraPosition.xz;
          float froth=fbm(surfacePoint*vec2(.412,.756)+vec2(-.183,.217)*time);
          float ripple=glimmer(surfacePoint*.423+.281*froth);
          float rim=smoothstep(.41,.943,ray.y+.138*(froth-.446));
          float sunAngle=length(ray-mix(normalize(vec3(.033,.919,-.394)),axis,seek));
          vec3 source=mix(normalize(vec3(.123,.919,-.394)),axis,seek);
          vec2 delta=vec2(ray.x-source.x,ray.z-source.z);
          float reach=length(delta);
          // A broad, broken patch of sun rather than a radial flight.
          vec2 stripe=(hit*vec2(5.37,2.326)+.6*delta)/(1.+length(hit)*.471);
          float shaft=fbm(stripe+time*.137+.86*froth);
          float filaments=fbm(stripe*5.417-.074*time+shaft);
          float rays=pow(clamp(.831*shaft+.47*filaments-.081,.0,1.),2.4);
          vec3 air=mix(vec3(.063,.393,.565),vec3(.436,.942,.956),clamp(froth+.49*ripple,.0,1.));
          float aura=bell(sunAngle*2.57)*(.327+.987*shaft+.241*rays);
          air+=vec3(.613,.831,.821)*aura;
          air+=vec3(1.,.973,.821)*exp(-length(delta+.092*(froth-.41))*8.382)*(.736+.514*ripple);
          air*=.76+.441*glimmer(surfacePoint*1.347+1.613*abs(delta));
          vec3 deep=mix(vec3(.009,.041,.183),vec3(.004,.344,.563),ray.y*.531+.231);
          deep+=vec3(.141,.967,1.)*rays*bell(sunAngle*1.762)*.657;
          float mood=smoothstep(.038,.422,ascent);
          vec3 ceiling=mix(deep,air,rim*.81+.111*smoothstep(.013,.417,ray.y));
          ceiling*=mix(.114+.918*mood,.66+.35*mood,seek);
          ceiling+=vec3(.267,.664,.772)*rays*pow(max(.0,ray.y),3.2)*.28*mood;
          ceiling*=vec3(.518,.87,1.)+vec3(.344,.13,.035)*mood;
          ceiling+=vec3(.093,.489,.645)*rays*bell((reach-.42)*2.614)*mood;
          float transition=smoothstep(.003,.237,ascent);
          water=mix(water,ceiling,transition);
        }
        float open=smoothstep(.07,.42,ray.y)*seek*(1.-smoothstep(.26,.413,ascent));
        if(open>0.){
          // The moving surface breaks up the rim of the same opening.
          // Keep a bright core over the guide until the keel takes over.
          vec2 atSurface=cameraPosition.xz-ray.xz*cameraPosition.y/max(.08,ray.y);
          vec2 offset=atSurface-sunPool.xz;
          float lace=fbm(atSurface*vec2(1.46,2.13)+time*vec2(.27,-.19));
          float pool=length(offset)+.59*(lace-.5);
          float shine=bell(pool*1.14)+.39*bell(pool*.387);
          float directed=bell(length(ray-axis)*3.97);
          float flicker=glimmer(atSurface*1.41+.46*lace);
          vec3 lit=water+vec3(.914,.839,.59)*shine*(.258+.576*lace+.416*flicker);
          lit+=vec3(.124,.246,.275)*directed*(.54+.49*lace);
          // Roll off the highlights before they erase the wavelets.
          vec3 excess=max(vec3(0.),lit-.665);
          vec3 rippled=min(lit,vec3(.665))+.335*(1.-exp(-2.985*excess));
          water=mix(water,rippled,open);
        }
        float d=length(clip.xy/clip.w-tap.xy);
        float age=time-tap.z;
        water+=vec3(.179,.886,.999)*.104*bell((d-age*.71)*13.)*max(0.,1.-age*.59);
        gl_FragColor=vec4(water+.016*(hash(gl_FragCoord.xy)-.5),1.);
      }`,
    }),
  );
  back.name = 'open-water';
  back.frustumCulled = false;
  back.renderOrder = -20;
  scene.add(back);
  let i = 2121;
  const random = () => {
    i = (Math.imul(i, 1664525) + 1013904223) >>> 0;
    return i / 4294967296;
  };
  const plankton = new T.BufferGeometry();
  plankton.setAttribute('position', new T.BufferAttribute(Float32Array.from({ length: 4980 * 3 }, random), 3));
  const flares = new T.Points(
    plankton,
    new T.ShaderMaterial({
      uniforms: { time, depth, tap, ascent },
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform float time,depth,ascent;uniform vec3 tap;varying float light,hue,flare;
      void main(){
        vec3 q=position;
        float seed=q.x*481.1;
        // Keep motes at a fixed depth in the water column. Wrap only
        // far beyond the frustum as the viewer descends or resurfaces.
        float altitude=fract(q.y+time*(.0018+.004*q.z)-cameraPosition.y/23.);
        float current=fract(q.z-cameraPosition.z/26.);
        vec3 p=vec3((q.x-.5)*28.,cameraPosition.y+(altitude-.5)*23.,cameraPosition.z+26.*current-23.);
        p.x+=.66*sin(.39*time+seed)+.28*p.y;
        p.z+=.22*cos(seed-time*.14);
        float twilight=smoothstep(.438,.562,depth)*(1.-smoothstep(.665,.913,depth));
        // Near particles lag the descending eye and rise past the lens.
        p.y+=(1.-abs(q.z-.57))*.78*sin(seed+time*.13);
        // Re-use the suspended silt for a slow eddy below the flukes.
        // Its upper edge catches cold light first. The swimmer passes
        // through the current on the way to the bells, in either direction.
        float stream=step(.654,q.z);
        float water=smoothstep(.216,.391,depth)*(1.-smoothstep(.824,.997,depth));
        float channel=smoothstep(18.,25.,-cameraPosition.z)*(1.-smoothstep(.059,.236,ascent));
        float wake=water*(1.-smoothstep(.0,.164,ascent))*stream*(1.-channel);
        float foam=0.;
        if(wake>.0){
          float lane=fract(q.x+time*.0141+q.z*.113);
          float x=(lane-.5)*26.;
          float z=(q.z-.827)*12.1;
          float coil=sin(1.12*x+time*.41+q.y*.94);
          float curl=cos(.662*x-.193*time+z*.283);
          float section=floor(q.y*3.);
          float drift=fract(q.y*3.)-.5;
          float ribbon=sin(.443*x+.456*z+.201*time+section*.754);
          float y=-13.11-3.042*section+.181*x+.658*ribbon;
          y+=drift*(.444+1.29*curl*curl)+.19*coil;
          float eddy=sin(time*.27+seed);
          p=mix(p,vec3(x,y+.094*eddy,-16.53+z+.749*coil-section*2.473),wake);
          foam=smoothstep(.0,.23,min(lane,1.-lane))*(.41+.59*curl*curl);
        }
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float d=-mv.z;
        vec4 clip=projectionMatrix*mv;
        float phase=time*(.43+.61*q.x)+seed;
        float distanceToTap=length(clip.xy/max(.2,clip.w)-tap.xy);
        float age=time-tap.z;
        float spark=exp(-pow(abs(distanceToTap-age*.71)*12.,2.))*max(0.,1.-age*.64);
        float pulse=.16+.71*pow(.5+.5*sin(phase),8.);
        float id=fract(seed*37.3);
        flare=step(.936,id);
        hue=fract(seed*5.89);
        light=(pulse*(.31+.527*id)+spark)*smoothstep(.62,2.,d)*(.483+.51*smoothstep(.312,.79,depth));
        light*=smoothstep(.0,.12,min(altitude,1.-altitude))*(1.-.21*twilight);
        light+=(.128+.39*pulse)*smoothstep(.862,1.,id)*twilight*smoothstep(.29,1.44,d);
        float fire=(.146+.741*pulse)*(.336+.783*id)+spark;
        float clear=smoothstep(.87,3.81,d)*(1.-smoothstep(11.,21.,d));
        light=mix(light,foam*clear*fire*1.773,wake);
        light*=.819+.181*wake;
        hue*=1.-wake*.481;
        gl_PointSize=clamp((1.76+id*id*26.+flare*72.+wake*9.)/max(.28,d),.91,23.);
        // Flecks of plankton catch light where the channel opens.
        // Nearer motes turn to soft circles and drift past the lens.
        float gate=smoothstep(.217,.388,depth)*(1.-smoothstep(.513,.691,depth));
        float dust=gate*(1.-wake)*smoothstep(.88,2.12,d)*(1.-smoothstep(8.,20.,d));
        float beam=exp(-.121*pow(abs(p.x+.316*p.y+2.8),2.));
        float fill=(.427+.573*beam)*dust;
        light+=fill*(.149+.273*pow(pulse,2.));
        gl_PointSize+=fill*(2.17+5.88*id+flare*11.9);
        float silt=channel*clear*(.15+.85*smoothstep(.48,.96,id));
        light+=silt*(.16+.59*pulse);
        gl_PointSize+=silt*(2.6+4.8*flare);
        gl_Position=clip;
      }`,
      fragmentShader: `varying float light,hue,flare;
      void main(){
        vec2 f=gl_PointCoord-.5;
        float r=length(f);
        float glow=mix(17.,126.,flare);
        float a=exp(-r*r*glow)+.17*exp(-r*r*16.);
        vec3 c=mix(vec3(.18,.791,1.),vec3(.94,.68,1.),smoothstep(.58,.83,hue));
        gl_FragColor=vec4(c,light*a);
      }`,
    }),
  );
  flares.frustumCulled = false;
  flares.renderOrder = 5;
  scene.add(flares);
}

// Each bubble rises through a world-space column. The camera catches
// some and slips past others; no texture or second animation clock.
function airColumn(scene: T.Scene, time: T.IUniform<number>, ascent: T.IUniform<number>) {
  const g = new T.BufferGeometry();
  const seeds = new Float32Array(347 * 3);
  let state = 433517;
  for (let i = 0; i < seeds.length; i++)
    seeds[i] = (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  g.setAttribute('position', new T.BufferAttribute(seeds, 3));
  const air = new T.Points(
    g,
    new T.ShaderMaterial({
      uniforms: { time, ascent },
      transparent: true,
      depthWrite: false,
      vertexShader: `uniform float time,ascent;
      varying float alpha,light,phase;
      void main(){
        vec3 s=position;
        phase=s.x*51.52+time*.861;
        float age=fract(s.z+time*(.021+.024*s.y)+.83*ascent);
        float strong=pow(s.y,4.);
        float dist=.436+2.82*fract(s.x*26.77);
        float a=s.y*99.16+age*3.719;
        float y=mix(-24.,.06,age);
        vec3 p=vec3(cos(a)*dist+.19*sin(1.821*phase),y,
          dist*sin(a)+1.067*(1.-age)+.12*sin(phase));
        vec4 q=modelViewMatrix*vec4(p,1.);
        float range=-q.z;
        alpha=smoothstep(.421,1.38,range)*(1.-smoothstep(9.43,18.111,range));
        alpha*=smoothstep(.0,.021,min(age,1.-age))*smoothstep(.008,.106,ascent)*(1.-smoothstep(.379,.511,ascent));
        light=.417+.581*age;
        gl_PointSize=clamp((34.+146.*strong)*(.67+.533*age)/max(.3,range),1.,57.);
        gl_Position=projectionMatrix*q;
      }`,
      fragmentShader: `varying float alpha,phase,light;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        p.y*=1.01+.247*sin(phase+.43*p.x);
        float r=length(p);
        if(r>1.)discard;
        float edge=exp(-abs(r-.874)*14.);
        float glow=exp(-length(p-vec2(-.351,-.415))*9.26);
        float crescent=exp(-abs(r-.764)*23.)*smoothstep(.016,.673,p.y);
        vec3 c=vec3(.084,.349,.5)*(.562+.43*p.y)+vec3(.147,.57,.656)*edge;
        c+=vec3(.947,1.,1.)*(1.51*glow+.67*crescent);
        gl_FragColor=vec4(c,alpha*light*(.094+.718*edge+.92*glow+.37*crescent));
      }`,
    }),
  );
  air.frustumCulled = false;
  air.renderOrder = 7;
  scene.add(air);
  return air;
}

// The edge of the umbrella and the roots of all marginal tentacles evaluate the same wave.
const umbrella = `
  uniform float time,phase,pulse;
  const float tau=6.283185307;
  vec3 bellPoint(float a,float v,float stroke){
    float ribs=cos(16.*a+.241*sin(phase))*.5+.5;
    float r=sin(v*(1.754+.106*stroke));
    float swell=pow(v,3.);
    r*=.895+.041*ribs*v+.049*sin(3.*a+phase)*swell-.163*swell*stroke;
    float y=.779*cos(v*1.809)+.073*stroke-.091*swell*stroke;
    y+=(.036*cos(16.*a)+.043*sin(4.*a+phase+time*.53)+.012*cos(48.*a))*swell;
    return vec3(r*cos(a),y,r*sin(a));
  }`;

const hoodVS =
  umbrella +
  `
  varying vec3 P,viewer;varying vec2 coord;
  void main(){
    float a=(position.x+.5)*tau;
    float v=position.y+.5;
    P=bellPoint(a,v,pulse);
    coord=vec2(a,v);
    viewer=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-P;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
  }`;

const hoodFS =
  waterMath +
  `
  varying vec3 P,viewer;varying vec2 coord;
  uniform vec3 pigment,lip;uniform float glow,pulse,phase,clarity;
  void main(){
    vec3 n=normalize(cross(dFdx(P),dFdy(P)));
    vec3 eye=normalize(viewer);
    float fres=pow(1.-abs(dot(n,eye)),2.4);
    float a=coord.x,v=coord.y;
    float face=gl_FrontFacing?1.:.48;
    float etch=fbm(P.xz*8.1+P.y*1.61+phase);
    float cell=noise2(vec2(a*31.,v*71.)+.86*etch);
    float rib=sin(8.*a+.173*sin(v*7.+time*.5)+.05*etch);
    float organs=bell(rib*15.)+.23*bell(rib*4.);
    float lace=bell((v-.731+.086*cos(8.*a))*136.);
    float spore=smoothstep(.784,.924,cell)*smoothstep(.29,.85,v);
    float edge=bell((v-.988)*143.)+.42*bell((v-.958)*54.);
    float luminous=bell((fract(v+.087*phase+time*.24)-.56)*19.);
    float fibres=organs*(.16+.25*v+.34*luminous)+.11*lace+.27*spore;
    float lobes=pow(.5+.5*cos(4.*a),1.4);
    // Four folded structures behind the translucent cap. Quiet radial
    // canals branch out from them and travel with the contracting edge.
    vec2 lobe=vec2(v-.406,.51*sin(2.*a));
    float gonad=bell((length(lobe)-.123)*51.)*(1.-smoothstep(.04,.145,lobe.x));
    float core=bell(length(lobe)*7.14);
    float radial=bell(sin(16.*a+.61*sin(v*13.+a*3.+time*.417))*19.)*smoothstep(.39,.713,v);
    float ripple=.5+.5*cos(33.*v+1.72*etch+time*.43);
    fibres+=.314*gonad+.116*radial*ripple;
    float crown=bell((v-.378-.092*lobes)*32.);
    vec3 hue=mix(pigment,lip,smoothstep(.45,.99,v));
    vec3 col=hue*(.173+.412*etch+.161*cell+.091*lobes+.124*pulse);
    col+=hue*(.816*fres+.56*edge+.78*fibres+.41*crown);
    col+=vec3(.52,.714,.81)*(.31*fres+.37*edge+.34*fibres+.17*crown);
    col+=vec3(.24,.662,.81)*bell(length(P-vec3(-.46,.56,.35))*4.)*.41;
    col+=vec3(.871,.482,.361)*(.461*gonad+.352*core);
    col+=vec3(.28,.465,.47)*fres*ripple*.643;
    float alpha=.399+.418*fres+.263*edge+.34*organs+.26*spore+.186*gonad;
    gl_FragColor=vec4(col*(1.+.24*glow),alpha*face*clarity);
  }`;

const tentacleVS =
  umbrella +
  `
  attribute vec4 strand;
  varying vec2 st;varying float throb,kind,glitter;
  void main(){
    float a=strand.x;
    float f=position.y+.5;
    float side=position.x;
    float delay=phase+time*1.74;
    float t=delay-2.62*f;
    float motion=sin(t-2.*f);
    vec3 root=bellPoint(a,1.,pulse);
    float lengthwise=strand.y*f;
    float frill=sin(32.*f+a+phase+1.45*side)*.076+sin(106.*f+phase*9.+time-5.3*side)*.026;
    float lag=sin(t+2.31*a-1.1*lengthwise);
    float d=motion*.148+lag*.133;
    vec3 p;
    kind=strand.w;
    if(kind>.5){
      float spin=a+2.4*f+time*.131+.461*sin(t);
      float rad=.28-.111*f+.041*sin(3.*f+phase);
      float r=rad+side*(.338+.36*frill)*(.98-.72*f);
      p=vec3(r*cos(spin),.26-lengthwise,r*sin(spin));
      p.y+=frill*abs(side)*1.31;
      p.x+=frill*.55+.086*lag;
      p.z+=2.23*frill*side;
    }else{
      float strandWave=sin(11.*f+2.61*a-.66*t);
      p=vec3(root.x,root.y-lengthwise,root.z);
      p.xz*=1.-.28*f+.23*f*f+.174*sin(6.*f-t-a)*sin(f*3.14159);
      p.x+=strandWave*f*.066;
      p.z+=.06*f*lag;
    }
    p.x+=f*(.276*sin(phase+.33*time+f*4.89)+.481*f+d);
    p.z+=f*(.183*cos(phase+f*7.34-time*.6)+d);
    p.y+=f*.16*motion+.046*sin(9.*f+.8*time+a)*f;
    st=vec2(side+.5,f);
    throb=.5+.5*sin(t-11.*f);
    glitter=.5+.5*cos(a*17.);
    vec4 mv=modelViewMatrix*vec4(p,1.);
    if(kind<.5)mv.x+=side*max(strand.z*(1.-.58*f)*length(modelMatrix[0].xyz),-mv.z*.00117);
    gl_Position=projectionMatrix*mv;
  }`;
const tentacleFS = `
  varying vec2 st;varying float throb,kind,glitter;
  uniform vec3 pigment,lip;uniform float glow,clarity;
  void main(){
    float f=st.y;
    float edge=abs(st.x-.5)*2.;
    float pulse=pow(throb,5.);
    float fade=(1.-smoothstep(.586,1.,f));
    vec3 tone=mix(pigment,lip,smoothstep(.094,.83,f)+.036*glitter);
    if(kind>.5){
      float stripe=pow(edge,4.);
      tone=mix(tone,vec3(1.,.779,.911),.41*stripe+.18*pulse);
      float a=(.065+.079*glitter+.04*pulse+stripe*.19)*fade;
      gl_FragColor=vec4(tone,a*clarity*(1.+.29*glow));
    }else{
      tone=mix(tone,vec3(.913,.916,1.),.14+.29*pulse);
      gl_FragColor=vec4(tone,fade*clarity*(.152+.277*glitter+.18*pulse)*(1.+.19*glow)*(1.-.63*edge*edge));
    }
  }`;

function feelers(oral: boolean) {
  const unit = new T.PlaneGeometry(1, 1, oral ? 10 : 2, oral ? 135 : 73);
  const geometry = new T.InstancedBufferGeometry();
  geometry.setIndex(unit.index);
  geometry.setAttribute('position', unit.attributes.position);
  geometry.setAttribute('uv', unit.attributes.uv);
  const strands = [];
  const count = oral ? 6 : 38;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const length = oral ? 2.46 + 0.31 * Math.cos(i * 2.79) : 1.08 + 2.47 * Math.abs(Math.sin(1.71 * i + 1.731)) ** 3;
    strands.push(a, length, 0.009 + 0.007 * (0.5 + 0.5 * Math.cos(i * 2.14)), oral ? 1 : 0);
  }
  geometry.setAttribute('strand', new T.InstancedBufferAttribute(new Float32Array(strands), 4));
  geometry.instanceCount = count;
  return geometry;
}
const lanes = [
  [0.079, 0.216, 1.19, 0.932],
  [-0.606, 0.375, -0.556, 0.722],
  [0.681, 0.486, -1.585, 0.561],
  [-0.325, -0.217, -0.223, 0.469],
  [0.544, -0.17, 0.426, 0.384],
];
const phone = [
  [-0.066, 0.125, 0.613, 0.568],
  [-0.629, -0.281, -1.03, 0.472],
  [0.746, 0.592, -1.7, 0.425],
];

export default function nightDrift(prepared?: ReefTerrain): SceneView {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(49, 1, 0.024, 280);
  const time = { value: 0 },
    depth = { value: 0 },
    tap = { value: new T.Vector3(0, 0, -999) };
  const entry = { value: 0 },
    shoal = { value: 0 },
    encounter = { value: 0 };
  const ascent = { value: 0 };
  const behind = { value: 0 };
  const light = { sunPool: { value: new T.Vector3() }, seek: { value: 0 } };
  ocean(scene, time, depth, entry, tap, ascent, light);
  const bubbles = airColumn(scene, time, ascent);
  const ray = eagleRay(scene, time, waterMath, light);
  const shelf = reef(scene, time, depth, entry, waterMath, ray.shadow, prepared);
  const markers: SceneMarker[] = [];
  const bells = bloom(scene, time, depth, behind, ray.shadow);
  const trench = dropoff(scene, time, depth, behind, waterMath);
  const channel = reefPass(scene, time, waterMath, ray.shadow);
  const whale = blueWhale(scene, time, encounter, waterMath);
  const fish = shoals(scene, time, shoal, tap, ray.shadow, whale.position, depth, behind);
  const nursery = distantLayer(
    scene,
    `
    float u=fract(.5*s.y+.091*s.x+time*.012);
    point=vec3((s.x-.5)*32.+.46*sin(phase+time*.41),u*16.-23.17,-26.8-14.*s.z);
    size=(.417+1.08*s.y)*(1.+.103*sin(time*1.61+phase));
    light=(.22+.25*(1.-s.z))*sin(u*3.14159)*smoothstep(.695,.841,walk)*(1.-smoothstep(.898,1.,walk));
    tone=mix(vec3(.209,.937,.951),vec3(.961,.367,.916),s.z);
  `,
    `
    // Floating plankton stays separate from the readable bells.
    alpha*=.14+.69*exp(-dot(q,q)*18.);
  `,
  );
  const dome = new T.PlaneGeometry(1, 1, 122, 46);
  const threads = feelers(false),
    lace = feelers(true);
  const haze = new T.PlaneGeometry(4.82, 4.82);
  const lights = seaSnow();
  const swarm = createEnsemble(
    scene,
    camera,
    5,
    (parent) => {
      const body = new T.Group();
      const uniforms = {
        time,
        phase: { value: 0 },
        pulse: { value: 0 },
        clarity: { value: 0 },
        glow: { value: 0 },
        held: { value: 0 },
        pigment: { value: new T.Vector3() },
        lip: { value: new T.Vector3() },
      };
      const shell = new T.Mesh(
        dome,
        new T.ShaderMaterial({
          uniforms,
          transparent: true,
          side: T.DoubleSide,
          depthWrite: false,
          vertexShader: hoodVS,
          fragmentShader: hoodFS,
        }),
      );
      shell.frustumCulled = false;
      shell.renderOrder = 3;
      const arms = new T.Mesh(
        threads,
        new T.ShaderMaterial({
          uniforms,
          transparent: true,
          depthWrite: false,
          side: T.DoubleSide,
          blending: T.AdditiveBlending,
          vertexShader: tentacleVS,
          fragmentShader: tentacleFS,
        }),
      );
      arms.material.forceSinglePass = true;
      arms.frustumCulled = false;
      arms.renderOrder = 2;
      const ruffles = new T.Mesh(lace, arms.material);
      ruffles.frustumCulled = false;
      ruffles.renderOrder = 2;
      const veil = new T.Mesh(
        haze,
        new T.ShaderMaterial({
          uniforms,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          vertexShader: `varying vec2 st;void main(){
      vec4 p=modelViewMatrix*vec4(0.,.0,.0,1.);
      p.xy+=position.xy*length(modelMatrix[0].xyz);
      st=uv;
      gl_Position=projectionMatrix*p;
    }`,
          fragmentShader: `varying vec2 st;uniform vec3 pigment,lip;uniform float glow,pulse,clarity;
      void main(){
        vec2 p=st-.5;
        float h=exp(-dot(p,p)*17.);
        float heart=exp(-dot(p,p)*112.);
        vec3 tone=mix(pigment,lip,smoothstep(-.131,.28,-p.y));
        gl_FragColor=vec4(tone,clarity*(h*.18+heart*(.19+.16*pulse))*(1.+.33*glow));
      }`,
        }),
      );
      veil.renderOrder = 1;
      // One sound remains addressable all the way down. A pinprick of
      // light floats below the shoal, then meets the bell of a jellyfish.
      const anchor = new T.Group();
      const strength = { value: 0 };
      const chime = new T.Mesh(
        haze,
        new T.ShaderMaterial({
          uniforms: { ...uniforms, strength },
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          vertexShader: veil.material.vertexShader,
          fragmentShader: `
        varying vec2 st;
        uniform float time,phase,strength,pulse,glow,held;
        uniform vec3 lip,pigment;
        void main(){
          vec2 c=(st-.5)*2.;
          float r=length(c);
          float b=atan(c.y,c.x);
          float k=fract(time*.164+phase);
          float crown=.193+.012*sin(3.*b+time*1.7)+.006*cos(5.*b-time);
          float echo=exp(-abs(r-.207-k*(.62-.393*held))*167.)*sin(k*3.14159);
          float strand=exp(-abs(r-crown)*267.);
          float aura=.097*exp(-r*r*6.6)+.088*exp(-r*r*41.);
          float a=aura*(1.-.33*held)+echo*.094+strand*.182;
          vec3 rgb=mix(pigment,lip,smoothstep(.151,.381,r));
          gl_FragColor=vec4(rgb,strength*a*(1.+glow*.41));
        }`,
        }),
      );
      chime.renderOrder = 4;
      chime.frustumCulled = false;
      // A small rising bubble, with independent iridescent reflections, is
      // the last hint of the bell. It never floats over the animal's body.
      const pearl = new T.Mesh(
        new T.SphereGeometry(0.057, 48, 32),
        new T.ShaderMaterial({
          uniforms: { ...uniforms, strength },
          transparent: true,
          depthWrite: false,
          vertexShader: `varying vec3 n;
         uniform float pulse;
         void main(){
           n=normalMatrix*normal;
           vec3 p=position;
           p.y*=.936+.033*pulse;
           gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
         }`,
          fragmentShader:
            waterMath +
            `varying vec3 n;uniform float phase,strength,pulse,glow,held;
        uniform vec3 pigment,lip;
        void main(){
         vec3 normal=normalize(n);
         float edge=1.-abs(normal.z);
         vec3 sky=normalize(vec3(-.39+.117*sin(time+phase),.626,.67));
         float sun=max(0.,dot(normal,sky));
         float caustic=pow(max(0.,dot(normal,normalize(vec3(.39,-.776,.47)))),11.);
         float iridescence=.5+.5*sin(11.*edge+normal.x*3.+time*.699+.931*phase);
         vec3 tone=mix(pigment,lip,iridescence);
         vec3 col=mix(vec3(.008,.041,.069),tone,smoothstep(.18,.97,edge)*.862+.139*iridescence);
         col+=vec3(.189,.541,.678)*pow(sun,5.);
         col+=vec3(1.,1.,1.)*pow(sun,83.)+caustic*.507*tone;
         col+=vec3(.962,.985,1.)*pow(edge,7.);
         col+=tone*exp(-dot(normal.xy,normal.xy)*33.)*(.39+.64*pulse)*(1.-.66*held);
         if(held>.001){
           // A curved reflection of the sunlit surface and the first
           // four lobes of the bell. No opaque image above the reef.
           vec3 ray=reflect(vec3(.0,.0,-1.),normal);
           vec2 surface=ray.xz/max(.24,ray.y);
           float film=fbm(surface*1.86+vec2(-.21,.13)*time+phase);
           float foam=bell((film-.538)*32.);
           float light=smoothstep(.21,.96,ray.y);
           col+=held*light*(vec3(.19,.41,.54)*film+vec3(.57,.71,.88)*foam);
           float angle=atan(normal.y,normal.x);
           float r=length(normal.xy);
           float edgeWave=.694+.029*sin(6.*angle+time+phase);
           float lobe=.31+.082*cos(4.*angle+phase+time*.314)+.078*pulse;
           float rib=bell(43.*(r-lobe))+.47*bell(28.*(r-edgeWave));
           float lines=bell(12.*sin(8.*angle+phase+4.*r+.72*sin(time)));
           float lace=rib+.524*lines*bell((r-.517)*5.7);
           col+=held*tone*(.412*lace+.19*bell(6.*(r-lobe)));
           col+=held*vec3(.517,.93,.96)*.331*bell((r-.934+.014*film)*82.);
         }
         gl_FragColor=vec4(col,strength*(.667+.33*edge+.23*glow));
        }`,
        }),
      );
      pearl.renderOrder = 5;
      anchor.add(chime, pearl);
      const dust = lightCurrent(lights, umbrella, uniforms);
      body.add(arms, ruffles, shell, veil, dust.points);
      parent.add(body, anchor);
      return { anchor, body, uniforms, strength, chime, pearl, dust, approach: 0 };
    },
    false,
  );
  const trail = new T.Vector3(),
    lead = new T.Vector3(),
    toSun = new T.Vector3(),
    ascentOffset = new T.Vector3();
  const hit = new T.Vector3();
  // The guide can keep swimming at the reader's side without advancing
  // the dive. Restore the same line of travel on the next stroke.
  type Swimmer = NonNullable<SceneView['companion']>;
  const eye = new T.Vector3(),
    look = new T.Vector3(),
    pose = new T.Quaternion();
  let side: Swimmer | undefined;
  let readingWeight = 0;
  let pageStart = 0;
  let bellsWithinReach = false;
  const touchRay = new T.Raycaster();
  const center = new T.Vector3();
  const volume = new T.Sphere(center);
  function findBell(pointer: T.Vector2) {
    touchRay.setFromCamera(pointer, camera);
    for (const target of swarm.targets) {
      if (target.presence < 0.45) continue;
      target.anchor.getWorldPosition(center);
      volume.radius = target.size;
      if (touchRay.ray.intersectsSphere(volume)) return pageStart + target.slot;
    }
    for (const marker of markers) {
      if (marker.pick.kind !== 'entry' || marker.presence < 0.45) continue;
      marker.anchor.getWorldPosition(center);
      volume.radius = marker.size;
      if (touchRay.ray.intersectsSphere(volume)) return marker.pick.index;
    }
  }
  let distanceHere = 0,
    heldAt = 0,
    following = 0;
  function swimmer(subject: Swimmer['subject']): Swimmer {
    return {
      subject,
      active: false,
      toggle() {
        if (side !== this) return;
        heldAt = distanceHere;
        this.active = !this.active;
      },
    };
  }
  // On request, move closer to the ray's shoulder. Limit the turn
  // toward each animal to the room available around the two fins.
  const toward = new T.Vector3();
  function frameEncounter(slim: number) {
    const glide = Math.sin(time.value * 0.39);
    const guide = ray.position;
    // Round the outside of the turn as the pod crosses. After the
    // shoulder passes overhead open the angle to fit the tail and ray.
    const passing = T.MathUtils.smootherstep(heldAt, 0.566, 0.654);
    const approach = 0.263 - 0.083 * slim - 0.253 * passing;
    eye.lerpVectors(camera.position, guide, approach);
    const arc = -0.929 - 0.928 * passing;
    eye.x += (0.21 * glide + arc) * (1 - 0.81 * slim);
    eye.y += 0.084 * Math.cos(0.486 * time.value) - 0.126 + 0.49 * passing;
    eye.z += passing * (2.84 - 0.539 * slim);
    toward.subVectors(guide, eye).normalize();
    look.sub(eye).normalize();
    const horizontal = (look.x - toward.x) / Math.max(0.035, 0.146 * camera.aspect * (1 - 0.517 * slim));
    const up = (look.y - toward.y) / (0.177 + 0.072 * slim + 0.054 * passing);
    const weight = Math.min(0.624, 1 / Math.max(1, Math.abs(horizontal), Math.abs(up)));
    // Store the direction until the eye reaches this frame's position.
    // A target fixed one metre from the destination can end up behind
    // the lens on a partial release of the observation.
    look.lerpVectors(toward, look, weight).normalize();
  }
  const fin = swimmer('ray'),
    back = swimmer('whale');
  return {
    scene,
    camera,
    get companion() {
      return side;
    },
    targets: swarm.targets,
    markers,
    press(pointer) {
      tap.value.set(pointer.x, pointer.y, time.value);
      // During a guided swim the controls are out of the way. The
      // moving bell itself can still stop the swim and open its entry.
      if (bellsWithinReach) {
        const index = findBell(pointer);
        if (index !== undefined) return { kind: 'entry', index };
      }
      if (ray.press(pointer, camera)) {
        if (side === fin) fin.toggle();
        return;
      }
      // The existing near-view button still controls the camera. A tap
      // on either moving mesh opens that animal's own reading list.
      return whale.press(pointer, camera);
    },
    update(f) {
      nursery(f);
      time.value = f.time;
      const s = T.MathUtils.smootherstep;
      const stroke = f.reefStroke ?? 0;
      const swim = swimRun(stroke);
      const distance = T.MathUtils.lerp(f.walk, 1, s(swim, 0, 5));
      const walk = seaDepthAt(distance);
      const garden = gardenRun(distance);
      const exit = f.crossing === 'surface' ? f.enter : 0;
      ascent.value = exit;
      // The return is a different side of the reef. Do not draw the
      // original ledges or their fish again as the water grows lighter.
      behind.value = Math.max(exit, 0.42 * s(swim, 1.4, 8.3));
      bubbles.visible = exit > 0.001 && exit < 0.617;
      const climbing = s(exit, 0.036, 0.451);
      const fromAir = f.crossing === 'dive' ? f.enter : 0;
      entry.value = T.MathUtils.smoothstep(fromAir, 0.018, 0.402);
      // Close the gap under the arch, then let the guide pull away into
      // the shoal. Move the eye along the bed rather than zooming the lens.
      const catchUp = 1.36 * s(swim, 3, 14.6) * (1 - s(swim, 16.6, 25.8));
      const trailing = swim - 5.65 + catchUp;
      const column = T.MathUtils.lerp(walk, 0.341, s(trailing, -0.4, 31));
      depth.value = T.MathUtils.lerp(column, 0.102, climbing);
      const a = camera.aspect;
      const slim = 1 - T.MathUtils.smoothstep(a, 0.55, 1.17);
      const half = Math.min(1.74, a);
      const swells = s(walk, 0.064, 0.424);
      const below = s(walk, 0.415, 0.758);
      const meeting = s(walk, 0.645, 0.796);
      const afterglow = s(walk, 0.431, 0.597);
      const dissolve = 0.142 * s(walk, 0.903, 1) + 0.858 * Math.max(s(swim, 1.8, 11.2), s(exit, 0, 0.316));
      // The reef is behind the open-water ascent.
      const cue = f.cue ?? stillLife;
      pageStart = cue.start;
      bellsWithinReach = !!cue.count && distance > 0.74 && !f.crossing && cue.focus < 0;
      markers.length = 0;
      trench(a);
      shelf(a, Math.max(fromAir, s(swim, 0, 5)));
      const beyond = s(walk, -0.018, 0.349);
      const cut = Math.sin(Math.PI * beyond);
      // Counter-pan over the guide on narrow lenses. The viewer can
      // still look around without losing a wing or the outermost light.
      const narrow = 1 - s(a, 0.64, 1.413);
      const reach = 0.57 - 0.434 * T.MathUtils.lerp(slim, narrow, s(walk, 0.274, 0.45));
      const bend = Math.sin(2 * Math.PI * s(distance, 0.07, 0.438));
      const gardenLight = s(distance, 0.125, 0.272) * (1 - s(distance, 0.302, 0.42));
      // Carry the same forward stroke off the ledge. Integrating the
      // ramp keeps the speed continuous as we leave the coral garden.
      const u = T.MathUtils.clamp((distance - 0.32) / 0.16, 0, 1);
      const run = 30 * (distance < 0.48 ? 0.16 * u * u * u * (1 - 0.5 * u) : distance - 0.4);
      const wide = channelWidth(a);
      const opening = lightCourse(1, wide, light.sunPool.value);
      if (swim > 0) bubbles.position.copy(opening);
      else bubbles.position.set(0, 0, -21.307);
      const passage = s(distance, 0.261, 0.39) * (1 - s(exit, 0.008, 0.195));
      rayCourse(distance - 0.079, trail);
      rayCourse(distance, lead);
      lead.x += passBend(swim);
      lead.y += passHeight(swim);
      lead.z -= swim;
      const trailBend = passBend(trailing) * wide;
      const x =
        passage * trail.x * 0.302 * wide +
        trailBend +
        reach * f.pan +
        0.257 * Math.sin(walk * 5.724) -
        (0.375 - 0.158 * slim) * cut +
        (0.394 - 0.228 * slim) * bend;
      // Down past the school, underneath a whale, then over the
      // lip of the twilight zone. No animal is attached to this eye.
      const divingEye =
        -1.817 +
        1.39 * fromAir +
        0.489 * cut -
        0.396 * (1 - s(walk, 0.053, 0.212)) * (1 - s(fromAir, 0, 0.527)) -
        0.91 * s(distance, 0.058, 0.207) * (1 - s(distance, 0.279, 0.407)) -
        17.73 * walk -
        3.97 * below +
        1.886 * s(walk, 0.76, 0.992) -
        0.253 * exit +
        passHeight(trailing) +
        0.21 * catchUp;
      const y = T.MathUtils.lerp(divingEye, -0.21, climbing);
      ascentOffset.set(0, y - divingEye, -2.142 * climbing);
      const forward =
        8.824 -
        run +
        garden +
        shelfRun * (1 - beyond) +
        4.194 * fromAir -
        2.71 * swells -
        3.14 * s(walk, 0.369, 0.719) -
        1.294 * walk +
        ascentOffset.z -
        swim -
        catchUp;
      const pitch =
        0.196 * f.tilt +
        1.268 * s(distance, 0.041, 0.186) * (1 - s(distance, 0.199, 0.296)) -
        0.919 +
        1.172 * swells -
        1.526 * s(walk, 0.162, 0.274) +
        1.526 * s(walk, 0.315, 0.441) -
        1.923 * s(walk, 0.476, 0.644) +
        1.68 * s(walk, 0.698, 0.883) +
        0.725 * fromAir +
        0.96 * gardenLight -
        (1.547 + 0.18 * cut) * (1 - beyond) * (1 - s(fromAir, 0.02, 0.419));
      camera.position.set(x, y, forward);
      const follow = (0.628 - 0.233 * slim) * Math.sin(2 * Math.PI * s(distance, 0.027, 0.369));
      // Turn late at each bend so the wing leading the turn crosses
      // the line of sight. Leave the water above its back for the pod.
      const baseSight = T.MathUtils.lerp(
        x * 0.82 + follow,
        (0.39 + 0.32 * slim) * wide * lead.x + 0.13 * wide * trail.x + (0.38 - 0.489 * narrow) * f.pan,
        passage,
      );
      // Follow the guide's wake rather than turning with its nose.
      // Both turns are visible in the foreground before we reach them.
      const tracking = s(swim, 0, 5) * (1 - s(exit, 0, 0.153));
      const draft = 8.36 / Math.max(4.36, forward - lead.z);
      const sight = T.MathUtils.lerp(baseSight, x + 0.83 * draft * (lead.x * wide - x) + 0.12 * f.pan, tracking);
      const bank = s(distance, 0.433, 0.552) * (1 - s(distance, 0.624, 0.714));
      const breathingRoom = 0.643 + 0.534 * bank + 0.13 * s(distance, 0.756, 0.87);
      const pitchAtGuide = (lead.y - y + breathingRoom) * draft;
      const turn = T.MathUtils.lerp(pitch, pitchAtGuide + 0.21 * f.tilt, passage * 0.89);
      camera.lookAt(sight, y + turn * (1 - climbing), forward - 8.36);
      camera.rotateZ(0.036 * bend - 0.052 * tracking * (passBend(swim + 1) - passBend(swim - 1)));
      // Let the ray bank first. Round the crest into the view of the
      // keel without locking the lens straight up between the two arcs.
      const lookUp = s(exit, 0.012, 0.232) * (1 - s(exit, 0.193, 0.468));
      camera.rotateX(1.142 * lookUp);
      camera.rotateZ(0.147 * lookUp);
      if (stroke > 0.242) {
        // Follow the same curve a little later, from just over the
        // shoulder. The last stroke brings the eye under the opening.
        camera.position.lerp(trailingStroke(stroke, wide, eye), s(stroke, 0.265, 0.355));
        // Let the animal turn into the light first. Hold both in frame
        // as their bearings converge, then ease out to face the hull.
        const watch = s(stroke, 0.242, 0.329) * (1 - s(stroke, 0.451, 0.581));
        if (watch > 0) {
          pose.copy(camera.quaternion);
          guidingStroke(stroke, wide, look).sub(camera.position).normalize();
          toSun.subVectors(opening, camera.position).normalize();
          look.lerp(toSun, 0.36 + 0.64 * s(stroke, 0.334, 0.475));
          look.x += 0.027 * wide * f.pan;
          look.y += 0.023 * f.tilt;
          camera.lookAt(look.add(camera.position));
          camera.rotateZ(-0.08 * Math.sin(Math.PI * s(stroke, 0.26, 0.47)));
          camera.quaternion.slerp(pose, 1 - watch);
        }
      }
      light.seek.value = swim > 0 ? T.MathUtils.smoothstep(-camera.position.z, 36, 43) : 0;
      ray.swim({ distance, depth: walk, camera, lead, garden, fromAir, exit, swim, stroke, ascentOffset });
      channel(swim, exit, a);
      shoal.value =
        0.396 - 0.392 * s(fromAir, 0.0, 0.234) + 0.719 * s(walk, 0.018, 0.293) + 0.102 * s(walk, 0.164, 0.236);
      encounter.value = 0.338 + 0.631 * s(walk, 0.116, 0.469) + 0.189 * afterglow;
      fish(f.pan, f.tilt);
      whale.glide(distance, a, f.pan, afterglow, cue.total);
      if (cue.total > 0) markers.push(whale.markers[0]);
      if (cue.total > 1) markers.push(whale.markers[1]);
      bells(a, cue, markers, f.dt, !!f.reduced);

      distanceHere = distance;
      const subject =
        f.reduced || f.crossing || (f.cue?.focus ?? -1) >= 0
          ? undefined
          : distance <= 0.361
            ? fin
            : cue.total && distance >= 0.523 && distance <= 0.649
              ? back
              : undefined;
      if (side && (side !== subject || Math.abs(distance - heldAt) > 0.012)) side.active = false;
      side = subject;
      const watchingRay = heldAt < 0.42;
      following = f.reduced ? 0 : T.MathUtils.damp(following, side?.active ? 1 : 0, side?.active ? 1.94 : 3.03, f.dt);
      const alongside =
        s(following, 0, 1) * (1 - s(Math.abs(distance - heldAt), 0.016, 0.093)) * (1 - s(f.enter, 0, 0.129));
      if (alongside > 0.0001) {
        const beat = Math.sin(f.time * 0.411);
        if (watchingRay) {
          look.copy(ray.position);
          eye
            .copy(camera.position)
            .sub(look)
            .multiplyScalar(0.734 + 0.028 * slim);
          eye.x += (-0.76 + 0.48 * beat) * (1 - 0.53 * slim);
          eye.y += 0.17 + 0.093 * beat;
          eye.add(look);
        } else {
          whale.shoulder(look, slim);
          frameEncounter(slim);
        }
        camera.position.lerp(eye, alongside);
        if (!watchingRay) look.add(camera.position);
        pose.copy(camera.quaternion);
        camera.lookAt(look);
        camera.rotateZ((watchingRay ? -0.062 : 0.079) + 0.029 * beat);
        camera.quaternion.slerp(pose, 1 - alongside);
      }
      // Bring the chosen light into the water above the same swimmer.
      // The reader stays behind the fins even when the selected bell is
      // further down the canyon than the guide.
      const small = a < 0.94;
      const reading = cue.focus;
      const occupied = Number(reading >= 0);
      readingWeight = f.reduced ? occupied : T.MathUtils.damp(readingWeight, occupied, 5.3, f.dt);
      // A reader opening the whale index should still see the whale
      // behind the text, with no magnified pearl covering the animal.
      const overhead = s(distance, 0.458, 0.512) * (1 - s(distance, 0.65, 0.731));
      look.subVectors(ray.position, camera.position).normalize();
      look.x += small ? 0.011 : 0.071 * half;
      look.y += small ? 0.232 : 0.271;
      look
        .normalize()
        .multiplyScalar(4.675 + 0.49 * meeting)
        .add(camera.position);
      swarm.frame(
        f,
        (j, m) => {
          const v = lanes[m.slot],
            compact = phone[m.slot] ?? v;
          const phase = m.ordinal * 2.39996;
          const one = m.count === 1;
          const calm = 1 - 0.39 * m.focus;
          const breathing = 1.74 * f.time + phase;
          const stroke = 0.5 + 0.5 * Math.sin(breathing);
          const lift = Math.min(1, m.focus + 0.71 * m.hover);
          const [main, low] = palette[m.ordinal % palette.length];
          j.uniforms.pigment.value.fromArray(main);
          j.uniforms.lip.value.fromArray(low);
          j.uniforms.held.value = m.focus;
          const arriving = T.MathUtils.smootherstep(m.presence, 0, 1);
          const rise = (1 - arriving) * (m.arriving ? -1 : 1) * m.direction;
          const {
            x: u,
            y: level,
            z,
            w: size,
          } = m.layout(
            one ? 0.063 : T.MathUtils.lerp(v[0], compact[0], slim),
            one ? 0.221 : T.MathUtils.lerp(v[1], compact[1], slim),
            T.MathUtils.lerp(v[2], compact[2], slim),
            one ? 1.146 - 0.139 * slim : T.MathUtils.lerp(v[3], compact[3], slim),
          );
          const high = 1 - meeting;
          const dx = Math.sin(0.316 * f.time + phase) * (0.186 - 0.073 * slim);
          const radius = size * arriving * (1 + 0.051 * m.hover);
          // The luminous swell travels across the group. Objects retain
          // their own phase and selection as successive notes light up.
          const delay = one ? 0 : (m.slot % 3) * 0.031 + (m.slot >= 3 ? 0.037 : 0);
          const pulse = s(walk, 0.611 + delay, 0.829 + delay);
          const carry = 0.11 * calm * Math.sin(0.362 * f.time + 1.19 * u);
          const drift = 0.246 * calm * Math.sin(0.257 * f.time + phase);
          // Slow displacements give the bell and its trailing arms
          // different inertia as we swim through the group.
          j.body.position.set(
            3.31 * half * u + (dx + carry) * calm + rise * 0.234 + 0.188 * high * Math.sin(phase),
            -21.465 +
              level * 3.75 +
              0.148 * calm * Math.sin(0.447 * f.time + phase) +
              0.069 * Math.sin(breathing - 1.3) +
              drift -
              (1 - pulse) * 0.79 +
              rise * 1.51 -
              0.53 * high -
              0.191 * exit,
            z - 24.34 - high * 1.285 + 0.197 * Math.cos(0.38 * f.time + phase) + 0.154 * m.hover,
          );
          const selected = Number(reading === m.slot && m.arriving);
          j.approach = f.reduced ? selected : T.MathUtils.damp(j.approach, selected, 3.73, f.dt);
          const approach = s(j.approach, 0, 1);
          // The other bells give way to the selected animal. Move the
          // cap and tentacles together; never leave a second copy behind.
          const aside = readingWeight * (1 - approach) * meeting;
          const sign = u < 0 || (m.slot === 0 && reading > 0 && reading % 2 === 0) ? -1 : 1;
          const corridor = 1.56 + 1.21 * slim;
          j.body.position.x += sign * aside * Math.max(0, corridor - sign * (j.body.position.x - look.x));
          // The school opens around the swimmer. The real bells stay in
          // world space until their skirts pass the sides of the lens.
          j.body.position.x += sign * (1.7 - 0.72 * slim) * s(swim, 0.2, 6.7);
          j.body.position.z -= 1.12 * aside;
          j.body.position.lerp(look, approach * meeting);
          j.body.rotation.set(
            0.218 + 0.107 * Math.sin(0.337 * f.time + phase),
            0.139 * f.time + phase,
            0.19 * Math.cos(f.time * 0.351 + phase) - 0.68 * carry + 0.073 * m.hover + 0.06 * f.pan,
          );
          j.body.scale.setScalar(Math.max(0.0001, radius));
          j.uniforms.clarity.value =
            (1 - 0.69 * aside) *
            (0.235 * s(walk, 0.547 + delay, 0.727 + delay) + 0.765 * pulse * pulse) *
            (1 - s(dissolve, 0.096, 0.469));
          j.dust.illuminate(
            dissolve,
            (arriving * (1 - s(swim, 5, 8)) * (1 - s(exit, 0.086, 0.252))) / Math.pow(m.count, 0.749),
          );
          j.body.visible = j.dust.points.visible || j.uniforms.clarity.value > 0.0004;
          const sounding = s(walk, 0.15, 0.276) * (1 - s(walk, 0.429, 0.627));
          const lane = 0.027 + 0.803 * u + carry * (1 - 0.531 * slim);
          const layer =
            -0.527 + 0.491 * level - 0.053 * slim - 0.234 * sounding + 0.081 * Math.sin(phase + 0.614 * f.time);
          const distance = 5.262 + 0.361 * Math.sin(phase);
          const h = distance * 0.431;
          j.anchor.position.set(
            x + (((sight - x) * distance) / 8.36) * 0.78 + h * half * lane + dx * 0.414,
            y + h * layer + 0.093 * Math.sin(breathing * 0.41) + 0.371 * swells,
            forward - distance,
          );
          j.anchor.position.lerp(j.body.position, meeting);
          j.anchor.position.lerp(look, approach * high);
          j.strength.value =
            (f.cue?.count ? arriving : 0) *
            (1 - overhead * m.focus) *
            T.MathUtils.smoothstep(high, 0.066, 0.736) *
            (1 - 0.53 * sounding * (1 - lift)) *
            (1 - T.MathUtils.smoothstep(exit, 0, 0.258));
          j.chime.visible = j.strength.value > 0.001;
          j.pearl.visible = j.chime.visible;
          const rest = 1 - 0.413 * sounding + 0.622 * m.hover;
          const macro = j.anchor.position.distanceTo(camera.position) * Math.min(1.69, 2.66 * a);
          const magnify = T.MathUtils.lerp(rest, macro, m.focus * high);
          j.chime.scale.setScalar(0.174 * magnify);
          j.pearl.scale.setScalar(magnify);
          const R = T.MathUtils.lerp(radius, 0.133 * arriving, high);
          j.uniforms.phase.value = phase;
          j.uniforms.pulse.value = stroke * stroke;
          hit.copy(j.anchor.position).project(camera);
          const age = time.value - tap.value.z;
          const near = 1 - s(Math.hypot((hit.x - tap.value.x) * a, hit.y - tap.value.y), 0.11, 0.581);
          const answer = near * Math.sin(Math.PI * s(age, 0, 2.34));
          j.uniforms.glow.value = lift + 1.41 * answer;
          j.uniforms.pulse.value += 0.182 * answer;
          return R * 0.926;
        },
        (goal) => {
          // At the whale, hold the same animal beside both the title list
          // and the reader. Farther down the canyon the bell takes over.
          const group = cue.groupFocus;
          const host = group === undefined ? undefined : whale.markers[group];
          if (host && overhead > 0.5 && host.presence > 0.1) {
            host.anchor.getWorldPosition(goal.aim);
            const calf = group === 1;
            goal.eye.lerpVectors(camera.position, goal.aim, small ? -0.09 : calf ? -0.16 : -0.23);
            goal.x = small ? 0.52 : 0.705 + 0.042 * (1 - s(a, 1.01, 1.62));
            goal.y = small ? (calf ? 0.226 : 0.321) : calf ? 0.29 : 0.463;
            return;
          }
          goal.eye.lerpVectors(camera.position, ray.position, 0.046);
          goal.aim.copy(look);
          goal.y = small ? 0.241 : 0.309;
          goal.x = small ? 0.5 : 0.681;
        },
      );
    },
    dispose: () => disposeScene(scene),
  };
}
