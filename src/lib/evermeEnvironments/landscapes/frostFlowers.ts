// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, random, terrainHeight } from './common';
import { createEnsemble, type MotionFrame } from '@/scenes/ensemble';

// Hoarfrost grows in fans along the water line. Each facet has its own
// normal, corrugation, vein and rim. All blossoms share this geometry.
function crystalBed() {
  const r = random(248143);
  const xyz: number[] = [],
    surface: number[] = [];
  function rosette(x: number, z: number, height: number, spread: number, turn: number, count: number) {
    for (let i = 0; i < count; i++) {
      const t = (i + 0.48 * r()) / count;
      const a = turn + 2.39996 * i + r() * 0.204;
      const s = Math.sin(a),
        c = Math.cos(a);
      const extent = spread * (0.11 + 0.918 * Math.sqrt(t)) * (0.834 + 0.29 * r());
      const rise = height * (1 - 0.117 * t - 0.724 * t * t) * (0.791 + 0.362 * r());
      const w = (0.126 + 0.091 * t) * spread * (0.69 + 0.538 * r());
      const curve = (r() - 0.5) * 0.263;
      const seed = r();
      const add = (length: number, edge: number, radius: number) => {
        const middle = 1 - Math.abs(edge);
        const bow = Math.sin(Math.PI * length);
        const side = radius * w * edge + bow * curve * spread;
        const axis = extent * (0.078 + length - 0.116 * bow) + w * 0.217 * middle * bow;
        const y =
          rise * (length + 0.118 * bow) +
          0.173 * extent * Math.pow(length, 4) +
          Math.abs(edge) * w * radius * 0.216 -
          0.011 +
          (0.074 * middle + 0.136 * radius) * w * bow;
        xyz.push(x + c * axis - s * side, y, z + s * axis + c * side);
        surface.push(length, edge, seed);
      };
      const levels = [
        [0, 0.135],
        [0.25, 0.541],
        [0.557, 0.902],
        [0.745, 0.945],
        [0.921, 0.472],
        [1, 0.037],
      ];
      for (let j = 1; j < levels.length; j++) {
        const [u, w0] = levels[j - 1],
          [v, w1] = levels[j];
        for (const side of [-1, 1]) {
          add(u, 0, w0);
          add(u, side, w0);
          add(v, side, w1);
          add(u, 0, w0);
          add(v, side, w1);
          add(v, 0, w1);
        }
      }
    }
  }
  rosette(0, 0, 0.563, 0.622, 0, 32);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.39994;
    const size = 0.023 + 0.092 * r();
    const extent = 0.47 + 0.26 * r();
    rosette(Math.sin(a) * extent, Math.cos(a) * extent * 0.686, size * 0.72, size, a, 6 + Math.floor(8 * r()));
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('facet', new T.Float32BufferAttribute(surface, 3));
  return geo;
}

const crystal =
  gl +
  `
  uniform float phase,strength;
  varying vec3 P,site,branch;
  void main(){
    vec3 normal=normalize(cross(dFdx(P),dFdy(P)));
    vec3 eye=normalize(cameraPosition-P);
    float a=abs(branch.y);
    float u=branch.x;
    float seed=branch.z;
    float p=length(site.xz);
    float facing=abs(dot(normal,eye));
    float rim=pow(1.-facing,3.);
    vec3 reflection=reflect(-eye,normal);
    float light=.5+.5*reflection.y;
    float prism=.5+.5*sin(11.42*reflection.x+9.53*reflection.z+seed*2.+time*.261+phase);
    float window=pow(max(.0,dot(reflection,normalize(vec3(-.31,.67,-.533)))),9.);
    float hair=evNoise2(vec2(77.*branch.y+21.*u,seed*141.74+7.*u));
    float point=u-.182*a;
    float ribs=sin(point*81.-.861*hair)*.5+.5;
    float vein=1.-smoothstep(.014,.048+min(fwidth(a),.17),a);
    float bevel=smoothstep(.915,.997,a);
    float fracture=step(.94,ribs)*(.39+.51*hair)+.427*vein+.734*bevel;
    vec3 base=mix(vec3(.021,.076,.168),vec3(.182,.516,.672),light);
    base=mix(base,vec3(.212,.268,.432),.47*prism);
    base*=.217+.658*u+.154*hair;
    base+=vec3(.033,.137,.167)*prism*window;
    base+=vec3(.537,.863,1.)*(.216*rim+.318*fracture+.093*ribs*ribs+.667*window)*(.26+.75*u);
    float fleck=evNoise3(site*121.);
    float frost=smoothstep(.813,1.091,.909*u+.241*fleck);
    base=mix(base,vec3(.68,.898,.982),.442*frost);
    float pulse=.521+.479*sin(time*1.161+seed*3.+phase);
    float core=exp(-3.4*p)*max(.0,1.-site.y*.867);
    base+=vec3(.173,.396,.497)*strength*(core*.696+.17*rim+.109*hair);
    base+=vec3(.051,.23,.34)*core*(.48+.13*pulse)*strength;
    // Warm light caught inside the rosette, with a cool, sharp ridge.
    // Keep it inside the facets rather than outlining the whole object.
    float heart=exp(-4.786*p)*bell((site.y-.21)*4.03);
    float catchLight=bell((u-.86+.071*a)*11.);
    base+=vec3(1.34,.829,.291)*heart*strength*(.73+.27*pulse);
    base+=vec3(.61,.846,.947)*catchLight*(.237+.751*bevel)*(.61+.33*prism);
    float edge=pow(1.-min(1.,abs(dot(normal,normalize(vec3(-.32,.49,-1.))))),4.);
    base+=mix(vec3(.041,.264,.248),vec3(.137,.019,.152),.5+.5*cos(phase+1.164))*edge*strength;
    base+=vec3(.867,1.,1.)*step(.897,fleck)*bevel;
    gl_FragColor=vec4(base+.012*grain(),1.);
  }`;

