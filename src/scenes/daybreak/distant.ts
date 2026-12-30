// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { MotionFrame } from '../scene';
import type { Light } from './sky';

// One very small bird per record beyond the near formation. These share
// a single draw and do not take pointer events away from the near wing.
export function distantFlights(scene: T.Scene, light: Light) {
  const verts: number[] = [],
    tri: number[] = [];
  for (const sign of [-1, 1]) {
    for (let i = 0; i <= 11; i++) {
      const x = i / 11,
        n = verts.length / 3;
      const z = -0.127 - 0.115 * Math.sin(x * 4.42) + 0.144 * x * x;
      const thick = 0.015 + 0.237 * Math.sin(0.85 + x * 2.31);
      verts.push(sign * x, 0, z, sign * x, 0, z + thick);
      if (i) tri.push(n - 2, n, n - 1, n - 1, n, n + 1);
    }
  }
  const n = verts.length / 3;
  verts.push(0, 0, -0.434, -0.106, 0, -0.003, 0, -0.121, 0.132, 0.106, 0, -0.003, 0, 0, 0.458, 0, 0.07, 0.053);
  tri.push(
    n,
    n + 1,
    n + 2,
    n,
    n + 2,
    n + 3,
    n + 2,
    n + 1,
    n + 4,
    n + 3,
    n + 2,
    n + 4,
    n,
    n + 5,
    n + 1,
    n,
    n + 3,
    n + 5,
    n + 1,
    n + 5,
    n + 4,
    n + 5,
    n + 3,
    n + 4,
  );
  const shape = new T.InstancedBufferGeometry();
  shape.setIndex(tri);
  shape.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  const number = 100;
  shape.setAttribute(
    'order',
    new T.InstancedBufferAttribute(
      Float32Array.from({ length: number }, (_, i) => i),
      1,
    ),
  );
  const total = { value: 0 },
    fade = { value: 0 };
  const material = new T.ShaderMaterial({
    uniforms: { ...light, fade, total },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float order;
      uniform float wind,climb,fade,total,noon;
      varying vec4 tint;
      void main(){
        // A handful of thermals follow the valley. Each bird holds its
        // radius through a turn, including when the next group arrives.
        float eddy=floor(order/13.);
        float seed=order*2.39996;
        float aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
        float width=min(1.,aspect*1.19);
        float depth=28.+5.1*eddy+2.1*sin(seed*1.44);
        float size=(.427+.092*cos(1.42*seed))*width*(1.-.038*eddy);
        float opening=fade*clamp(total-order,0.,1.);
        float orbit=seed+(.119+.022*sin(eddy))*wind;
        float r=.042+.147*sqrt(fract(.734+order*.382));
        float x=.214+.572*fract(.27+eddy*.618034)+.069*cos(.071*wind+eddy);
        float y=.142+.307*fract(.061+eddy*.338)+.048*sin(.12*wind+eddy)-.051*climb;
        vec2 pos=vec2(x-.5,.5-y);
        pos.x+=r*cos(orbit);
        pos.y+=r*.316*sin(orbit)+.026*sin(.417*wind+seed)+.021*cos(1.9*seed);
        vec3 center=vec3(pos.x*aspect,pos.y,-1./.828)*depth*.828;
        float bank=.33*cos(orbit)+.236*sin(seed+.43*wind);
        float flutter=sin(13.19*wind+seed)*smoothstep(.697,.99,cos(.927*wind+.721*seed))*.514;
        vec3 p=position;
        float u=abs(p.x);
        p.y+=u*(flutter-.063)+.183*sin(3.15*u);
        p.xy=mat2(cos(bank),sin(bank),-sin(bank),cos(bank))*p.xy;
        float a=orbit+1.571;
        p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;
        vec3 shade=mix(vec3(.321,.157,.179),vec3(.152,.224,.336),noon);
        float glint=.5+.5*sin(orbit+bank*3.);
        vec3 plumage=mix(shade,vec3(1.,.93,.85),glint*(1.-smoothstep(.65,.9,u)));
        tint=vec4(plumage,opening*(.842-.066*eddy));
        gl_Position=projectionMatrix*vec4(center+p*size,1.);
      }
    `,
    fragmentShader: 'varying vec4 tint; void main(){gl_FragColor=tint;}',
  });
  const flock = new T.Mesh(shape, material);
  flock.name = 'distant-gulls';
  flock.renderOrder = 1;
  flock.frustumCulled = false;
  scene.add(flock);
  let first = true;
  return (f: MotionFrame) => {
    const count = Math.min(number, Math.max(0, (f.cue?.total ?? 0) - (f.cue?.count ?? 0)));
    total.value = first || f.reduced ? count : T.MathUtils.damp(total.value, count, 4.28, f.dt);
    first = false;
    if (Math.abs(total.value - count) < 0.02) total.value = count;
    shape.instanceCount = Math.ceil(total.value);
    fade.value = 1 - T.MathUtils.smootherstep(f.enter, 0.018, 0.536);
    flock.visible = shape.instanceCount > 0 && fade.value > 0.002;
  };
}
