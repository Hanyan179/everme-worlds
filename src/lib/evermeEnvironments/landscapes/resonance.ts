import * as T from 'three';
import { createEnsemble, type MotionFrame } from '@/scenes/ensemble';
import { starLight, starCloud } from '../starlight';

// One short trail for a visible interest. It runs from the observer at
// the centre to the actual, moving companion, never to a label or a proxy.
function thread(parent: T.Group, destination: T.Vector3, tint: T.Vector3) {
  const length = 396;
  const knots = new Float32Array(length * 3);
  for (let i = 0; i < length; i++) {
    knots[3 * i] = (i + 0.5) / length;
    knots[3 * i + 1] = Math.sin(i * 731.472);
    knots[3 * i + 2] = Math.sin(i * 135.8) * Math.cos(i * 849.417);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(knots, 3));
  const activity = { value: new T.Vector3() };
  const dots = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms: { activity, seat: { value: destination }, tint: { value: tint } },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
    uniform vec3 seat,tint,activity;
    varying vec3 light;
    void main(){
      float u=position.x;
      vec3 v=seat*u;
      vec3 tangent=vec3(-seat.y,seat.x,.13);
      float lift=sin(3.141592*u);
      v+=tangent*lift*(.123+.009*position.y*position.z);
      v.z+=.13*lift;
      vec4 mv=modelViewMatrix*vec4(v,1.);
      float echo=exp(-abs(activity.x-u)*26.);
      float trail=exp(-abs(activity.x-.071-u)*7.)*smoothstep(-.023,.013,activity.x-u);
      float intensity=lift*(.31*trail+echo*1.27+.17*activity.z)*activity.y;
      light=mix(tint,vec3(1.,.98,.95),echo*.81)*intensity;
      gl_PointSize=clamp((16.+17.*echo)/max(1.,-mv.z),1.42,6.3);
      gl_Position=projectionMatrix*mv;
    }`,
      fragmentShader: `varying vec3 light;
    void main(){
       vec2 p=gl_PointCoord*2.-1.;
       gl_FragColor=vec4(light,exp(-3.51*dot(p,p)));
    }`,
    }),
  );
  dots.frustumCulled = false;
  dots.visible = false;
  parent.add(dots);
  return (at: number, brightness: number, linger: number) => {
    dots.visible = brightness > 0.003;
    activity.value.set(at, brightness, linger);
  };
}

// Standing pairs in the halo. The smaller companion comes around the primary
// when the parent is approached. Dust on the facing sides follows their motion.
function binary(parent: T.Group, index: number, time: T.IUniform<number>) {
  const anchor = new T.Group();
  const tint = index % 2 === 0 ? new T.Vector3(1, 0.709, 0.459) : new T.Vector3(0.432, 0.768, 1);
  const opacity = { value: 1 };
  const optics = { u_time: time, u_opacity: opacity, u_pixelRatio: { value: 1 } };
  const primary = starLight(optics, tint, 0.92841 * index);
  const second = starLight(optics, new T.Vector3(0.69, 0.84, 1), 0.253 * index);
  primary.lamp.scale.setScalar(2.28);
  second.lamp.scale.setScalar(0.981);
  const stream = starCloud(
    1700,
    2345 + index,
    time,
    (_, rng, p, c) => {
      const u = rng();
      const theta = u * 13.3;
      const radius = 0.2 + 0.43 * u + (rng() - 0.5) * 0.12;
      p.set(radius * Math.cos(theta), radius * Math.sin(theta), 0.106 * (rng() - 0.5));
      c.copy(tint).multiplyScalar(0.28 + 0.42 * rng());
    },
    `
  float theta=-.284*time;
  p.xy=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*p.xy;
  p.y*=.53;
 `,
    7,
  );
  anchor.add(primary.lamp, second.lamp, stream.cloud);
  parent.add(anchor);
  return { anchor, primary, second, opacity, stream, illuminate: thread(parent, anchor.position, tint) };
}
const wide = [
  [-0.222, -0.152],
  [0.282, 0.196],
  [0.581, -0.186],
  [-0.607, 0.173],
  [0.036, -0.427],
];
const slim = [
  [-0.423, -0.237],
  [0.353, 0.318],
  [0.422, -0.143],
];
export function stellarNotes(scene: T.Scene, camera: T.PerspectiveCamera, time: T.IUniform<number>) {
  const cast = createEnsemble(scene, camera, 5, (parent, i) => binary(parent, i, time), false);
  return {
    targets: cast.targets,
    frame(f: MotionFrame, pulse: number) {
      const aspect = camera.aspect;
      const portrait = aspect < 0.94;
      const distance = camera.position.z;
      cast.frame(
        f,
        (a, m) => {
          const position = (portrait ? slim : wide)[m.slot] ?? wide[m.slot];
          const step = m.layout(position[0], position[1], m.ordinal * 2.39996);
          const away = (1 - m.presence) * (m.arriving ? 1 : -1) * m.direction;
          const theta = step.z + f.time * 0.262 + f.walk * 0.63;
          const lift = Math.sin(theta);
          const z = 0.92 + 0.3 * lift + m.hover * 0.15 + 0.31 * m.focus;
          const h = (distance - z) * 0.393;
          const scale = Math.min(1.03, h * 0.248) * (0.932 + 0.077 * Math.cos(step.z));
          a.anchor.position.set(
            (step.x + lift * 0.033 + away * 0.42) * h * Math.min(aspect, 1.71) - 0.47 * (portrait ? 0 : 1),
            (step.y + 0.037 * Math.cos(theta) + 0.249 * away) * h - 0.32,
            z,
          );
          const selected = Math.max(m.hover, m.focus);
          const tick = (f.time * 0.131 + m.slot / Math.max(m.count, 2)) % 1;
          const whisper = f.reduced ? 0 : Math.max(0, Math.sin(Math.PI * Math.min(tick * 4, 1))) * 0.51;
          const reply = pulse > 0 ? Math.sin(Math.PI * pulse) : 0;
          const rise = T.MathUtils.smoothstep(selected, 0, 0.96);
          const at = pulse > 0 ? (1 - pulse) * 1.6 - 0.087 * m.slot : selected > 0.04 ? rise : tick * 5 - 0.14;
          const presence = m.presence * (1 - T.MathUtils.smoothstep(f.enter, 0.001, 0.532));
          a.illuminate(at, Math.max(whisper, reply, selected) * presence, selected);
          const light = 1 + 0.31 * m.hover + 0.53 * m.focus + 0.67 * reply + 0.324 * whisper;
          a.anchor.scale.setScalar(scale * (0.94 + 0.126 * light));
          a.anchor.rotation.z = 0.352 + 0.312 * Math.sin(theta * 0.72);
          a.primary.uniforms.power.value = light;
          // Signals must have left the lens before the dark centre appears.
          const visible =
            f.crossing === 'clock' ? m.presence * (1 - T.MathUtils.smoothstep(f.enter, 0.033, 0.298)) : m.presence;
          a.opacity.value = visible;
          a.stream.strength.value = visible * light * 0.795;
          const phi = theta * 2.4;
          const r = 0.271 + 0.136 * m.focus;
          a.second.lamp.position.set(r * Math.cos(phi), r * 0.51 * Math.sin(phi), r * 0.73 * Math.sin(phi));
          return scale * 0.386;
        },
        (goal, p) => {
          const depth = portrait ? Math.max(3.21, 2.12 / aspect) : 2.86;
          goal.eye.set(p.x - 0.581 + 0.42 * f.pan, p.y + 0.113 + 0.196 * f.tilt, p.z + depth);
          goal.aim.copy(p);
        },
      );
    },
  };
}
