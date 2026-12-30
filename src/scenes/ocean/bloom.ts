// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

import { driftingEntries } from '../reading';
import { palette } from './echoColors';
import type { CollectionCue, SceneMarker } from '../scene';

// Each smaller bell is a real item on a neighbouring page. Its centre is
// updated once for both the instance buffer and the accessible target.
// The empty lane down the middle belongs to the ray.
const routes = [
  [-3.64, -19.24, -21.9, 0.54],
  [3.53, -21.44, -22.65, 0.464],
  [-1.57, -18.36, -24.61, 0.443],
  [1.55, -18.78, -26.41, 0.468],
  [-5.78, -21.26, -25.48, 0.51],
  [5.36, -18.93, -26.43, 0.398],
  [-2.66, -22.917, -21.9, 0.43],
  [2.46, -22.62, -24.08, 0.49],
  [6.16, -21.43, -24.87, 0.45],
  [-5.01, -17.77, -26.11, 0.431],
  [0.33, -17.522, -25.31, 0.37],
  [-0.976, -21.833, -27.2, 0.36],
];

function pelagia() {
  const p: number[] = [],
    indices: number[] = [];
  const sheet = (u: number, v: number, kind: number) => {
    const base = p.length / 3;
    for (let i = 0; i <= v; i++)
      for (let j = 0; j <= u; j++) {
        p.push(j / u, i / v, kind);
        const k = base + (u + 1) * i + j;
        if (i && j) indices.push(k - u - 2, k - u - 1, k, k - u - 2, k, k - 1);
      }
  };
  sheet(34, 13, -1);
  for (let l = 0; l < 12; l++) sheet(1, 17, l);
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setIndex(indices);
  const current = new T.InstancedBufferAttribute(new Float32Array(routes.length * 4), 4).setUsage(T.DynamicDrawUsage);
  const hue = new T.InstancedBufferAttribute(new Float32Array(routes.length), 1);
  const shade = new T.InstancedBufferAttribute(new Float32Array(routes.length * 3), 3);
  g.setAttribute('shade', shade);
  g.setAttribute('current', current);
  g.setAttribute('hue', hue);
  g.instanceCount = 0;
  return { geometry: g, current, hue, shade };
}

