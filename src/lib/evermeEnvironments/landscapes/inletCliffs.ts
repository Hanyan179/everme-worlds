// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, surfaceVS } from './common';
import { archZ, channelX, type InletTerrain } from './seaArch';
import { waveShape } from './waterline';

export const noonSky = `
vec3 paintSky(vec3 d,vec2 uv) {
  float h=max(.0,d.y);
  vec3 sun=normalize(vec3(.479,.523,-.881));
  float face=clamp(dot(sun,d),0.,1.);
  vec3 c=mix(vec3(.807,.928,.972),vec3(.324,.683,.887),smoothstep(.0,.331,h));
  c=mix(c,vec3(.076,.317,.637),smoothstep(.182,.932,h));
  vec2 at=vec2(atan(d.x,-d.z),d.y)*vec2(2.43,6.531);
  at.x+=time*.009;
  float shelf=evFbm2(at*1.06+2.64);
  float roll=evFbm2(at*4.236+2.31*shelf);
  float high=evFbm2(at*vec2(16.1,14.17)+1.13*roll);
  float crown=shelf+.302*(roll-.51)+.147*(high-.492)-h*.226;
  vec3 foam=mix(vec3(.58,.749,.826),vec3(1.,.996,.918),smoothstep(.42,.612,roll*.744+shelf*.307+.056*high));
  foam+=vec3(.183,.157,.102)*bell((crown-.549)*29.)*smoothstep(.41,.76,high);
  c=mix(c,foam,smoothstep(.494,.554,crown)*smoothstep(.0,.12,d.y));
  float gauze=evFbm2(d.xz/max(.061,h)*vec2(2.24,.56)+vec2(.0,time*.011));
  c=mix(c,vec3(.932,.979,1.),.51*smoothstep(.56,.799,gauze)*smoothstep(.187,.54,h));
  c+=vec3(.198,.142,.073)*pow(face,6.)+vec3(.287,.231,.172)*pow(face,54.);
  c+=vec3(.496,.383,.323)*pow(face,181.)+vec3(.91,.846,.717)*smoothstep(.99951,.99972,face);
  return c;
}`;

