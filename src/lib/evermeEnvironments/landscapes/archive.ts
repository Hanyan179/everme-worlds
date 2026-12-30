import { nightSpectrum } from '@/scenes/ocean/phosphorescence';
import { recollection } from '@/store/timeLens';
import { alongTunnel } from './infall';
import { groupFraming } from '@/scenes/ensemble';
import { distantLights } from './farObjects';
import { tidalLight } from './tidalLight';
import { lightEchoes } from './lightEchoes';
import { landingGlow, lampHandover } from './landingGlow';
import * as T from 'three';
import { sky, disposeScene, type Place } from './common';

// Rays are expressed in a plane containing the observer and the centre of the lens.
// At the angle where a ray meets the tilted disc, estimate its inverse radius. This lets
// the far side of the same orbit rise behind the shadow without tracing a volume per pixel.
const optics =
  nightSpectrum +
  landingGlow +
  `
uniform float dusk,inside;
uniform vec3 observer;
uniform vec2 reading;
uniform vec4 landing;
float dustLine(vec2 p){
  float d=evFbm2(p*vec2(1.2,4.3));
  float c=evFbm2(p*vec2(3.4,16.)+d*1.7);
  float v=smoothstep(.12,.85,.57*d+.52*c);
  return v*v;
}
vec3 discSpectrum(vec2 p, float radius, float angle,float secondary){
  float r=clamp(radius,.31,19.);
  float velocity=time*(.31*pow(1.6/r,1.5)+.016);
  float theta=angle+velocity;
  vec2 ring=vec2(cos(theta),sin(theta));
  float flux=evNoise3(vec3(ring*4.3,log(r)*35.));
  float clumps=evNoise3(vec3(ring*7.1,log(r)*97.+.51*flux));
  float filaments=evNoise2(vec2(log(r)*357.+2.1*flux+.72*ring.x,clumps*3.2));
  float broad=evNoise3(vec3(ring*1.3,r*5.1));
  float radiation=.20+.35*broad+.51*flux+.52*clumps*clumps+.27*filaments;
  float band=smoothstep(1.31,1.71,r)*pow(1.45/max(1.45,r),1.7)*(1.-smoothstep(5.,12.,r));
  float beam=.86-.47*p.x/max(1.6,r)+.13*ring.x;
  float white=clamp((.27+band*.94+flux*.21)*beam,0.,1.);
  float front=smoothstep(.0,.713,clumps*.347+flux*.56);
  vec3 silk=mix(vec3(.184,.273,.647),vec3(.612,.432,.871),broad);
  silk=mix(silk,vec3(.249,.731,1.),front*(.511+.37*ring.x));
  vec3 pearl=mix(silk,vec3(.886,.972,1.),white*white);
  float ember=smoothstep(.746,.948,clumps)*smoothstep(.54,.73,broad);
  pearl=mix(pearl,vec3(1.,.708,.654),.71*ember);
  return pearl*band*beam*radiation*(2.066+.471*secondary);
}
vec3 paintSky(vec3 d,vec2 uv){
  vec2 ray=d.xy/max(.12,-d.z);
  vec3 distanceLight=vec3(.002,.005,.016);
  if(inside>.0){
    float r=length(ray);
    vec2 cloud=ray*1.9+vec2(.04,.034)*cameraPosition.z;
    float fog=dustLine(cloud+evNoise2(ray*4.)*.411);
    distanceLight+=vec3(.047,.036,.136)*fog*(.32+.78*bell((r-.426)*2.91));
    distanceLight+=vec3(.013,.052,.084)*bell(length(ray+vec2(.137,.042))*3.42);
    distanceLight+=vec3(.63,.729,.941)*stars(ray,143.,.273);
    distanceLight*=.317+.683*smoothstep(.014,.269,r);
    if(landing.z>.001){
      // Start deep in the axial opening. Resolve into the two exact
      // bearings used by the return pass before it opens onto the pier.
      vec3 gaze=mat3(viewMatrix)*d;
      vec2 screen=gaze.xy*landing.xy/max(.01,-gaze.z);
      vec2 spot=.5+.5*mix(ray,screen,smoothstep(.0,.84,landing.z));
      vec2 ratio=vec2(landing.y/landing.x,1.);
      float power=firstLight*landing.z;
      vec2 opening=lampOffset(ratio.x)*(.27+.73*landing.z);
      distanceLight+=landing.w*homeLights(spot,ratio,vec2(.5)-opening,vec2(.5)+opening,power);
    }
    if(inside>=1.)return distanceLight;
  }
  vec3 forward=normalize(-observer);
  vec3 right=normalize(cross(forward,vec3(0.,1.,0.)));
  vec3 up=cross(right,forward);
  vec2 p=vec2(dot(d,right),dot(d,up))*length(observer)/max(.15,dot(d,forward));
  float roll=.167+.157*dusk+.018*sin(time*.065);
  p=mat2(cos(roll),-sin(roll),sin(roll),cos(roll))*p;
  float b=length(p),impact=max(.045,b);
  vec2 axis=p/impact;
  // As we fall through the shadow the approaching half of the disc
  // bends out below the eye. The rim is the last visible part of it.
  float fold=smoothstep(.0,.584,inside);
  float e=clamp(.126+observer.y*.027,.085,.24)+fold*.556;
  float sinPhi=e*inversesqrt(e*e+axis.y*axis.y);
  float cosPhi=clamp(-axis.y*sinPhi/e,-1.,1.);
  float bend=.19245*sq(1.-cosPhi)/(impact*impact);
  float radius=1./max(.008,sinPhi/impact+bend*(1.+.192/max(.91,impact)));
  float angle=atan(p.x*sinPhi,impact*cosPhi);
  float shadow=smoothstep(.994,1.021,b);
  float direct=p.y<0.?mix(1.,shadow,smoothstep(.26,.799,inside)):shadow;
  vec3 light=discSpectrum(p,radius,angle,0.)*direct;
  // A second thin image curves under the near side of the disc.
  float rim=b-1.;
  float second=1.24+8.9*abs(rim-.049)*(1.+.45*abs(axis.x));
  float under=smoothstep(-.01,.24,-axis.y);
  light+=discSpectrum(p,second,angle+3.14159,1.)*under*shadow*(.37+.43*under)*bell((rim-.121)*6.8);
  float boost=.69-.44*axis.x;
  float photon=(.67*bell(rim*99.)+.24*bell(rim*33.)+.17*bell((rim-.022)*24.))*boost;
  vec2 area=p*(1.-1.03/(impact*impact))*.23;
  float cloudy=dustLine(area+vec2(.37,-.41));
  float band=bell((area.y-.24-area.x*.28)*4.);
  vec3 field=mix(vec3(.002,.007,.023),vec3(.044,.07,.151),.619*cloudy);
  field+=vec3(.081,.137,.257)*cloudy*band;
  field+=vec3(.077,.041,.131)*dustLine(area-.67)*bell((area.y+.33)*3.5);
  float fine=stars(area,71.,.724)+stars(area,161.,.531)+stars(area,283.,.291);
  float colour=evHash21(floor(area*138.1)+.842);
  field+=stellarColor(colour)*fine;
  float silvery=stars(area+vec2(.63,-.513),93.,.81);
  field+=stellarColor(fract(colour+.327))*silvery*band;
  vec3 heat=mix(vec3(.13,.47,.926),vec3(.471,.256,.739),clamp(.43+.256*axis.x+.22*cloudy,0.,1.));
  float bloom=.33*bell((rim-.21)*1.75)+.097*bell((rim-.37)*.64);
  float lateral=abs(p.x);
  float glow=bell((p.y+.12)*3.1/(1.+lateral*.115))+.54*bell(p.y*1.19);
  bloom+=glow*.51*bell(lateral*.29);
  field=(field+heat*bloom*boost)*shadow;
  float front=bell((p.y+.29)*5.2)+.31*bell((p.y+.34)*2.9);
  vec3 col=light+field+heat*front*.16*bell(lateral*.42);
  if(reading.x>.001&&p.y<.0){
    // Rereading lights one short arc of the existing near-side disc.
    // Only a normalized page position is available, never a timestamp.
    vec2 plane=vec2(p.x,p.y/e);
    float along=atan(plane.x,-plane.y);
    float bearing=(reading.y-.5)*1.713;
    float sweep=along-bearing;
    float ring=length(plane)-1.914;
    float flame=bell(ring*11.)+.464*bell(ring*4.97);
    float tail=bell(sweep*2.77)*flame;
    vec2 focus=p-1.914*vec2(sin(bearing),-e*cos(bearing));
    float pin=bell(length(focus)*25.);
    float bloom=bell(length(focus)*7.);
    float warm=(.894*tail+.86*bloom)*reading.x;
    col=mix(col,vec3(1.61,.375,.055),min(.96,warm));
    col+=vec3(1.5,.96,.526)*reading.x*(pin*3.+.163*tail);
  }
  col+=vec3(.791,.927,1.)*photon;
  col+=vec3(.156,.841,1.)*bell((rim+.006)*249.)*.48;
  col+=vec3(.674,.418,1.)*bell((rim-.026)*141.)*.32;
  float edge=smoothstep(.814,1.012,b);
  col*=1.-smoothstep(.391,.86,inside)*(1.-edge);
  float gap=inside+inside*(1.-inside)*(.29-.875*edge);
  return mix(1.-exp(-col*1.19),distanceLight,gap);
}`;

