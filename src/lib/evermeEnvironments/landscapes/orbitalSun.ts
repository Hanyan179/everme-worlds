// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

// Sample chords of the rising disc as in the gallery's first-light study.
// This is an illustrated orbit. Coordinates use the same perspective plane
// as paintSky, so the colour on a sail is exactly that of its visible sun.
export function orbitalSun() {
  const disc = { value: new T.Vector4() };
  const direct = { value: new T.Vector3() };
  const radius = 0.0064;
  const bands = Array.from({ length: 13 }, (_, i) => {
    const y = (i - 6) / 6.5;
    return { height: radius * y, area: Math.sqrt(1 - y * y) };
  });
  const total = bands.reduce((sum, b) => sum + b.area, 0);
  return {
    uniforms: { disc, direct },
    update(walk: number, aspect: number) {
      const x = Math.min(0.387, 0.237 * aspect) - 0.031 * walk;
      const limb = -0.238 + 0.22 * x - 0.244 * x * x - 0.038 * walk;
      const height = -0.012 + 0.047 * T.MathUtils.smootherstep(walk, 0.016, 0.871);
      disc.value.set(x, limb + height, height, radius);
      const sun = direct.value.set(0, 0, 0);
      for (const band of bands) {
        const clearance = height + band.height;
        if (clearance <= 0) continue;
        const air = Math.exp(-clearance / 0.0127);
        const weight = band.area / total;
        sun.x += weight * Math.exp(-0.33 * air);
        sun.y += weight * Math.exp(-1.76 * air);
        sun.z += weight * Math.exp(-4.32 * air);
      }
    },
  };
}

// The comet's projected nucleus and the moving highlight in the dust
// are the same bearing, including when the visitor reverses in flight.
export const cometBearing = (phase: number) => 2.607 + 6.027 * T.MathUtils.smoothstep(phase, 0.07, 0.963);