// The eroded ledges keep one mineral grain in world space. A projected
// height field supplies the light below undercuts and in the wet rock.
const cliffColor =
  gl +
  `
  uniform sampler2D limestone;
  varying vec3 P,N;
  void main(){
    float d=length(P-cameraPosition);
    vec3 sun=normalize(vec3(.431,1.,-.579));
    vec3 eye=normalize(cameraPosition-P);
    vec2 uv=(P.xz+vec2(25.,29.))/44.;
    vec2 shaft=uv-vec2(.431,-.579)*P.y/44.;
    float ridge=texture2D(limestone,clamp(shaft,.002,.998)).g*19.4656-.3;
    float top=texture2D(limestone,uv).r*19.4656-.3;
    float occlusion=1.-smoothstep(.131,.853,ridge-P.y);
    float sheltered=smoothstep(.15,3.86,top-P.y);
    float high=evFbm3(P*vec3(.527,.711,.491));
    float layer=P.y+.16*P.x-.043*P.z+.527*high;
    vec2 fold=vec2(.86*P.x+.71*P.z,layer);
    float bands=evFbm2(fold*vec2(.661,5.351)+.41*high);
    float grey=evFbm3(P*3.478+.616*bands);
    float holes=evNoise3(P*14.9+.591*grey);
    float speck=evNoise2(97.*fold);
    float strata=.244*bands+.578*high+.218*grey;
    float pit=(1.-smoothstep(.214,.468,holes*.418+grey*.643))*.541;
    vec3 n=normalize(N);
    if(dot(n,eye)<.0)n=-n;
    float grainSlope=(bands-.49)*.57+(grey-.469)*.733;
    vec3 face=normalize(n+vec3(.33*grainSlope,grainSlope,.23*(holes-.53)));
    float diffuse=max(0.,dot(sun,face))*occlusion;
    float leach=smoothstep(.347,.726,strata+.117*(holes-.511));
    vec3 bed=mix(vec3(.196,.218,.229),vec3(.922,.854,.712),leach);
    bed=mix(bed,vec3(.729,.414,.213),.406*smoothstep(.58,.827,high+.274*(bands-.486)));
    bed*=.591+.423*grey+.338*bands+.123*speck-pit;
    float lichen=smoothstep(.243,.67,n.y+.58*(grey-.52)+.86*(strata-.473))*smoothstep(1.357,3.144,P.y);
    bed=mix(bed,mix(vec3(.052,.151,.065),vec3(.314,.427,.132),grey)*(.43+.917*holes),.941*lichen);
    float wet=1.-smoothstep(.136,.874,P.y-.24*grey+.081*bands);
    float overhang=1.-smoothstep(-.61,.51,face.y);
    vec3 ambience=mix(vec3(.721,.783,.861),vec3(.216,.338,.436),sheltered);
    float rim=smoothstep(.092,.863,.663*n.y+.817*n.x+.35*(grey-.371));
    ambience+=vec3(.614,.542,.335)*rim*(1.-sheltered);
    ambience*=.663+.328*max(.0,n.y);
    vec3 c=bed*(ambience+vec3(1.21,1.078,.829)*diffuse);
    float sunbeam=pow(max(.0,dot(reflect(-sun,face),eye)),19.)*occlusion;
    c+=vec3(.276,.241,.16)*sunbeam;
    c*=1.-.551*wet;
    // The neck of the arch is lit from below by the broken reflections.
    vec2 q=fold*vec2(1.079,1.869)+.32*vec2(time,-time);
    float glints=evNoise2(q*3.7+2.7*evNoise2(q*1.71-time*.56));
    float caustic=bell((glints-.421)*15.);
    float waterLight=(.387+.386*overhang+.282*sheltered)*exp(-.19*max(0.,P.y));
    c+=vec3(.006,.353,.339)*waterLight*(.493+caustic*.472+.294*grey);
    c+=vec3(.188,.311,.272)*bell((P.y-.037-.033*glints)*29.);
    c=mix(c,vec3(.498,.724,.817),haze(d,.0094));
    gl_FragColor=vec4(c+grain()*.025,1.);
  }`;

function seaStacks(scene: T.Scene, time: T.IUniform<number>, stacks: InletTerrain['stacks']) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(stacks.positions, 3));
  g.setAttribute('normal', new T.BufferAttribute(stacks.normals, 3));
  g.setIndex(new T.BufferAttribute(stacks.faces, 1));
  const mat = new T.ShaderMaterial({
    uniforms: { time },
    side: T.DoubleSide,
    vertexShader: surfaceVS,
    fragmentShader:
      gl +
      `
    varying vec3 P,N;
    void main(){
      vec3 n=normalize(N);
      float k=evFbm3(P*vec3(1.394,.224,1.178));
      float grains=evFbm3(P*vec3(2.67,2.87,3.1)+k);
      float crust=evNoise3(P*vec3(16.4,6.3,19.767));
      float slope=clamp(n.y+.854*grains-.531,0.,1.);
      float angle=dot(n,normalize(vec3(.717,.568,.176)));
      float light=smoothstep(-.184,.848,angle+.91*(k-.511)+.392*(crust-.521));
      vec3 rock=mix(vec3(.144,.147,.156),vec3(.877,.759,.546),smoothstep(.286,.735,k));
      rock*=.59+.54*grains+.277*crust;
      vec3 leaf=mix(vec3(.018,.119,.053),vec3(.347,.552,.081),.463*crust+.27*k+.247*grains);
      float foliage=smoothstep(.243,.49,slope+.38*smoothstep(3.,12.,P.y)-.139+.337*crust);
      vec3 col=mix(rock,leaf,foliage);
      col*=mix(vec3(.421,.497,.523),vec3(1.35,1.231,.986),light);
      float wet=1.-smoothstep(.21,.94,P.y+.336*(crust-.6));
      col*=1.-.482*wet;
      col+=vec3(.007,.191,.184)*exp(-.513*abs(P.y))*(.474+.476*crust);
      float d=length(P-cameraPosition);
      float air=haze(d,.0148);
      vec3 fog=mix(vec3(.233,.521,.645),vec3(.779,.894,.934),smoothstep(26.,142.,d));
      col=mix(col,fog,air*.94);
      col+=vec3(.297,.498,.511)*bell((P.y-.047)*3.54)*(.29+.451*grains)*(1.-air);
      gl_FragColor=vec4(col+.012*grain(),1.);
    }`,
  });
  scene.add(new T.Mesh(g, mat));
}

