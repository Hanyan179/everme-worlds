// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { colonies, seaGarden } from './colonies';
import { carveLimestone, reefWall } from './limestone';

// The arch now opens into a sunlit garden before the drop. The old
// seaward edge stays put, as do the whale, fish and the return route.
export const shelfRun = 7.29;
const garden = 13.6;
const chartHeight = 26 + garden;
export function gardenRun(distance: number) {
  // Constant forward swim, rounded into the original offshore track.
  const k = T.MathUtils.clamp((distance - 0.245) / 0.17, 0, 1);
  const remaining = distance < 0.245 ? 0.33 - distance : 0.085 * (1 - k) ** 3 * (1 + k);
  return (garden * remaining) / 0.33;
}

const { smootherstep: ease } = T.MathUtils;

export function shelfHeight(x: number, z: number) {
  // A gentle sand bar on the far side of the roof. The lower cliff only
  // starts once the ray has cleared the garden.
  const bed = z - garden * ease(z, 8.68, 28.1);
  return (
    -5.27 -
    0.132 * (15 - bed) +
    0.487 * Math.exp(-(((bed - 8.22) / 1.94) ** 2)) -
    1.68 * ease(14 - bed, 0, 7) -
    14 * ease(8.38 - z, 0, 6) +
    0.072 * Math.sin(0.92 * x + 0.38 * z) +
    0.089 * Math.cos(1.13 * z - 0.37 * x) +
    0.158 * Math.abs(x) +
    0.41 * ease(Math.abs(x), 1.1, 3.3)
  );
}

type Vec = [number, number, number];

// Batch the reef. Rock, sand, encrusting shelves and flexible fronds share
// a world-space light field; no underwater scenery needs an external texture.
function limestone() {
  let state = 52731;
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const centered = () => rand() - 0.5;
  const pos: number[] = [],
    index: number[] = [],
    detail: number[] = [];
  const vertex = (x: number, y: number, z: number, kind: number, seed: number, lift: number) => {
    pos.push(x, y, z);
    detail.push(kind, seed, lift);
  };
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, c, d, a);
  const columns = 71,
    rows = 138;
  for (let i = 0; i <= rows; i++) {
    const z = 16.9 + garden - ((18.3 + garden) * i) / rows;
    for (let j = 0; j <= columns; j++) {
      const x = (j / columns - 0.5) * 20.7;
      const n = pos.length / 3;
      vertex(x, shelfHeight(x, z) + 0.031 * centered(), z, 0, 0.5, 0);
      if (i && j) quad(n - columns - 2, n - columns - 1, n, n - 1);
    }
  }
  const boulder = (center: Vec, span: Vec, kind: 1 | 2, n: number, seed = rand()) => {
    const [cx, cy, cz] = center,
      [rx, ry, rz] = span;
    const base = pos.length / 3;
    const rows = Math.ceil(n * 0.61);
    const warp = kind === 1 ? 0.378 : 0.27;
    const exponent = kind === 1 ? 0.788 : 0.86;
    const signed = (a: number) => Math.sign(a) * Math.pow(Math.abs(a), exponent);
    const slip = centered() * 0.61;
    const seam = centered() * 0.257;
    for (let j = 0; j <= rows; j++) {
      const h = (j / rows - 0.5) * Math.PI;
      const v = signed(Math.sin(h));
      const r = Math.cos(h);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 2 * Math.PI;
        const x = signed(r * Math.cos(a)),
          z = signed(r * Math.sin(a));
        const ledge =
          0.5 * Math.sin(5.1 * x + 3.1 * v + 4.3 * z + 21 * seed) +
          0.25 * Math.cos(9.64 * z - 9.32 * v + 32 * seed + 5.12 * x) +
          0.21 * Math.sin(17.8 * v + 2.13 * x + 11.2 * z) +
          0.18 * centered();
        const k = 1 + warp * ledge;
        vertex(
          cx + rx * (k * x + v * slip),
          cy + ry * (k * v + seam * x) + seam * rz * z * 0.36,
          cz + rz * (k * z - 0.115 * v),
          kind,
          seed,
          v,
        );
        if (j) {
          const a = base + n * j + i,
            b = base + n * j + ((i + 1) % n);
          quad(a - n, a, b, b - n);
        }
      }
    }
  };
  const portal = pos.length;
  reefWall(pos, index, detail);
  for (let i = portal + 2; i < pos.length; i += 3) pos[i] += garden;

  // Two staggered, broken ledges. Low caps catch the moving sunlight.
  // The central lane is kept clear down to the fan coral.
  for (const side of [-1, 1]) {
    carveLimestone(
      pos,
      index,
      { spacing: 0.164, origin: [side < 0 ? -10.6 : 0.57, -10.25, -1.45], cells: [63, 62, 120] },
      (join) => {
        for (let i = 0; i < 15; i++) {
          const z = 1.93 + i * 0.879 + centered() * 0.61;
          const shoal = 0.5 + 0.5 * Math.sin(z * 0.94 + side * 1.56);
          const x = side * (5.37 + 0.69 * Math.cos(0.41 * z) - 0.87 * shoal);
          const y = shelfHeight(x, z);
          const height = 0.79 + 1.21 * shoal + 0.65 * rand();
          join(x, y - 0.15, z, 1.51, height, 1.763);
          join(x + side * 2.9, y + 0.146, z, 2.89, height * 1.54, 2.066);
          for (let j = 0; j < 3; j++) {
            const s = 0.23 + 0.674 * rand();
            const rim = x - side * (1.09 + rand() * 0.396);
            join(rim, shelfHeight(rim, z), z + centered(), s, s * 0.755, s * 1.21);
          }
        }
      },
      detail,
    );
  }
  for (let j = 0; j < 432; j++) {
    const x = centered() * 10.45,
      z = 5.39 + (10.11 + garden) * rand();
    const r = (0.021 + 0.235 * rand() ** 2) * (0.22 + 0.84 * ease(Math.abs(x), 0.71, 2.67));
    boulder([x, shelfHeight(x, z), z], [r * 1.268, 0.594 * r, r], rand() < 0.68 ? 1 : 2, 8);
  }
  const geo = new T.BufferGeometry();
  const faces = new Uint32Array(index);
  geo.setIndex(new T.BufferAttribute(faces, 1));
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute('facies', new T.Float32BufferAttribute(detail, 3));
  geo.computeVertexNormals();
  return { stone: geo, faces };
}

