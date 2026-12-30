import * as T from 'three';
import { createEnsemble, type MotionFrame } from '@/scenes/ensemble';
import { starLight, starCloud } from '../starlight';

const angles = [
  [0.21],
  [-0.47, 0.48],
  [0.09, 0.7, -0.62],
  [-0.185, 0.323, -0.706, 0.832],
  [0.04, 0.452, -0.381, 0.877, -0.811],
];

// All records share a thin stream of dust arcing below the event horizon.
// On approach, the dust resolves into individual streaks around each source.
function lightTrail(parent: T.Group, index: number, time: T.IUniform<number>) {
  const anchor = new T.Group();
  const shade =
    index === 3 ? new T.Vector3(1.04, 0.692, 0.592) : new T.Vector3(0.57 + 0.073 * index, 0.848 - 0.042 * index, 1.19);
  const { lamp, uniforms } = starLight(
    { u_time: time, u_opacity: { value: 1 }, u_pixelRatio: { value: 1 } },
    shade,
    index * 0.324,
  );
  lamp.scale.setScalar(1.39);
  const trail = starCloud(
    1280,
    32476 + index,
    time,
    (_, r, p, c) => {
      const angle = r() * 6.283185;
      const q = r() ** 2;
      p.set(r(), q * Math.sin(angle), q * Math.cos(angle));
      c.copy(shade).multiplyScalar(0.31 + 0.61 * r());
    },
    `
   float t=fract(p.x-time*(.069+b*.118));
   float k=t*t;
   float dir=sign(p.y);
   float r=drift*(.16+t*.33+.02*b);
   float theta=time*.38+9.*k+dir*3.14159;
   vec3 ring=vec3(cos(theta)*r,.36*sin(theta)*r,sin(theta)*r);
   p=vec3(k*.77,.131*k*k+.038*p.y*(.26+k),.068*p.z)-.004;
   p=mix(p,ring+vec3(.044*p.y,.059*p.z,.077*p.x),drift);
   energy=sin(3.14159*t)*(.85+.16*drift);
 `,
    5.4,
  );
  anchor.add(lamp, trail.cloud);
  parent.add(anchor);
  return { anchor, uniforms, trail };
}

export function lightEchoes(scene: T.Scene, camera: T.PerspectiveCamera, time: T.IUniform<number>) {
  const cloud = starCloud(
    6400,
    67182,
    time,
    (_, r, p, c) => {
      const u = r(),
        radius = r() ** 3;
      p.set(u, radius * (r() - 0.5), radius * (r() - 0.5));
      const spectrum = r();
      if (spectrum > 0.841) c.set(1, 0.73, 0.622);
      else c.set(0.518 + 0.435 * spectrum, 0.742 + 0.247 * spectrum, 1);
      c.multiplyScalar(0.418 + r() * 0.393);
    },
    `
    float age=fract(p.x-time*.027);
    float u=(2.*age-1.)*1.31;
    p=vec3(u*(2.88-1.95*drift),-1.255-.423*drift+.257*u+(.63+.072*drift)*u*u+.39*p.y,1.55-.91*u*u+.36*p.z);
    energy=.72*sin(age*3.14159);
 `,
    5.6,
  );
  scene.add(cloud.cloud);
  const traveller = new T.Vector3();
  const cast = createEnsemble(scene, camera, 5, (parent, index) => lightTrail(parent, index, time), false);
  return {
    targets: cast.targets,
    frame(f: MotionFrame) {
      const narrow = 1 - T.MathUtils.smoothstep(camera.aspect, 0.45, 1.55);
      const spread = 2.88 - 1.95 * narrow;
      cloud.drift.value = narrow;
      cloud.spread.value = 0.967;
      const frameAngle = 0.157 * f.walk;
      cloud.cloud.rotation.z = frameAngle;
      const follow = T.MathUtils.smootherstep(f.walk, 0.128, 0.329);
      const release = f.crossing === 'return' ? 1 - T.MathUtils.smoothstep(f.enter, 0.02, 0.39) : 1;
      cloud.strength.value = 1 - follow;
      cloud.cloud.visible = follow < 1;
      const height = 3.71 * Math.tan((camera.fov * Math.PI) / 360);
      cast.frame(
        f,
        (a, m) => {
          const amount = T.MathUtils.smootherstep(m.presence, 0, 1);
          const lane = m.layout(angles[m.count - 1][m.slot]).x;
          const phase = m.ordinal * 2.399963;
          const u =
            lane +
            (m.count > 3 ? 0.022 : 0.04) * Math.sin(f.time * 0.26 + phase) +
            (m.arriving ? 1 : -1) * (1 - amount) * 0.47 * m.direction +
            0.031 * f.walk;
          const x = u * spread,
            y = -1.255 - 0.423 * narrow + 0.257 * u + (0.63 + 0.072 * narrow) * u * u;
          const z = 1.55 - 0.91 * u * u;
          const zoom = 0.093 * m.focus + 0.087 * m.hover;
          a.anchor.position.set(
            x * Math.cos(frameAngle) - y * Math.sin(frameAngle),
            x * Math.sin(frameAngle) + y * Math.cos(frameAngle),
            z + zoom,
          );
          // Pieces that can be opened must not slip behind the near
          // plane. Their arc swings into the fall ahead of the reader.
          if (follow > 0) {
            const angle = u + (m.count > 3 ? 0.033 : 0.064) * Math.sin(f.walk * 6 + phase);
            traveller
              .set(
                angle * height * Math.min(camera.aspect * 0.857, 1.331),
                height * (-0.548 + 0.381 * u * u + 0.072 * Math.sin(phase + f.walk * 9)),
                -3.71 + zoom,
              )
              .applyQuaternion(camera.quaternion)
              .add(camera.position);
            a.anchor.position.lerp(traveller, follow);
          }
          const scale = (1 + 0.102 * Math.sin(phase) + 0.071 * narrow + zoom * 2) * (1 - 0.13 * follow);
          a.anchor.scale.setScalar(scale);
          a.anchor.rotation.set(
            0.17 * m.focus,
            0,
            Math.atan2(0.257 + (1.26 + 0.144 * narrow) * u, spread) + frameAngle,
          );
          a.uniforms.arrival.value = amount * release;
          a.uniforms.power.value = 0.967 + m.hover * 0.461;
          a.trail.strength.value = amount * release;
          a.trail.spread.value = 0.79;
          a.trail.drift.value = m.focus + 0.142 * m.hover;
          // Keep neighbouring lights addressable even when perspective
          // magnifies their trails. The shared picker enforces a 44 px minimum.
          return (m.count === 1 ? 0.258 : m.count > 3 ? 0.125 : 0.149) * scale;
        },
        (goal, p) => {
          const z = camera.aspect < 0.94 ? Math.max(2.09, 1.48 / camera.aspect) : 1.69;
          goal.eye.set(p.x + 0.19 + f.pan * 0.096, p.y + 0.263 + 0.21 * f.tilt, p.z + z);
          goal.aim.copy(p);
        },
      );
    },
  };
}