function windBlown() {
  const r = random(44247);
  const points = new T.BufferGeometry();
  points.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Float32Array.from({ length: 690 }, () => r()),
      3,
    ),
  );
  return points;
}

function createRosettes(scene: T.Scene, camera: T.PerspectiveCamera, time: T.IUniform<number>) {
  const crystalGeometry = crystalBed(),
    seeds = windBlown();
  const aura = new T.PlaneGeometry(2.82, 2.82);
  return createEnsemble(scene, camera, 4, (parent) => {
    const anchor = new T.Group();
    anchor.position.y = 0.327;
    const uniforms = { time, strength: { value: 0 }, phase: { value: 0 } };
    const ice = new T.Mesh(
      crystalGeometry,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms,
        vertexShader: `
       varying vec3 P,site,branch;
       attribute vec3 facet;
       void main(){
         site=position;branch=facet;
         vec4 w=modelMatrix*vec4(position,1.);
         P=w.xyz;
         gl_Position=projectionMatrix*viewMatrix*w;
       }`,
        fragmentShader: crystal,
      }),
    );
    const mist = new T.Mesh(
      aura,
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
        varying vec2 st;
        void main(){
          vec4 eye=modelViewMatrix*vec4(0.,.238,0.,1.);
          eye.xy+=position.xy*length(modelMatrix[0].xyz);
          st=uv;
          gl_Position=projectionMatrix*eye;
        }`,
        fragmentShader: `
        uniform float strength;varying vec2 st;
        void main(){
          vec2 q=st-.5;
          float r=length(q);
          float warm=exp(-r*19.);
          float glow=exp(-27.*r*r)+.31*exp(-13.*r);
          vec3 c=mix(vec3(.102,.751,1.),vec3(1.,.873,.511),exp(-r*7.4));
          gl_FragColor=vec4(c,(glow*.117+warm*.691)*strength);
        }`,
      }),
    );
    const glitter = new T.Points(
      seeds,
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
       uniform float time,phase,strength;varying float power,star;
       void main(){
         vec3 q=position;
         float t=fract(q.y+time*(.069+.078*q.x));
         float a=q.x*38.41+phase+.741*t;
         float r=.05+q.z*q.z*.694+.061*t;
         vec3 p=vec3(r*sin(a),.024+t*(.641+.407*q.z),r*cos(a));
         p.x+=.193*t*t+.096*cos(a+.57*time)*t;
         vec4 eye=modelViewMatrix*vec4(p,1.);
         float beat=.5+.5*cos(6.33*a+time*.891);
         star=step(.85,q.x);
         power=strength*sin(t*3.14159)*(.283+pow(beat,7.))*(1.-.56*q.z);
         gl_Position=projectionMatrix*eye;
         gl_PointSize=clamp((9.+14.*beat+star*53.)*length(modelMatrix[0].xyz)/max(.54,-eye.z),1.,21.);
       }`,
        fragmentShader: `
        varying float power,star;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          float r=length(p);
          float shine=exp(-abs(p.x*p.y)*74.-r*3.31);
          float light=mix(exp(-r*r*5.),shine+.713*exp(-31.*r*r),star);
          gl_FragColor=vec4(.738,.945,1.,power*light);
        }`,
      }),
    );
    glitter.frustumCulled = false;
    glitter.renderOrder = 3;
    parent.add(anchor, ice, mist, glitter);
    return { anchor, parent, uniforms };
  });
}

