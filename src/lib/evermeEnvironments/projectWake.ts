import * as T from 'three';
import { starCloud, starLight, type OpticalUniforms } from './starlight';

export type { OpticalUniforms };

export function projectSeed(id: string) {
  let hash = 2166136261;
  for (const ch of id) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

/** Each work is a small condensation of the luminous material in the tail.
 * Positions are still provided by the publication's existing flight paths. */
export function createProjectShuttle(optics: OpticalUniforms, id: string) {
  const group = new T.Group();
  const seed = projectSeed(id);
  const tint = seed < 0.33 ? new T.Vector3(1, 0.672, 0.386) : new T.Vector3(0.38 + seed * 0.19, 0.76, 1.26);
  const { lamp, uniforms } = starLight(optics, tint, seed);
  lamp.scale.setScalar(2.07);
  group.add(lamp);
  const dust = starCloud(
    680,
    Math.floor(seed * 4294967296),
    optics.u_time,
    (_, rng, p, light) => {
      const k = rng();
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 2.2) * (0.15 + 0.31 * k);
      p.set(k, Math.cos(a) * r, Math.sin(a) * r);
      light.copy(tint).multiplyScalar(0.38 + rng() * 0.77);
    },
    `
    float u=fract(p.x+time*(.14+.09*b));
    p.x=u*2.7-.06;
    p.yz*=.24+u*.95;
    p.y+=(.063*sin(6.*u-time*.8+drift*6.)+.16*(drift-.5))*u;
    p.z-=u*.42;
    energy=(1.-smoothstep(.0,1.,u))*smoothstep(.0,.076,u);
  `,
    10,
  );
  dust.drift.value = seed;
  dust.cloud.onBeforeRender = (renderer) => {
    dust.strength.value = uniforms.power.value * uniforms.arrival.value * optics.u_opacity.value;
    dust.spread.value = 0.61;
    dust.cloud.material.uniforms.pixels.value = renderer.domElement.height / 800;
  };
  group.add(dust.cloud);
  return {
    seed,
    group,
    strength: uniforms.power,
    arrival: uniforms.arrival,
    dispose() {
      lamp.material.dispose();
      lamp.geometry.dispose();
      dust.cloud.geometry.dispose();
      dust.cloud.material.dispose();
    },
  };
}
