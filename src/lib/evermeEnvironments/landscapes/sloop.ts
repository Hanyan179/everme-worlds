import * as T from 'three';
import { gl } from './common';
import { createEnsemble, type MotionFrame } from '@/scenes/ensemble';

type Point = [number, number, number];
const paint = [
  [1, 0.765, 0.49],
  [0.87, 0.335, 0.206],
  [0.96, 0.799, 0.657],
  [0.509, 0.523, 0.81],
  [0.9, 0.486, 0.334],
];
const timber = [0.249, 0.122, 0.139],
  trim = [0.892, 0.523, 0.261],
  deck = [0.619, 0.335, 0.188],
  line = [0.205, 0.107, 0.134],
  cream = [0.974, 0.807, 0.572];

// Near the headland the gulls alternate a few wingbeats with a longer glide.
export function eveningFlight(scene: T.Scene, time: T.IUniform<number>, dusk: T.IUniform<number>) {
  const wing = new T.PlaneGeometry(1, 1, 44, 3);
  const birds = new T.InstancedMesh(
    wing,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { time, dusk },
      vertexShader: `uniform float time;varying float rim;
      void main(){
        float index=float(gl_InstanceID);
        float phase=.074*time+index*.093;
        float glide=smoothstep(.21,.55,.5+.5*sin(time*1.21+index*1.36));
        float arch=sin(5.8*time+index*2.465);
        float x=position.x*2.,u=abs(x);
        float bend=.135*sin(3.14159*pow(u,.72))+.192*u;
        bend+=glide*(.216*u*arch+.076*u*u*sin(5.8*time+index*2.465-1.34));
        float chord=(1.-u*u)*(.076+.057*sin(3.14*u));
        float lean=sin(1.86*phase)*.23;
        vec3 p=vec3(.69*x,.69*(bend+lean*x+position.y*chord),u*.16+position.y*.113);
        p*=.85+.13*sin(index*4.);
        p+=vec3(-11.+16.*sin(phase)+index*.93,9.+1.43*sin(phase*2.16+index*.38)+.18*arch*glide+sin(index*2.4),-29.-index*1.51);
        rim=uv.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `varying float rim;uniform float dusk;
      void main(){gl_FragColor=vec4(mix(vec3(.182,.113,.159),vec3(.622,.403,.347),rim*.78)*(1.-dusk*.48),1.-dusk*.82);}`,
      transparent: true,
      depthWrite: false,
    }),
    4,
  );
  birds.frustumCulled = false;
  scene.add(birds);
}

function cedar() {
  const v: number[] = [],
    rgb: number[] = [];
  function quad(a: Point, b: Point, c: Point, d: Point, tone: number[]) {
    for (const p of [a, b, c, a, c, d]) {
      v.push(...p);
      rgb.push(...tone);
    }
  }
  function rod(a: Point, b: Point, r: number, tone: number[]) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b);
    const along = end.clone().sub(start).normalize();
    const east = new T.Vector3()
      .crossVectors(along, Math.abs(along.y) > 0.8 ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0))
      .normalize()
      .multiplyScalar(r);
    const north = new T.Vector3().crossVectors(along, east);
    const point = (pos: T.Vector3, i: number): Point =>
      pos
        .clone()
        .addScaledVector(east, Math.cos((i * Math.PI) / 3))
        .addScaledVector(north, Math.sin((i * Math.PI) / 3))
        .toArray();
    for (let j = 0; j < 6; j++) quad(point(start, j), point(start, j + 1), point(end, j + 1), point(end, j), tone);
  }
  const cross = (i: number, s: number, side: number): Point => {
    const x = i / 32,
      bow = 1 - x;
    const beam = 0.226 * Math.pow(Math.max(0.0, Math.sin(Math.PI * x)), 0.76) * (0.91 + 0.38 * x);
    return [
      x * 1.984 - 0.995 + (0.27 * bow * bow - 0.183 * x * x) * (1 - s),
      -0.087 + 0.279 * s + 0.084 * bow ** 4 + 0.029 * x ** 3,
      beam * side * (0.26 + 0.74 * s),
    ];
  };
  for (let i = 0; i < 32; i++) {
    for (const side of [-1, 1]) {
      for (const [a, b, tone] of [
        [0, 0.52, timber],
        [0.52, 0.69, cream],
        [0.69, 0.86, timber],
        [0.86, 0.926, trim],
        [0.926, 1, timber],
      ] as const)
        quad(cross(i, a, side), cross(i, b, side), cross(i + 1, b, side), cross(i + 1, a, side), tone);
      if (i % 4 === 0) rod(cross(i, 1, side), cross(i, 1.285, side), 0.0043, trim);
      quad(cross(i, 1.266, side), cross(i, 1.28, side), cross(i + 1, 1.28, side), cross(i + 1, 1.266, side), line);
    }
    quad(cross(i, 1, 1), cross(i, 1, -1), cross(i + 1, 1, -1), cross(i + 1, 1, 1), deck);
  }
  rod([-0.16, 0.16, 0], [-0.16, 2.277, 0], 0.0142, timber);
  rod([-0.17, 0.454, 0], [0.807, 0.412, 0], 0.0125, line);
  rod([-0.948, 0.23, 0], [-0.16, 2.14, 0], 0.0037, line);
  rod([0.973, 0.21, 0], [-0.16, 2.225, 0], 0.0036, trim);
  for (const side of [-1, 1]) {
    rod([0.1, 0.231, 0.21 * side], [-0.16, 1.741, 0], 0.0023, trim);
    quad(
      [-0.05, 0.198, 0.176 * side],
      [0.628, 0.197, 0.159 * side],
      [0.527, 0.345, 0.116 * side],
      [0.07, 0.345, 0.12 * side],
      timber,
    );
    for (let j = 0; j < 4; j++) {
      const a = 0.069 + 0.117 * j;
      quad(
        [a, 0.243, 0.165 * side],
        [a + 0.074, 0.243, 0.165 * side],
        [a + 0.073, 0.303, 0.151 * side],
        [a, 0.303, 0.151 * side],
        cream,
      );
    }
  }
  quad([0.047, 0.347, 0.126], [0.534, 0.348, 0.126], [0.534, 0.348, -0.126], [0.047, 0.347, -0.126], cream);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  geo.setAttribute('paint', new T.Float32BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeSails() {
  const v: number[] = [],
    uv: number[] = [],
    index: number[] = [],
    part: number[] = [];
  // One cloth surface per sail. The luff stays taut, the trailing side responds to wind.
  for (const kind of [0, 1, 2]) {
    const offset = part.length,
      W = 20,
      H = kind === 2 ? 5 : 28;
    for (let j = 0; j <= H; j++)
      for (let i = 0; i <= W; i++) {
        const u = i / W,
          h = j / H;
        if (kind === 0) v.push(-0.195 - u * (1 - h) * 0.703, 0.328 + 1.69 * h + 0.031 * u * (1 - h), 0);
        else if (kind === 1) v.push(-0.126 + u * (1 - h) * 0.894, 0.477 + 1.396 * h - 0.05 * u * (1 - h), 0.015);
        else v.push(-0.15 + 0.385 * u, 2.212 - (0.067 - 0.138 * h) * (1 - u), 0.01);
        uv.push(u, h);
        part.push(kind);
        const p = offset + i + (W + 1) * j;
        if (i && j) index.push(p - 1, p, p - W - 1, p - 1, p - W - 1, p - W - 2);
      }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('part', new T.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}

const canvasVertex = `
  uniform float wind,phase,time;
  attribute float part;
  varying vec2 st;varying vec3 P;varying float section;
  void main(){
    st=uv;section=part;
    float x=uv.x,y=uv.y;
    vec3 p=position;
    float swell=sin(3.14159*x)*pow(1.-y,.74);
    float flap=sin(time*3.09+phase-.96*y-x*6.);
    if(part>1.5){
      p.y+=.044*x*sin(time*3.2-x*3.+phase);
      p.z+=.084*x*flap;
    }else{
      p.z+=swell*(.196+.048*wind+.013*flap);
      p.z+=x*(1.-y)*(.074+.024*flap);
      p.x+=swell*.021*wind;
      p.y+=.028*swell*sin(4.*y+phase+time*1.53);
    }
    P=p;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
  }`;
const canvasFragment =
  gl +
  `
  varying vec2 st;varying vec3 P;varying float section;
  uniform vec3 color;uniform float dusk,phase,shine;
  void main(){
    vec2 p=st;
    float x=st.x,h=st.y;
    vec3 n=normalize(cross(dFdx(P),dFdy(P)));
    float vertical=abs(dot(n,normalize(vec3(-.79,.29,.48))));
    float cut=h*8.64+.38*x*(1.-h);
    float weave=evNoise2(vec2(cut*12.,x*2.18));
    float seam=bell((fract(cut)-.5)*32.)*smoothstep(.0,.24,1.-h);
    float stitch=bell((fract(cut)-.456)*37.)*.045;
    float border=min(min(x,1.-x)*(1.-h),min(h,1.-h));
    float hem=1.-smoothstep(.006,.012,border);
    float band=1.-smoothstep(.037,.041,abs(h-.13));
    vec3 sail=mix(vec3(.995,.898,.688),color,section<.5?.17:.91);
    float cloth=.026*evNoise2(P.xy*145.)+.016*sin(x*34.+6.*h)
      +.017*weave-.038*bell((x-.048)*12.)+.017*sin(cut*6.283);
    sail*=.773+.22*vertical+.147*sin(3.14*x)+cloth;
    vec3 gold=mix(vec3(.81,.288,.142),color,.43);
    sail=mix(sail,gold,hem*.36+.42*band);
    sail*=.96-seam*.173+stitch+.049*bell((x-.156)*3.2);
    float distanceToLight=length(P-vec3(-.155,2.278,.0));
    float lantern=exp(-2.94*distanceToLight)*(1.05+.035*sin(time*2.+phase));
    vec3 shade=mix(vec3(.103,.105,.247),sail*.6,.31+.36*vertical);
    sail=mix(sail,shade,dusk);
    sail+=vec3(1.,.56,.163)*(lantern*(dusk+.7*shine)+shine*.148*exp(-4.*length(P-vec3(.2,.38,.16))));
    if(section>1.5)sail=mix(vec3(.991,.248,.112),gold,.34);
    gl_FragColor=vec4(sail+grain()*.022,1.);
  }`;
export function sailboats(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  time: T.IUniform<number>,
  dusk: T.IUniform<number>,
) {
  let structure: T.BufferGeometry | undefined, canvas: T.BufferGeometry | undefined;
  const boats = createEnsemble(scene, camera, 5, (parent, i) => {
    const boat = new T.Group(),
      anchor = new T.Object3D();
    const uniforms = {
      time,
      dusk,
      color: { value: new T.Vector3(...paint[i]) },
      wind: { value: 0 },
      phase: { value: i * 2.37 },
      shine: { value: 0 },
    };
    const timber = new T.Mesh(
      (structure ??= cedar()),
      new T.ShaderMaterial({
        uniforms,
        side: T.DoubleSide,
        vertexShader: `attribute vec3 paint;varying vec3 dye,p;void main(){
        p=position;dye=paint;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
        fragmentShader:
          gl +
          `varying vec3 dye,p;uniform float dusk,shine;
      void main(){
        vec3 color=dye*(.74+.27*abs(p.z)*4.);
        float grainLine=evNoise2(vec2(p.x*6.14,p.y*165.+.236*sin(p.x*8.)));
        color*=.911+.134*grainLine-.285*bell((p.y-.029)*22.);
        color=mix(color,vec3(.057,.047,.148)+dye*.13,dusk);
        if(min(p.y-.236,.316-p.y)>.0&&dye.r>.94){
          float pane=1.-smoothstep(.39,.455,abs(fract((p.x-.069)/.117+.184)-.5));
          color=vec3(.51,.23,.099)+vec3(.677,.44,.174)*(.51+.61*dusk+.19*shine)*pane;
          color+=vec3(.37,.17,.046)*bell((p.y-.273)*62.);
        }
        gl_FragColor=vec4(color+grain()*.021,1.);
      }`,
      }),
    );
    const silk = new T.Mesh(
      (canvas ??= makeSails()),
      new T.ShaderMaterial({
        uniforms,
        side: T.DoubleSide,
        vertexShader: canvasVertex,
        fragmentShader: canvasFragment,
      }),
    );
    const light = new T.Mesh(
      new T.PlaneGeometry(1.34, 1.34),
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:
          gl +
          `varying vec2 st;uniform float dusk,shine,phase;
        void main(){
          vec2 q=st-.5;
          float f=length(q);
          float ray=bell(q.y*136.)*bell(q.x*5.)+.82*bell(q.x*156.)*bell(q.y*7.);
          float pulse=.93+.057*sin(time*1.28+phase);
          float alpha=bell(f*74.)+.95*bell(f*23.)+.38*bell(f*7.)+.52*ray;
          gl_FragColor=vec4(1.2,.548+.36*bell(f*41.),.198+.56*bell(f*39.),alpha*pulse*(.17+.87*dusk+.67*shine));
        }`,
      }),
    );
    light.position.set(-0.16, 2.29, 0.031);
    anchor.position.set(-0.09, 1.023, 0);
    boat.add(timber, silk, light, anchor);
    parent.add(boat);
    return { anchor, boat, uniforms, beacon: light };
  });
  const lanes = [
    [-5.283, -15.68, 1.018],
    [-2.993, -25.12, 1.132],
    [-8.24, -10.53, 0.88],
    [-10.47, -24.77, 1.06],
    [-12.97, -14.69, 0.806],
  ];
  const inlets = [
    [-5.47, -15.68, 1.018],
    [-4.026, -22.59, 1.107],
    [-7.05, -10.79, 0.846],
  ];
  const mix = T.MathUtils.lerp;
  return {
    targets: boats.targets,
    frame(
      f: MotionFrame,
      wake: (p: T.Vector3, scale: number, strength: number, color: T.Vector3, angle: number) => void,
    ) {
      const tall = 1 - T.MathUtils.smoothstep(camera.aspect, 0.46, 1.23);
      boats.frame(
        f,
        (a, m) => {
          const wave = m.ordinal * 2.37;
          const route = lanes[m.slot],
            inlet = inlets[m.slot] ?? route;
          const touch = m.hover * 0.72 + m.focus;
          const lift = T.MathUtils.smootherstep(m.presence, 0, 1);
          const slide = (1 - lift) * m.direction * (m.arriving ? 1 : -1);
          const lastLane = m.slot === 4 ? 0.39 * (1 - T.MathUtils.smoothstep(camera.aspect, 1.08, 1.52)) : 0;
          const {
            x: dx,
            y: baseZ,
            z: size,
          } = m.layout(
            m.count === 1 ? mix(-3.35, -5.349, tall) - f.walk * 1.34 : mix(route[0], inlet[0], tall) + lastLane,
            mix(route[1], inlet[1], tall),
            mix(route[2], inlet[2], tall),
          );
          const x = dx + (0.437 - 0.22 * tall) * Math.sin(f.time * 0.113 + wave) + slide * 2.5;
          const z = baseZ + 0.33 * Math.cos(f.time * 0.117 + wave);
          const gust = Math.sin(f.time * 0.88 + wave + 0.16 * x);
          a.boat.position.set(x, 0.021 + 0.018 * gust, z);
          a.boat.rotation.z = -0.028 + 0.048 * Math.sin(f.time * 1.09 + wave);
          a.boat.rotation.y = 0.221 * Math.sin(0.23 * f.time + wave) - 0.116;
          a.boat.rotation.x = 0.042 * gust;
          a.boat.scale.setScalar(Math.max(0.001, size * lift));
          a.uniforms.wind.value = gust + 0.52 * touch;
          a.uniforms.shine.value = touch;
          a.uniforms.phase.value = wave;
          wake(a.boat.position, size * lift, touch, a.uniforms.color.value, a.boat.rotation.y);
          return size * 1.111;
        },
        (goal, p, actor, m) => {
          const scale = actor.boat.scale.x;
          const distance = camera.aspect < 0.94 ? Math.max(6.31, 3.51 / camera.aspect) : 4.9;
          const elevation = camera.aspect < 0.94 ? 0.81 : 0.43;
          // The east bank hides the mooring behind the point. Look out
          // from its port side so the lens doesn't go through the bluff.
          const side = m.slot === 1 ? -1.517 : m.slot % 2 ? 0.48 : 1.19;
          goal.eye.set(
            p.x + (side + 0.52 * f.pan) * scale,
            p.y + (elevation + 0.23 * f.tilt) * scale,
            p.z + distance * scale,
          );
          goal.aim.copy(p);
          if (f.crossing === 'dive') {
            const descend = T.MathUtils.smoothstep(f.enter, 0, 0.871);
            goal.eye.y = T.MathUtils.lerp(goal.eye.y, 0.068, descend);
            goal.aim.y = T.MathUtils.lerp(goal.aim.y, -0.77, descend);
          }
          goal.y = camera.aspect < 0.94 ? 0.337 : 0.472;
        },
      );
    },
  };
}