// Crossed sprays of leaves and low shrubs are attached to upward-facing
// vertices only. Light filters through the untrimmed tips as the boat turns.
export function vegetation(scene: T.Object3D, time: T.IUniform<number>, spots: Float32Array, evening = false) {
  const g = new T.InstancedBufferGeometry();
  const sheets: number[] = [],
    uv: number[] = [];
  for (let j = 0; j < 3; j++) {
    const a = (Math.PI * j) / 3,
      u = Math.cos(a),
      v = Math.sin(a);
    for (const [x, y] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 0],
      [1, 1],
      [-1, 1],
    ]) {
      sheets.push(x * u, y, x * v);
      uv.push(x, y);
    }
  }
  const data = new T.InstancedInterleavedBuffer(spots, 6);
  g.setAttribute('position', new T.Float32BufferAttribute(sheets, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('root', new T.InterleavedBufferAttribute(data, 3, 0));
  g.setAttribute('shape', new T.InterleavedBufferAttribute(data, 3, 3));
  g.instanceCount = spots.length / 6;
  const mat = new T.ShaderMaterial({
    uniforms: { time },
    side: T.DoubleSide,
    vertexShader: `attribute vec3 root,shape;uniform float time;
    varying vec2 st;varying vec3 info;varying float fog;
    void main(){
     st=uv;info=shape;
     float a=shape.z*6.283;
     vec3 p=position*vec3(.812,1.184,.812)*shape.x;
     p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
     p.x+=.059*position.y*sin(time*1.478+7.25*root.x);
     p.y-=.26*shape.x;
     vec4 eye=modelViewMatrix*vec4(root+p,1.);
     fog=1.-exp(-.0141*max(.0,length(eye.xyz)-4.));
     gl_Position=projectionMatrix*eye;
    }`,
    fragmentShader:
      gl +
      `
     varying vec2 st;varying vec3 info;varying float fog;
     void main(){
        float lo=evNoise2(st*6.+info.z*36.);
        float leaf=evNoise2(st*31.16+2.13*lo);
        float r=length(vec2(st.x,st.y*1.72-.76));
        if(r>.521+.347*lo+.204*leaf)discard;
        vec3 c=mix(vec3(.019,.111,.047),vec3(.521,.621,.123),pow(max(.0,st.y),2.)*info.y);
        c+=vec3(.022,.054,.02)*lo+.046*leaf;
        c*=.32+.87*st.y+.237*leaf;
        c=mix(c,vec3(.275,.536,.639),fog*.892);
        ${evening ? 'c=pow(c*vec3(.82,.57,.53),vec3(2.04))+.005;' : ''}
        gl_FragColor=vec4(c,1.);
     }`,
  });
  const shrubs = new T.Mesh(g, mat);
  shrubs.frustumCulled = false;
  scene.add(shrubs);
}
// Collect water on the lowest lip of each wet ledge. Leave the centre
// clear for the mast. Both the drop and its ring use this same vertex.
function archDrops(scene: T.Scene, time: T.IUniform<number>, land: InletTerrain) {
  const lowest = new Map<number, number>();
  const { positions: p, normals: n } = land;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i] - channelX,
      z = p[i + 2] - archZ;
    if (
      Math.abs(x) < 1.373 ||
      Math.abs(x) > 3.837 ||
      Math.abs(z) > 2.57 ||
      p[i + 1] < 4 ||
      p[i + 1] > 10 ||
      n[i + 1] > -0.64
    )
      continue;
    const slot = Math.floor(x / 0.519) * 10 + Math.floor(z / 1.594);
    const old = lowest.get(slot);
    if (old === undefined || p[i + 1] < p[old + 1]) lowest.set(slot, i);
  }
  if (!lowest.size) return;
  const anchors = new T.InstancedBufferAttribute(new Float32Array(lowest.size * 4), 4);
  let i = 0;
  for (const at of lowest.values()) {
    anchors.setXYZW(i, p[at], p[at + 1], p[at + 2], (i * 0.618033989 + 0.31) % 1);
    i++;
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1], 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  geometry.setAttribute('ledge', anchors);
  geometry.instanceCount = lowest.size;
  const drops = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { time },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader:
        waveShape +
        `
      attribute vec4 ledge;uniform float time;
      varying vec2 st;varying float ring,amount;
      void main(){
        st=position.xy;ring=position.z;
        float distance=length(cameraPosition.xz-ledge.xz);
        float surface=.353*(1.-smoothstep(2.048,7.2,distance))*waveHeight(ledge.xz,time);
        float hit=sqrt((ledge.y-surface)/4.905);
        float t=mod(time+17.388*ledge.w,hit+1.133+1.637*ledge.w);
        float age=t-hit;
        vec3 site=ledge.xyz;
        amount=smoothstep(.713,2.,distance)*(1.-smoothstep(11.,23.,distance));
        if(ring>.5){
          float radius=.023+.663*clamp(age,.0,.811);
          site.xz+=st*radius;
          site.y=.018+.353*(1.-smoothstep(2.048,7.2,distance))*waveHeight(site.xz,time);
          amount*=smoothstep(-.013,.063,age)*(1.-smoothstep(.079,.81,age));
        }else{
          vec3 right=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);
          site+=right*st.x*max(.015,.0033*distance);
          site.y+=st.y*(.018+.059*t)-4.905*t*t;
          amount*=(1.-smoothstep(-.043,.002,age))*(.52+.43*ledge.w);
        }
        gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
      }`,
      fragmentShader: `varying vec2 st;varying float ring,amount;
      void main(){
        float d=length(st);
        float width=max(fwidth(d)*.64,.028);
        float crest=1.-smoothstep(.0,width,abs(d-.768));
        float lip=1.-smoothstep(.0,width,abs(d-.47));
        float shine=exp(-6.81*d*d)+.42*exp(-47.*dot(st-vec2(-.19,.12),st-vec2(-.19,.12)));
        float highlight=mix(shine,(crest+.385*lip)*min(1.,.064/width),ring);
        gl_FragColor=vec4(.711,.941,1.131,amount*highlight);
      }`,
    }),
  );
  drops.name = 'arch-runoff';
  drops.layers.set(1);
  geometry.boundingSphere = new T.Sphere(new T.Vector3(channelX, 4.8, archZ), 7.3);
  drops.renderOrder = 4;
  scene.add(drops);
}

export function inletCliffs(scene: T.Scene, time: T.IUniform<number>, land: InletTerrain) {
  const map = new T.DataTexture(land.atlas, 256, 256);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  const cliff = new T.BufferGeometry();
  cliff.setAttribute('position', new T.BufferAttribute(land.positions, 3));
  cliff.setAttribute('normal', new T.BufferAttribute(land.normals, 3));
  cliff.setIndex(new T.BufferAttribute(land.faces, 1));
  const material = new T.ShaderMaterial({
    uniforms: { time, limestone: { value: map } },
    vertexShader: surfaceVS,
    fragmentShader: cliffColor,
    side: T.DoubleSide,
  });
  material.addEventListener('dispose', () => map.dispose());
  const wall = new T.Mesh(cliff, material);
  wall.name = 'sea-arch';
  scene.add(wall);
  archDrops(scene, time, land);
  vegetation(scene, time, land.leaves);
  seaStacks(scene, time, land.stacks);
  return map;
}