// Static sunlight through a moving water surface. Rasterise the reef
// once from above and once along the refracted sun, including undercuts.
// Both layers occupy a single 256 KiB texture, with no extra render pass.
const size = 256;
function exposure(rock: T.BufferGeometry, faces: Uint32Array) {
  const map = new Uint8Array(size * size * 4);
  const p = rock.getAttribute('position').array;
  const screen = new Float32Array(p.length);
  for (let layer = 0; layer < 2; layer++) {
    for (let j = 0; j < p.length; j += 3) {
      screen[j] = (p[j] + 12 + layer * 0.226 * p[j + 1]) * (size / 24) - 0.5;
      screen[j + 1] = (p[j + 2] + 6 + layer * 0.831 * p[j + 1]) * (size / chartHeight) - 0.5;
      screen[j + 2] = Math.max(0, Math.min(255, (p[j + 1] + 23) * 10));
    }
    for (let j = 0; j < faces.length; j += 3) {
      const a = 3 * faces[j],
        b = 3 * faces[j + 1],
        c = 3 * faces[j + 2];
      const x = screen[a],
        y = screen[a + 1];
      const dx = screen[b] - x,
        dy = screen[b + 1] - y,
        ex = screen[c] - x,
        ey = screen[c + 1] - y;
      const d = dx * ey - dy * ex;
      if (Math.abs(d) < 0.0001) continue;
      const l = Math.max(0, Math.ceil(x + Math.min(0, dx, ex))),
        r = Math.min(size - 1, Math.floor(x + Math.max(0, dx, ex)));
      const t = Math.max(0, Math.ceil(y + Math.min(0, dy, ey))),
        last = Math.min(size - 1, Math.floor(y + Math.max(0, dy, ey)));
      for (let i = t; i <= last; i++) {
        for (let k = l; k <= r; k++) {
          const u = ((k - x) * ey - (i - y) * ex) / d,
            v = ((i - y) * dx - (k - x) * dy) / d;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const z = screen[a + 2] * (1 - u - v) + screen[b + 2] * u + screen[c + 2] * v;
          const at = 4 * (i * size + k) + layer;
          if (z > map[at]) map[at] = Math.round(z);
        }
      }
    }
  }
  // Nearby height differences occlude diffuse light. Use the spare
  // blue channel, so the changing shape of the sun costs no extra pass.
  const stride = size * 4;
  for (let row = 4; row < size - 4; row++) {
    for (let i = (row * size + 4) * 4; i < ((row + 1) * size - 4) * 4; i += 4) {
      let shade = 0;
      for (const step of [4, -4, stride, -stride, stride + 4, stride - 4, 4 - stride, -4 - stride]) {
        const rise = Math.max(map[i + step] - map[i], (map[i + 4 * step] - map[i]) * 0.296);
        shade += Math.min(1, Math.max(0, rise * 0.482));
      }
      map[i + 2] = Math.round((255 * shade) / 8);
    }
  }
  return map;
}