const grounds = [
  [1.697, -5.327, 0.982],
  [-2.19, -9.134, 0.757],
  [0.082, -13.17, 0.841],
  [-2.561, -4.183, 0.724],
];
const narrowings = [
  [1.052, -6.12, 0.984],
  [-1.607, -9.88, 0.88],
  [0.14, -14.05, 0.92],
];

export function frostFlowers(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  ground: T.PlaneGeometry,
  time: T.IUniform<number>,
) {
  const lamps = { value: Array.from({ length: 8 }, () => new T.Vector4()) };
  const trail = createRosettes(scene, camera, time);
  return {
    lamps,
    targets: trail.targets,
    frame(f: MotionFrame, vanish = 0, approach?: (flower: T.Object3D) => void) {
      let idx = 0;
      const slim = 1 - T.MathUtils.smoothstep(camera.aspect, 0.49, 1.041);
      const framing = trail.frame(
        f,
        (a, m) => {
          const familiar = grounds[m.slot],
            compact = narrowings[m.slot] ?? familiar;
          const phase = m.ordinal * 2.3999;
          // A wide, shallow phone has less vertical separation between successive bends.
          const shallow = 1 - T.MathUtils.smoothstep(f.viewportHeight ?? 800, 325, 528);
          // Separate the two frost flowers at the smaller pixel height of a
          // short, upright display without pushing the nearest one off the ice.
          const short = 1 - T.MathUtils.smoothstep(f.viewportHeight ?? 800, 535, 882);
          const pad = Math.min(0.486, Math.max(0, camera.aspect - 0.367) * 3.6);
          const spread = m.count > 1 ? 1 + T.MathUtils.lerp(0.58 * shallow, short * pad, slim) : 1;
          const phone = 1 - T.MathUtils.smoothstep(camera.aspect, 0.367, 0.548);
          const edge = 1 - T.MathUtils.smoothstep(camera.aspect, 0.942, 1.346);
          const inset = m.slot === 0 ? -0.317 * phone : m.slot === 3 ? 0.654 * edge : 0;
          const setback = m.slot === 0 ? 0.198 * phone : m.slot === 3 ? 0.403 * edge : 0;
          const {
            x,
            y: z,
            z: scale,
          } = m.layout(
            (T.MathUtils.lerp(familiar[0], compact[0], slim) + inset) * spread,
            T.MathUtils.lerp(familiar[1], compact[1], slim) - setback,
            T.MathUtils.lerp(familiar[2], compact[2], slim) * (m.count === 1 ? 1.179 : 1.071),
          );
          const y = Math.max(0, terrainHeight(ground, x, z)) - 0.019 * scale;
          const lift = T.MathUtils.smootherstep(m.presence, 0, 1);
          const size = scale * Math.max(0.0001, (1 - vanish) * lift) * (1 + 0.129 * m.hover + 0.083 * m.focus);
          a.parent.position.set(x, y, z);
          a.parent.scale.set(size, size * (0.862 + 0.136 * Math.cos(phase)), size);
          a.parent.rotation.y = 0.63 * Math.sin(phase + 1.93);
          a.parent.visible = size > 0.001;
          // First establish the resting composition. The ensemble can
          // then interpolate into the reader's view without a cut.
          if (m.slot === 0 && m.arriving) approach?.(a.anchor);
          a.uniforms.phase.value = phase;
          const breath = 0.912 + 0.063 * Math.sin(f.time * 1.18 + phase) + 0.049 * Math.cos(f.time * 1.754 + phase);
          const daylight = (f.cue?.count ? 0.871 : 0.593) + 0.348 * m.hover + 0.261 * m.focus;
          const strength = daylight * breath * lift * (1 - vanish);
          a.uniforms.strength.value = strength;
          lamps.value[idx++].set(x, y + 0.294 * scale, z, strength);
          return 0.558 * size;
        },
        (goal, p, actor, m) => {
          const tall = camera.aspect < 0.94;
          const side = m.slot === 1 ? 0.42 : -0.25;
          const z = tall ? Math.max(2.611, 1.449 / camera.aspect) : 2.568;
          const scale = actor.parent.scale.x;
          goal.eye.set(p.x + side + 0.145 * f.pan, p.y + 0.651 + 0.18 * f.tilt, p.z + z * scale);
          goal.aim.copy(p);
          goal.y = tall ? 0.321 : 0.435;
        },
      );
      while (idx < lamps.value.length) lamps.value[idx++].w = 0;
      return framing;
    },
  };
}
