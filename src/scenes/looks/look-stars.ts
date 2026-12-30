// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { distantLayer } from '../distance';
import { createEnsemble, disposeScene, type SceneView } from '../scene';

// An upward view from the headland. The sun behind the clouds is gone,
// the sea is still there below. There are no inferred links between people.
const dust = `
 float hash(vec2 p){
   vec3 a=fract(p.xyx*vec3(.1031,.1117,.1198)); a+=dot(a,a.zxy+31.32);
   return fract((a.y+a.z)*a.x);
 }
 float paint(vec2 p){
   vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
   return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
 }
 float silk(vec2 p){
   float sum=0.; float a=.519;
   for(int k=0;k<6;k++){
     sum+=paint(p)*a; p=mat2(1.631,1.247,-1.247,1.631)*p+9.67;a*=.493;
   }
   return sum;
 }
 float bell(float n){return exp(-n*n);}
 vec3 space(vec2 p,float time){
   float w=silk(p*vec2(2.451,4.327)+.00214*time);
   float a=silk(p*vec2(3.214,6.44)+vec2(w*.744,.436*w));
   float v=p.y-.441*p.x+.104*sin(p.x*3.17)+.182*(w-.51);
   float b=silk(vec2(12.47*p.x,17.93*v)+2.25*w);
   float edge=p.y+.531*p.x-.311+.292*(a-.54);
   float shadow=silk(vec2(19.61*p.x,53.44*v)-.64*b);
   float band=bell(v*3.226)*(.237+.836*w);
   float tear=bell((v-.063+.12*(a-.5))*13.);
   float veil=bell(edge*6.81)*a*b;
   float cloud=pow(max(0.,.441*w+.417*a+.142*b),2.);
   float smoke=pow(.674*shadow+.326*b,3.);
   vec3 ink=vec3(.0021,.0037,.0131)+vec3(.007,.017,.053)*w*w;
   vec3 light=mix(vec3(.038,.117,.246),vec3(.286,.063,.191),smoothstep(.24,.77,a));
   vec3 gold=vec3(.714,.283,.104);
   ink+=light*band*cloud*1.081+veil*vec3(.089,.031,.057);
   ink+=bell((v-.034)*9.169)*smoke*vec3(.377,.553,.821)*(.211+.88*a);
   ink+=gold*pow(b,3.6)*bell(v*15.)*a;
   ink*=1.-.811*tear*smoothstep(.314,.692,shadow);
   float filament=bell((v+.064-.107*b)*34.65)*(.146+.58*smoke);
   // A luminous arm of interstellar dust, with a cooler far edge.
   // The dark rift crosses the warm core. Point stars carry the parallax.
   float channel=v+.029*(a-.43)-.035*sin(5.4*p.x+1.7*w);
   float lane=bell((channel+.071)*8.46);
   float silkLight=bell(channel*6.31)*(.361+.749*w);
   float hole=bell((channel-.063+.048*(b-.5))*23.);
   float strand=paint(p*vec2(157.,243.)+2.11*shadow);
   float grit=.64*shadow+.36*strand;
   float core=bell((p.x+.026)*2.16)*silkLight;
   vec3 lilac=mix(vec3(.078,.177,.338),vec3(.316,.234,.374),grit);
   vec3 pearl=mix(vec3(.576,.245,.123),vec3(.881,.788,.786),b*b);
   ink+=lilac*lane*(.361+.682*cloud)*grit;
   ink+=pearl*core*pow(max(.0,grit-.118),2.)*(.84+1.167*smoke);
   ink+=vec3(.377,.529,.817)*silkLight*pow(max(.0,b),3.)*(.457+.54*strand);
   ink*=1.-.71*hole*smoothstep(.231,.744,1.-b);
   ink+=vec3(.319,.168,.124)*filament*cloud;
   return ink;
 }
`;
function aster(scene: T.Scene, uniforms: Record<string, T.IUniform>) {
  const dome = new T.Mesh(
    new T.SphereGeometry(86, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec3 ray;void main(){
     ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
   }`,
      fragmentShader:
        dust +
        `uniform float time,walk,flash,azimuth;
    uniform vec2 touched;
    uniform vec3 glint;
    varying vec3 ray;
    void main(){
      vec3 d=normalize(ray);
      vec2 uv=vec2(atan(d.x,-d.z),asin(clamp(d.y,-.999,.999)));
      vec2 q=uv-vec2(-.081,.568);
      vec3 sky=space(q,time);
      float horizon=.022+.037*silk(vec2(2.31*uv.x,0.))+ .012*paint(vec2(uv.x*24.,1.4));
      float sea=.001;
      float coast=1.-smoothstep(horizon,horizon+.001,uv.y);
      float hut=hash(floor(vec2(uv.x*317.,uv.y*674.)));
      float lamp=smoothstep(.947,.999,hut)*bell((uv.y-.014)*144.)*smoothstep(.21,.58,paint(vec2(uv.x*8.,0.)));
      sky+=vec3(.077,.119,.176)*exp(-abs(uv.y-.023)*9.3);
      sky+=vec3(.317,.133,.116)*bell((uv.y-.029)*21.)*exp(-abs(uv.x+.47)*4.611);
      sky=mix(sky,vec3(.002,.006,.021)+lamp*vec3(1.34,.713,.322),coast);
      // Small broken reflections on the water still point to the lights
      // at the terrace while the eye tilts up through the last cloud.
      float salt=paint(vec2(uv.x*96.,uv.y*437.+.553*time));
      float shimmer=paint(vec2(uv.x*156.+3.*salt,uv.y*737.-.743*time));
      vec3 bay=vec3(.009,.022,.062)+vec3(.064,.068,.117)*salt*salt;
      bay+=vec3(.932,.537,.273)*pow(salt,3.6)*(.437+.953*shimmer)*exp(-7.*abs(uv.x+.47));
      bay+=vec3(.263,.377,.571)*bell((uv.x-.206)*8.56)*pow(shimmer,3.3);
      bay+=glint*bell((uv.x-azimuth+.026*(salt-.5))*19.)*pow(shimmer,3.4);
      if(flash>.001){
        float t=1.-flash;
        vec2 p=uv-touched;
        float wake=sin(t*3.14159);
        if(touched.y<.0){
          float ring=length(p*vec2(.59,1.62))-.21*t;
          bay+=vec3(.611,.807,.996)*wake*bell(ring*216.)*shimmer;
        }else{
          vec2 path=normalize(vec2(touched.x>.0?-1.:1.,-.47));
          float ahead=dot(p,path);
          float across=dot(p,vec2(-path.y,path.x));
          float head=.427*t;
          float offset=ahead-head;
          float tail=exp(-abs(offset)*13.)*smoothstep(-.014,.027,ahead)*(1.-smoothstep(-.002,.003,offset));
          float line=bell(423.*across)+.237*bell(81.*across);
          float light=bell(length(vec2(across,offset))*121.);
          vec3 trail=vec3(.683,.851,1.)*(tail*line+light*1.872);
          sky+=trail*(1.-coast)*wake;
          bay+=vec3(.44,.588,.852)*wake*bell((uv.x-touched.x-head*path.x)*21.)*pow(salt,2.7);
        }
      }
      sky=mix(sky,bay,1.-smoothstep(sea,sea+.001,uv.y));
      gl_FragColor=vec4(sky,1.);
    }`,
    }),
  );
  dome.renderOrder = -3;
  scene.add(dome);
  let seed = 689;
  const r = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pos: number[] = [],
    props: number[] = [];
  for (let i = 0; i < 41682; i++) {
    const x = (r() - 0.5) * 2.88;
    const lane = 0.568 + 0.441 * (x + 0.081) - 0.104 * Math.sin((x + 0.081) * 3.17);
    const width = i % 3 ? 0.196 : 0.069;
    const y = i < 11200 ? r() * 1.667 : lane + (r() + r() + r() - 1.5) * width + 0.032 * Math.sin(9 * x);
    if (y < 0.073 || y > 1.476) continue;
    const d = 13 + 64 * r();
    pos.push(Math.sin(x) * Math.cos(y) * d, Math.sin(y) * d, -Math.cos(y) * Math.cos(x) * d);
    const k = r();
    props.push(k * k * k, r(), r() * 73.2);
  }
  const stars = new T.BufferGeometry();
  stars.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  stars.setAttribute('tint', new T.Float32BufferAttribute(props, 3));
  scene.add(
    new T.Points(
      stars,
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        vertexShader: `attribute vec3 tint;uniform float time,pixels;varying vec3 tone;varying float extent;
     void main(){
       float giant=pow(tint.x,49.);
       float flicker=.843+.157*sin(time*(.672+.47*tint.y)+tint.z);
       float milky=cos(position.x*.38+position.y*.47+sin(.154*position.z));
       float amp=flicker*(.198+.684*tint.x+.173*milky+giant*.641);
       tone=mix(vec3(.464,.663,1.01),vec3(1.,.726,.576),smoothstep(.212,.77,tint.y))*amp;
       extent=giant;
       gl_PointSize=clamp(pixels*(1.317+2.287*tint.x+giant*8.64),1.,19.);
       gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
     }`,
        fragmentShader: `varying vec3 tone;varying float extent;void main(){
     vec2 p=gl_PointCoord-.5;float d=dot(p,p);
     gl_FragColor=vec4(tone,exp(-d*(15.+83.*extent))+.139*exp(-d*16.));
   }`,
      }),
    ),
  );
}

const spectrum = [
  new T.Color(1.51, 0.684, 0.332),
  new T.Color(0.386, 0.716, 1.441),
  new T.Color(1.29, 0.649, 0.749),
  new T.Color(0.443, 0.999, 0.834),
  new T.Color(0.883, 0.671, 1.31),
];
function northLight(parent: T.Group) {
  const anchor = new T.Group();
  parent.add(anchor);
  const touch = { value: 0 },
    hue = { value: spectrum[0] };
  const time = { value: 0 };
  const light = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: { time, touch, hue },
      depthWrite: false,
      blending: T.AdditiveBlending,
      transparent: true,
      vertexShader: `varying vec2 p;void main(){
    p=position.xy;
    vec4 q=modelViewMatrix*vec4(0.,0.,0.,1.);
    q.xy+=position.xy*length(modelMatrix[0].xyz);
    gl_Position=projectionMatrix*q;
  }`,
      fragmentShader:
        dust +
        `varying vec2 p;uniform float time,touch;uniform vec3 hue;
   void main(){
    float r=length(p);
    float a=atan(p.y,p.x+.0001);
    float ice=silk(vec2(a*8.61+time*.035,r*5.74));
    float ray=exp(-abs(p.x)*185.-abs(p.y)*7.6)+exp(-abs(p.y)*182.-abs(p.x)*5.2);
    float gleam=pow(.5+.5*cos(a*6.+time*.017),31.)*exp(-r*13.);
    float ring=bell((r-.193-.116*touch)*142.);
    float shell=bell((r-.314-.041*sin(a*4.3+time*.3))*5.57)*ice*ice;
    vec3 col=hue*(.526*ray+.42*gleam+1.33*exp(-r*18.)+.218*exp(-r*6.3));
    col+=hue*shell*(.091+.238*touch);
    col+=hue*.173*ring*(.381+.619*cos(a*2.71+time*.633))*(.33+.784*touch);
    col+=vec3(1.616,1.371,1.112)*exp(-r*r*1688.);
    // A point resolves into a luminous surface and granular corona.
    // Light spreads through the dust without joining unrelated stars.
    if(touch>.01&&r<.57){
      float radius=.036+.101*touch;
      float altitude=r-radius;
      float disc=1.-smoothstep(-.003,.003,altitude);
      float depth=sqrt(max(.0,1.-r*r/(radius*radius)));
      vec2 longitude=vec2(cos(a),sin(a));
      vec2 stream=longitude*(9.3-2.6*r)+.216*time;
      float wind=paint(stream+3.*ice);
      float plume=paint(3.74*stream+wind*3.);
      float fire=exp(-max(.0,altitude)*(13.6+17.*wind));
      float crest=altitude-(.14+.064*wind)*plume*plume;
      float loop=bell(crest*167.)*bell((plume-.62)*4.3);
      vec2 cell=p*97.+vec2(.36*time,.693*depth);
      float granule=paint(cell)+.43*paint(2.9*cell+.14*time);
      vec3 face=mix(hue,vec3(1.18,1.071,.983),.254+.337*depth);
      face*=.511+.392*depth+.248*granule;
      col=mix(col,face,touch*disc);
      col+=touch*hue*(1.-disc)*(.397*loop+fire*(.327+.73*plume+.419*wind));
      col+=touch*vec3(1.,.962,.812)*.366*bell(altitude*71.);
    }
    gl_FragColor=vec4(col,1.-smoothstep(.84,1.,r));
   }`,
    }),
  );
  anchor.add(light);
  return { anchor, touch, time, hue };
}
export default function createScene(): SceneView {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(52, 1, 0.042, 154);
  const sky = {
    time: { value: 0 },
    walk: { value: 0 },
    flash: { value: 0 },
    pixels: { value: 1 },
    touched: { value: new T.Vector2() },
    azimuth: { value: 0 },
    glint: { value: new T.Color(0) },
  };
  aster(scene, sky);
  const cast = createEnsemble(scene, camera, 5, northLight, false);
  // Other visible records remain on the far arm of the sky. They are
  // independent lights. Proximity makes no claim about relationships.
  const beyond = distantLayer(
    scene,
    `
    float lon=(s.x-.5)*1.914;
    float lat=.572+.364*lon+.396*(s.y-.5);
    float d=9.72+17.331*s.z;
    point=vec3(sin(lon)*cos(lat),sin(lat),-cos(lon)*cos(lat))*d;
    size=.189+.278*s.z;
    tone=mix(vec3(.747,.858,1.),vec3(1.,.786,.553),s.y);
    light=.769+.187*cos(time*1.14+phase);
  `,
    `
    alpha=.81*alpha+.143*exp(-2.27*r*r);
  `,
  );
  const aim = new T.Vector3(),
    reflection = new T.Vector3();
  // Stars are viewed through the same central cone as the horizon.
  // Roll the head slowly while looking up, keeping their order stable.
  const spots = [
    [-0.498, 0.093],
    [-0.216, -0.159],
    [0.036, 0.017],
    [0.34, 0.229],
    [0.59, -0.079],
  ];
  const portrait = [
    [-0.464, 0.137],
    [0.422, 0.009],
    [-0.215, -0.168],
  ];
  const gaze = new T.Quaternion();
  return {
    scene,
    camera,
    targets: cast.targets,
    press(pointer) {
      aim.set(pointer.x, pointer.y, 0).unproject(camera).sub(camera.position).normalize();
      sky.touched.value.set(Math.atan2(aim.x, -aim.z), Math.asin(aim.y));
      sky.flash.value = 1;
    },
    update(f) {
      const w = T.MathUtils.smootherstep(f.walk, 0, 1),
        aspect = camera.aspect;
      const small = aspect < 0.93;
      const time = f.time;
      sky.time.value = time;
      sky.walk.value = w;
      sky.pixels.value = T.MathUtils.clamp((f.viewportHeight ?? 900) / 786, 0.77, 1.65);
      sky.flash.value = f.reduced ? 0 : Math.max(0, sky.flash.value - f.dt * 0.626);
      sky.glint.value.setScalar(0);
      let brightest = 0;
      const away = T.MathUtils.smootherstep(f.enter, 0, 1);
      const tilt = f.crossing === 'stargaze' ? -0.157 : 0.174;
      const pitch = 0.337 + 0.468 * w + 0.039 * f.tilt + tilt * away;
      const direction = 0.218 * w - 0.137 + f.pan * 0.071;
      camera.position.set(0.22 * f.pan, 0.041 * f.tilt, -w * 0.54);
      camera.rotation.set(pitch, -direction, 0.147 * w, 'YXZ');
      gaze.copy(camera.quaternion);
      cast.frame(
        f,
        (actor, m) => {
          const preset = small ? portrait : spots;
          const [a, b] =
            m.count === 1
              ? [0.04, 0.012]
              : m.count === 2
                ? [
                    [0.321, 0.093],
                    [-0.328, -0.049],
                  ][m.slot]
                : (preset[m.slot] ?? spots[m.slot]);
          const point = m.layout(a, b, 5.49 + 0.76 * Math.sin(m.slot * 6.741), m.count === 1 ? 1.189 : 0.862);
          const depth = point.z;
          const tangent = 0.489 * depth;
          const energy = T.MathUtils.smoothstep(m.presence, 0, 1);
          const turn = point.x * 0.141 * Math.sin(w * 3.13);
          actor.anchor.position.set(
            (point.x + 0.174 * (1 - energy) * m.direction) * tangent * Math.min(aspect, 1.581),
            (2 * point.y + turn + 0.117 - 0.236 * w) * tangent,
            -depth,
          );
          actor.anchor.position.applyQuaternion(gaze).add(camera.position);
          actor.time.value = time + m.ordinal;
          actor.hue.value = spectrum[m.ordinal % spectrum.length];
          actor.touch.value = Math.min(1, 0.47 * m.hover + m.focus);
          const glow = energy * actor.touch.value;
          if (glow > brightest) {
            brightest = glow;
            reflection.copy(actor.anchor.position);
            sky.glint.value.copy(actor.hue.value).multiplyScalar(glow * 2.41);
          }
          const size =
            point.w *
            (0.872 + 0.191 * Math.cos(time * 0.723 + m.ordinal * 11.32)) *
            (1 + 0.38 * m.hover + 0.147 * m.focus) *
            Math.min(1, aspect * 1.384);
          actor.anchor.scale.setScalar(Math.max(0.001, size * energy));
          return 0.186 * size;
        },
        (goal, p, a) => {
          aim.set(0, 0.133, Math.max(1.364, 2.941 * a.anchor.scale.x)).applyQuaternion(gaze);
          goal.eye.copy(p).add(aim);
          goal.aim.copy(p);
        },
      );
      // The reading lens moves after the actors. Reflect from its final
      // bearing, otherwise the highlight stays behind at the old azimuth.
      if (brightest) {
        reflection.sub(camera.position);
        sky.azimuth.value = Math.atan2(reflection.x, -reflection.z);
      }
      beyond(f);
    },
    dispose() {
      disposeScene(scene);
    },
  };
}