// Only packed buffers cross the worker boundary. The standalone scene
// kit uses the same function locally when a worker isn't available.
export function reefTerrain() {
  const { stone, faces } = limestone();
  return {
    position: stone.getAttribute('position').array,
    facies: stone.getAttribute('facies').array,
    normal: stone.getAttribute('normal').array,
    index: faces,
    growth: colonies(stone, garden),
    sunlight: exposure(stone, faces),
  };
}
export type ReefTerrain = ReturnType<typeof reefTerrain>;

const reefLight = /* glsl */ `
 uniform sampler2D coastalShadow;
 float visibleDepth(vec2 uv,float y){
   return 1.-smoothstep(.142,.743,texture2D(coastalShadow,uv).g*25.5-23.-y);
 }
 vec2 sunlight(vec3 p){
   vec2 q=(p.xz+vec2(12.,6.))/vec2(24.,${chartHeight});
   vec2 ground=q+vec2(.226/24.,.831/${chartHeight})*p.y;
   float top=texture2D(coastalShadow,q).r*25.5-23.;
   float width=mix(.0037,.0088,smoothstep(.0,2.,top-p.y));
   // Project the finite, rippling patch of daylight at the mouth.
   float shade=.17*visibleDepth(ground,p.y);
   for(int i=0;i<9;i++){
     float a=float(i)*2.4;
     vec2 disk=vec2(cos(a),sin(a))*sqrt(float(i)+.5)*.466;
     shade+=.0922*visibleDepth(ground+disk*width,p.y);
   }
   float sky=1.-smoothstep(.166,1.715,top-p.y);
   return vec2(shade,sky);
 }
`;
const reefSurface = /* glsl */ `
 varying vec3 world,normalAt,mark,site;
 uniform float depth,entry;
 uniform vec4 rayShadow;
 float coarse(vec3 q){
   vec2 a=q.xz+q.y*vec2(.433,.976);
   return noise2(a)*.47+noise2(vec2(q.y+.23*q.z,.79*q.x)-q.z*.27)*.32+noise2(a*3.774)*.21;
 }
 // A moving network of intersecting sun caustics in world space. Light
 // travels from the surface; it does not slide when the camera turns.
 float facets(vec2 uv){
   float t=time*.47;
   vec2 p=uv*vec2(2.78,2.39);
   p+=.227*vec2(sin(p.y*1.45+t),sin(p.x*1.22-t))+.173*vec2(cos(p.y*.67-t*.82),sin(p.x*.77+p.y*.85+t*.49));
   vec2 cell=floor(p),q=fract(p);
   float first=3.,second=3.;
   for(int j=-1;j<=1;j++){
     for(int i=-1;i<=1;i++){
       vec2 offset=vec2(float(i),float(j));
       vec2 random=vec2(hash(cell+offset),hash(cell+offset+9.16));
       vec2 d=offset+.5+.396*sin(random*6.28+t*(.76+random.y*.329))-q;
       float rr=dot(d,d);
       second=min(max(rr,first),second);first=min(first,rr);
     }
   }
   float line=second-first;
   float pixel=max(.023,.5*fwidth(line));
   return .41*bell(line/(.037+pixel))+.28*bell(line/(.119+pixel));
 }
 void main(){
   vec3 p=world;
   vec2 sunlit=sunlight(site);
   float litSide=1.-smoothstep(.03,.91,abs(p.x+1.5+.46*p.z)*.146);
   vec3 eye=cameraPosition-p;
   float range=length(eye);
   vec3 n=normalize(normalAt);
   if(dot(n,eye)<0.)n=-n;
   vec3 L=normalize(vec3(-.226,1.,-.831));
   vec2 above=p.xz-L.xz*p.y/L.y;
   float tide=noise2(above*.64+time*vec2(.09,-.115));
   float grit=coarse(p*10.4);
   float shelf=coarse(p*2.59+grit*.47);
   float mottled=coarse(p*38.17+.38*shelf);
   float footprint=length(fwidth(p));
   float chips=mix(noise2((p.xz+p.y*vec2(.84,-.46))*86.),.46,smoothstep(.006,.03,footprint));
   float mineral=noise2(vec2(p.x*.429+p.z*.724,p.y*6.53-.43*p.x+.53*grit));
   float pipe=facets(above*.736+tide*.757+.076*noise2(4.2*above+time*.23));
   float sun=dot(n,L);
   float pool=smoothstep(.23,.85,tide)*(.77+.43*pipe);
   float open=1.-smoothstep(.32,3.37,abs(p.x+.81+.372*p.y+.3*sin(.7*p.z)));
   float rays=(.317+.77*open)*(.55+.65*pool);
   float shaft=smoothstep(.08,.63,noise2(above*.314+vec2(.2,.036*time)));
   float sharp=(grit-.5)*.387+.243*(mottled-.5)+.104*(chips-.5);
   float diff=clamp(.274+.547*sun+.182*n.y+sharp,.059,1.);
   float cavity=clamp(.36+.52*shelf+sharp+.236*min(1.,.9+mark.z),.11,1.);
   vec3 rock=mix(vec3(.082,.057,.052),vec3(.524,.427,.29),smoothstep(.23,.77,shelf));
   float pigment=coarse(p*4.39+.93*grit);
   float crust=smoothstep(.476,.617,pigment*.72+shelf*.47+.32*sharp);
   float pore=1.-smoothstep(.072,.417,mottled+.071*chips);
   rock=mix(rock,vec3(.192,.267,.137),crust);
   rock=mix(rock,vec3(.544,.216,.154),smoothstep(.61,.73,grit*.81+.367*shelf+.32*sharp));
   rock*=1.-.826*pore;
   rock+=vec3(.266,.217,.151)*smoothstep(.611,.798,shelf*.759+sharp+.21*chips);
   rock*=.49+.57*grit+.33*mineral;
   vec3 base=rock;
   if(mark.x<.5){
     float sand=p.z*.77-p.x*.118+.16*sin(p.x*2.87)+.17*noise2(p.xz*1.526);
     float ribs=sin(sand*31.609+.892*sin(p.x*1.82));
     float trough=(.5+.5*ribs)*(.83+.17*sin(sand*61.32));
     float wrack=1.-smoothstep(1.1,3.51,abs(p.x)-.739*shelf);
     base=mix(rock*.747,vec3(.904,.771,.561),wrack);
     base*=.763+.246*grit+.151*chips+.171*trough;
     cavity*=.75+.32*wrack;
   }else if(mark.x<1.5){
     base*=.61+mark.y*.66+sharp*.62;
   }else{
     base=mix(vec3(.17,.087,.09),vec3(.466,.301,.136),mark.y)*(.37+1.17*grit);
   }
   float throat=1.-smoothstep(4.1,8.23,p.z-${garden});
   float luminous=(.51+1.07*rays*shaft+.31*throat)*(.63+.42*pool);
   float caustic=(.16+pipe*2.273)*(.26+.846*tide)*(.45+1.28*open)*(.46+.775*shaft);
   float skylight=.22+.298*sunlit.y+.32*sunlit.x+.162*shelf;
   float passage=smoothstep(4.51,11.37,p.z-${garden})*smoothstep(-7.75,-.28,p.y);
   float dim=1.-.29*passage;
   float lightPool=.294+.706*sunlit.x;
   if(mark.x<.5)lightPool=mix(lightPool,.53+.47*litSide,.432*(1.-smoothstep(.12,.81,p.x)));
   vec3 light=base*(.213*skylight+diff*luminous*lightPool)*cavity;
   light*=vec3(1.04,.991,.895);
   if(mark.x<.5){
     light*=vec3(1.205,1.036,.917)*(.797+.203*sunlit.y);
     light+=vec3(.205,.133,.057)*lightPool*diff;
     float altitude=rayShadow.y-p.y;
     vec2 offset=p.xz-rayShadow.xz-vec2(.226,.831)*altitude;
     vec2 size=vec2(1.04,.493)*rayShadow.w+max(.012,altitude)*.096;
     float trace=bell(length(offset/size)*1.18);
     light*=1.-.848*trace*lightPool*rayShadow.w*smoothstep(.0,.25,altitude)/(1.+.267*max(0.,altitude));
   }
   light+=base*vec3(.08,.086,.062)*skylight*(.475+.525*grit);
   light+=vec3(1.16,1.,.759)*base*caustic*max(0.,sun)*cavity*lightPool;
   light+=vec3(.004,.047,.065)*(.17+diff+.274*pool)*(.49+.51*skylight);
   // Short red attenuation in the warm shallows, colder bounced light
   // in the long shadow under the ledge.
   float shade=texture2D(coastalShadow,(site.xz+vec2(12.,6.))/vec2(24.,${chartHeight})).b;
   light*=vec3(1.)-vec3(.771,.696,.568)*smoothstep(.0,.641,shade);
   float column=max(0.,-p.y*.42+range*.66);
   vec3 absorb=exp(-vec3(.112,.046,.039)*column);
   vec3 haze=mix(vec3(.003,.035,.054),vec3(.005,.329,.429),.31+.34*tide+.239*max(0.,n.y));
   float water=1.-exp(-range*(.027+.029*tide));
   float band=sin(.761*time+above.x*4.18+above.y*2.179+1.47*tide);
   float scatter=.28+.72*smoothstep(.391,.752,shaft+.085*band);
   vec3 c=light*absorb*mix(.641,1.093,scatter)+water*haze;
   c+=vec3(.021,.183,.194)*scatter*water*(.71+.26*pool);
   if(mark.x>.5){
     float detail=noise2(vec2(grit,pigment)*3.43+site.xy*1.32);
     c*=.81+.334*detail;
     c+=vec3(.083,.074,.049)*max(.0,sharp)*skylight;
     c+=vec3(.052,.212,.202)*(.045+.55*crust)*(.21+pipe)*max(.0,.16+n.y);
   }
   c+=vec3(.021,.139,.148)*shaft*pool*min(1.,range*.15)*(.61+.39*sunlit.x);
   c+=vec3(.102,.092,.077)*open*diff*pipe*lightPool;
   c+=vec3(.012,.051,.047)*smoothstep(-.2,.82,n.y);
   c=(1.-exp(-c*1.364))*dim;
   float veil=smoothstep(2.,13.,range)*(.231+.206*shaft);
   c=mix(c,vec3(.008,.247,.313)*(.515+.613*shaft),veil);
   c*=vec3(1.)-vec3(.35,.176,.132)*entry;
   c+=vec3(.243,.13,.045)*entry*pipe*open*diff;
   float fall=smoothstep(.14,.371,depth);
   c=mix(c,vec3(.004,.085,.15)+vec3(.008,.115,.18)*smoothstep(-12.,-3.,p.y),fall*.87);
   float alpha=(1.-smoothstep(.248,.365,depth))*(1.-smoothstep(15.,29.,range));
   gl_FragColor=vec4(c+.014*(hash(gl_FragCoord.xy)-.5),alpha);
 }
`;