export function archive(): Place {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(46, 1, 0.03, 450),
    time = { value: 0 };
  const turn = { value: 0 };
  const material = sky(scene, time, optics, turn);
  const observer = new T.Vector3(),
    inside = { value: 0 };
  material.uniforms.observer = { value: observer };
  material.uniforms.inside = inside;
  const copper = { value: new T.Vector2(0, 0.5) };
  const landing = { value: new T.Vector4() };
  material.uniforms.reading = copper;
  material.uniforms.landing = landing;
  const tide = tidalLight(scene, time, copper);
  const lens = new T.Object3D();
  scene.add(lens);
  const framing = groupFraming(1);
  const distanceMarks = distantLights(scene);
  const echoes = lightEchoes(scene, camera, time);
  let reading = 0,
    turnPage = 0.5;
  return {
    scene,
    camera,
    anchor: lens,
    targets: echoes.targets,
    update(f) {
      distanceMarks(f);
      const aspect = camera.aspect;
      const narrow = 1 - T.MathUtils.smoothstep(aspect, 0.55, 1.25);
      time.value = f.time;
      const page = recollection();
      const open = Number(page !== undefined);
      reading = f.reduced ? 0 : T.MathUtils.damp(reading, open, 4.72, f.dt);
      turnPage = f.reduced ? (page ?? 0.5) : T.MathUtils.damp(turnPage, page ?? 0.5, 4.71, f.dt);
      const flow = (turnPage - 0.5) * reading;
      const s = T.MathUtils.smootherstep;
      const w = f.walk;
      const exit = f.crossing === 'return' ? f.enter : 0;
      copper.value.set(open * (f.reduced ? 1 : reading) * (1 - s(exit, 0.0, 0.282)), turnPage);
      const gathered = framing(f);
      const near = s(w, 0, 0.384);
      const plunge = s(w, 0.176, 0.554);
      const beyond = s(w, 0.312, 0.526);
      inside.value = s(w, 0.326, 0.535);
      turn.value = near + 0.52 * flow + plunge * 0.928;
      const letterbox = T.MathUtils.smoothstep(aspect, 1.72, 2.18);
      const distance = 7.03 + Math.max(0, 1 / aspect - 0.95) * 2.76;
      const approach = 1 - T.MathUtils.lerp(0.49, 0.177, gathered) * near;
      const arrival = 2.9 * (f.enter - exit);
      const scale = 1 - 0.899 * plunge;
      observer.set(
        scale * (f.pan * 0.42 + flow * 0.771),
        scale * (0.16 + f.tilt * 0.21 + near * 1.57 + flow * 0.493) * (1 - 0.973 * plunge),
        scale * (distance * approach + arrival),
      );
      // Cross the plane of the disc and continue down its axis. Looking
      // back at the origin from here would invert the rest of the flight.
      const fall = alongTunnel(w, exit);
      const straight = s(fall, 12, 65);
      const off = flow * 0.78;
      const x =
        ((0.321 * Math.sin(0.248 * fall) + 0.204 * Math.sin(0.391 * fall)) * (1 - 0.81 * straight) +
          f.pan * 0.342 +
          off) *
        beyond;
      const y = (0.34 * Math.sin(0.269 * fall - 0.683) * (1 - 0.79 * straight) + f.tilt * 0.239) * beyond;
      camera.position.copy(observer);
      camera.position.x += x;
      camera.position.y += y;
      camera.position.z -= fall;
      const aimX = (-0.32 + f.pan * 0.11 - 0.891 * reading) * (1 - narrow) * (1 - 0.83 * near);
      const aimY = -0.21 - 0.65 * narrow - 0.23 * near - 0.43 * letterbox + f.tilt * 0.068 - 0.581 * reading * narrow;
      const eye = camera.position;
      const steer = (1 - beyond) / observer.z;
      camera.lookAt(
        eye.x +
          (scale * aimX - observer.x) * steer +
          (0.106 * Math.cos(0.187 * fall + 0.509) * (1 - 0.86 * straight) + 0.057 * f.pan - 0.168 * x) * beyond,
        eye.y +
          (scale * aimY - observer.y) * steer +
          (0.071 * Math.sin(0.218 * fall) * (1 - 0.78 * straight) + 0.052 * f.tilt - 0.179 * y) * beyond,
        eye.z - 1,
      );
      camera.rotateZ(beyond * (0.145 * Math.sin(0.159 * fall - 0.19) * (1 - 0.72 * straight) - 0.116 + 0.088 * flow));
      const fov = 46 + plunge * (23.1 + 6.31 * narrow) + 7.9 * s(w, 0.552, 1) - 18.1 * s(exit, 0.247, 0.964);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      echoes.frame(f);
      const projection = camera.projectionMatrix.elements;
      landing.value.set(
        projection[0],
        projection[5],
        s(w, 0.693, 0.994),
        1 - T.MathUtils.smoothstep(exit, 0, lampHandover),
      );
      tide(w, exit, camera, f.reduced ? 0 : f.dt);
    },
    dispose: () => disposeScene(scene),
  };
}