export function bloom(
  scene: T.Scene,
  time: T.IUniform<number>,
  depth: T.IUniform<number>,
  ascent: T.IUniform<number>,
  guide: T.Vector4,
) {
  const { geometry, current, hue, shade } = pelagia();
  const drift = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { time, depth, ascent },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: `
      attribute vec4 current;
      attribute float hue;
      attribute vec3 shade;
      varying vec3 tone;
      uniform float time,depth,ascent;
      varying float kind,strength,phase,beat,seed;
      varying vec2 st;
      varying vec3 N,P;
      const float tau=6.283185307;
      void main(){
        st=position.xy;kind=position.z;
        seed=hue;
        tone=shade;
        phase=6.28*seed;
        float t=time*(1.184+.623*seed)+phase;
        float squeeze=.5+.5*sin(t);
        beat=squeeze*squeeze;
        float a=kind<0.?st.x*tau:phase+tau*kind/12.;
        float v=kind<0.?st.y:1.;
        float r=sin(v*1.799)*(.904-.176*beat*v*v+.044*cos(12.*a)*v);
        float y=.826*cos(v*1.792)+.076*beat-.138*beat*v*v+.072*sin(6.*a+t*.38)*v*v;
        vec3 p=vec3(r*cos(a),y,r*sin(a));
        N=normalize(vec3(p.x,cos(v*1.71),p.z));
        if(kind>=0.){
          float u=st.y;
          float wide=step(7.5,kind);
          float extent=.76+1.431*fract(.76*kind+phase);
          float bend=t-3.23*u+kind;
          float strand=sin(u*46.-t*1.3+kind)*.028;
          p.xz*=mix(1.-.18*u,.217+.109*cos(u*3.+kind),wide);
          p.x+=u*(.49+.114*sin(bend*1.276))+.073*sin(6.28*u-t)*u;
          p.z+=u*(.14*sin(bend*.81)+.093*cos(u*4.71+t));
          p.y+=.331*wide-u*(extent+.24*wide)+.104*u*sin(t-6.*u);
          p.x+=(st.x-.5)*mix(.041,.14+strand,wide)*(1.-.67*u);
          p.z+=wide*strand;
        }
        float turn=sin(time*.354+phase)*.25+(.5-seed)*.74;
        p.xy=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*p.xy;
        N.xy=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*N.xy;
        P=current.xyz+p*current.w;
        vec4 mv=modelViewMatrix*vec4(P,1.);
        float fog=1.-smoothstep(4.,29.,-mv.z);
        float wave=depth-.019*(current.y+14.)+.036*seed;
        strength=(.28+.82*fog*fog)*smoothstep(.389,.612,wave)*
           (1.-smoothstep(.146,.39,ascent))*smoothstep(2.3,4.16,-mv.z);
        gl_Position=projectionMatrix*mv;
      }`,
      fragmentShader: `
      varying vec3 tone;
      varying float kind,strength,phase,beat,seed;
      varying vec2 st;
      varying vec3 N,P;
      void main(){
        float c=0.;
        if(kind<0.){
          float rim=pow(1.-min(1.,abs(dot(normalize(N),normalize(cameraPosition-P)))),3.);
          float arc=sin(25.133*st.x+.18*sin(st.y*5.7));
          float rib=exp(-arc*arc*74.);
          float edge=smoothstep(.88,1.,st.y);
          float lobe=exp(-abs(st.y-.38-.054*cos(25.133*st.x))*26.);
          c=(.139+.41*rim+.298*edge+.118*rib+.139*lobe+.101*beat)*(gl_FrontFacing?.63:1.);
        }else{
          c=(.15+.084*cos(21.*st.y+phase))*pow(1.-st.y,1.34);
          c*=1.-smoothstep(.19,.5,abs(st.x-.5));
        }
        vec3 tint=mix(tone, vec3(.829,.935,1.),.2*beat);
        gl_FragColor=vec4(tint,c*strength);
      }`,
    }),
  );
  drift.name = 'tidal-bloom';
  drift.material.forceSinglePass = true;
  drift.frustumCulled = false;
  drift.renderOrder = 0;
  scene.add(drift);
  const pool = routes.map((): SceneMarker => ({
    anchor: new T.Object3D(),
    pick: { kind: 'entry', index: 0 },
    size: 0,
    presence: 0,
  }));
  let previous = '';
  const gap = new T.Vector3();
  let delay = 0;
  const { smoothstep } = T.MathUtils;
  return (aspect: number, cue: CollectionCue, markers: SceneMarker[], dt: number, still: boolean) => {
    const page = cue.total + '/' + cue.start + '/' + cue.count + '/' + cue.section?.start + '/' + cue.section?.end;
    if (page !== previous) {
      // Let outgoing foreground animals clear the lane before the same
      // entry can reappear on the far side of the school.
      delay = previous && !still ? 0.61 : 0;
      previous = page;
      const indices = driftingEntries(cue.total, cue.start, cue.count, cue.section);
      geometry.instanceCount = indices.length;
      indices.forEach((ordinal, i) => {
        pool[i].pick = { kind: 'entry', index: ordinal };
        hue.setX(i, ((ordinal + 1) * 0.618034) % 1);
        const [r, g, b] = palette[ordinal % palette.length][0];
        shade.setXYZ(i, r, g, b);
      });
      hue.needsUpdate = true;
      shade.needsUpdate = true;
    }
    delay = still ? 0 : Math.max(0, delay - dt);
    drift.visible = geometry.instanceCount > 0 && depth.value > 0.31 && ascent.value < 0.39;
    if (!drift.visible) return;
    const width = T.MathUtils.lerp(0.305, 1, smoothstep(aspect, 0.46, 1.57));
    const t = time.value;
    const arrive = 1 - smoothstep(delay, 0, 0.156);
    const lifted = smoothstep(depth.value, 0.52, 0.98);
    for (let i = 0; i < geometry.instanceCount; i++) {
      const marker = pool[i],
        seed = hue.getX(i);
      const [x, y, z, r] = routes[i];
      const phase = seed * 2 * Math.PI;
      const p = marker.anchor.position;
      p.set(
        width * (x + 0.493 * Math.sin(phase + 0.345 * t + y * 0.26)),
        y + 0.271 * Math.sin(phase * 0.71 + 0.279 * t) + 0.1 * Math.sin(1.34 * t + phase) - 0.613 * (1 - lifted),
        z + 0.403 * Math.sin(0.284 * t + phase) + 1.284 * (1 - lifted),
      );
      gap.set(p.x - guide.x, p.y - guide.y, p.z - guide.z);
      const wake = (1 - smoothstep(gap.length(), 1.14, 3.83)) * smoothstep(guide.w, 0, 0.417);
      p.x += Math.tanh(gap.x * 1.128) * wake * 0.871 * width;
      p.y += 0.273 * wake;
      const radius = arrive * r * (0.742 + 0.258 * width);
      current.setXYZW(i, p.x, p.y, p.z, radius);
      marker.size = radius;
      marker.presence =
        arrive *
        smoothstep(depth.value - 0.019 * (p.y + 14) + 0.036 * seed, 0.389, 0.612) *
        (1 - smoothstep(ascent.value, 0.146, 0.39));
      markers.push(marker);
    }
    current.needsUpdate = true;
  };
}