export function reef(
  scene: T.Scene,
  time: T.IUniform<number>,
  depth: T.IUniform<number>,
  entry: T.IUniform<number>,
  noise: string,
  rayShadow: T.Vector4,
  data = reefTerrain(),
) {
  const stone = new T.BufferGeometry();
  stone.setAttribute('position', new T.BufferAttribute(data.position, 3));
  stone.setAttribute('normal', new T.BufferAttribute(data.normal, 3));
  stone.setAttribute('facies', new T.BufferAttribute(data.facies, 3));
  stone.setIndex(new T.BufferAttribute(data.index, 1));
  const growing = new T.BufferGeometry();
  growing.setAttribute('position', new T.BufferAttribute(data.growth.position, 3));
  growing.setAttribute('tone', new T.BufferAttribute(data.growth.tone, 3));
  growing.setIndex(new T.BufferAttribute(data.growth.index, 1));
  const coastalShadow = new T.DataTexture(data.sunlight, size, size);
  coastalShadow.magFilter = coastalShadow.minFilter = T.LinearFilter;
  coastalShadow.needsUpdate = true;
  const rock = new T.Mesh(
    stone,
    new T.ShaderMaterial({
      uniforms: { time, depth, entry, rayShadow: { value: rayShadow }, coastalShadow: { value: coastalShadow } },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: true,
      vertexShader: `
    attribute vec3 facies;
    varying vec3 world,normalAt,mark,site;
    void main(){
     mark=facies;site=position;
     vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;
     normalAt=normal/vec3(modelMatrix[0][0],1.,1.);
     gl_Position=projectionMatrix*viewMatrix*p;
    }
  `,
      fragmentShader: noise + reefLight + reefSurface,
    }),
  );
  rock.name = 'tidal-limestone';
  rock.material.forceSinglePass = true;
  rock.renderOrder = -10;
  rock.material.addEventListener('dispose', () => coastalShadow.dispose());
  const bed = seaGarden(growing, time, depth, entry, noise + reefLight, coastalShadow);
  rock.frustumCulled = bed.frustumCulled = false;
  scene.add(rock, bed);
  return (aspect: number, fromAir: number) => {
    rock.scale.x = 0.54 + 0.59 * T.MathUtils.smoothstep(aspect, 0.42, 1.35);
    rock.visible = depth.value < 0.365 && fromAir < 0.637;
    bed.scale.x = rock.scale.x;
    bed.visible = rock.visible && depth.value < 0.344;
  };
}
