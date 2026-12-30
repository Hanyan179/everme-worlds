// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { createEnsemble, type MotionFrame } from '../scene';
import { gull, gullBody } from './gull';
import { bearing, blendBearing, fly, overRidge, towardCape } from './passage';
import type { Light } from './sky';

const { lerp, smootherstep: ease } = T.MathUtils;
type Track = [x: number, y: number, depth: number, span: number];

// Keep open water beneath the birds. Each occupies a different turn in
// the same updraft, with a clear lane to bank and a separate hit area.
const currents: Track[][] = [
  [],
  [[0.55, 0.383, 5.7, 0.69]],
  [
    [0.608, 0.452, 5.9, 0.588],
    [0.269, 0.294, 9.7, 0.323],
  ],
  [
    [0.488, 0.411, 5.71, 0.525],
    [0.186, 0.261, 9.43, 0.262],
    [0.815, 0.517, 8.62, 0.339],
  ],
  [
    [0.459, 0.444, 6.09, 0.486],
    [0.164, 0.293, 9.2, 0.253],
    [0.79, 0.535, 8.17, 0.328],
    [0.702, 0.225, 11.72, 0.19],
  ],
  [
    [0.505, 0.429, 6.27, 0.457],
    [0.305, 0.213, 11.15, 0.248],
    [0.821, 0.514, 8.15, 0.328],
    [0.152, 0.471, 8.92, 0.286],
    [0.695, 0.256, 12.71, 0.19],
  ],
];
const portrait: Track[][] = [
  [],
  [[0.512, 0.415, 6.19, 0.814]],
  [
    [0.571, 0.457, 6.15, 0.692],
    [0.276, 0.28, 9.3, 0.427],
  ],
  [
    [0.502, 0.418, 6.47, 0.58],
    [0.249, 0.235, 9.4, 0.39],
    [0.755, 0.545, 8.9, 0.36],
  ],
];

export function migration(scene: T.Scene, camera: T.PerspectiveCamera, light: Light) {
  const body = gullBody();
  const cast = createEnsemble(scene, camera, 5, (group) => gull(group, body));
  const pose = bearing(),
    transfer = bearing();
  const wind = new T.Vector2(),
    eye = new T.Vector3();
  let turn = 0,
    glance = 0;
  return {
    targets: cast.targets,
    bank(pointer: T.Vector2) {
      wind.copy(pointer);
      turn = 1;
    },
    move(f: MotionFrame) {
      const t = f.reduced ? 1.48 : f.time;
      const tall = camera.aspect < 0.94;
      const height = f.viewportHeight ?? 900;
      const short = 1 - ease(height, 384, 671);
      // Return, station and trial controls occupy the upper corners.
      const rail = height <= 565 ? 137 : tall || height * camera.aspect < 768 ? 199 : 242;
      const boundary = Math.min(0.415, rail / height);
      const reserve = Math.max(0, boundary + 0.051 - 0.206);
      const w = f.walk,
        arc = Math.sin(w * Math.PI);
      const morning = light.noon.value;
      const rise = f.crossing === 'rise' ? 1 - f.enter : 1;
      const descent = f.crossing === 'descent' ? f.enter : 0;
      const active = Number((f.cue?.focus ?? -1) >= 0);
      glance = f.reduced ? active : T.MathUtils.damp(glance, active, 5.7, f.dt);
      turn = f.reduced ? 0 : Math.max(0, turn - 0.373 * f.dt);
      const impulse = Math.sin(Math.PI * turn);
      const glide = ease(w, 0.22, 0.94);
      const onWing = 0.055 * Math.sin(6.28 * w - 0.274) + 0.06 * arc;
      cast.frame(
        f,
        (a, m) => {
          const solo = m.count === 1,
            lead = m.slot === 0;
          const line = (tall ? portrait[m.count] : undefined) ?? currents[m.count];
          const [x, y, depth, size] = line[m.slot];
          const lane = solo ? y : y + reserve * T.MathUtils.clamp((0.59 - y) / 0.39, 0, 1);
          const base = m.layout(x, lane, depth, size * (1 + Number(solo) * 0.121 * arc));
          const side = 2 * T.MathUtils.smoothstep(base.x, 0.43, 0.57) - 1;
          const phase = m.ordinal * 2.317;
          const clock = phase + (0.458 + 0.084 * Math.sin(phase)) * t;
          const eddy = Math.sin(clock);
          const drift = lead ? 1 : -side;
          const bank = Math.sin(0.391 * t + 1.38 * phase);
          const aside = Math.max(0, glance - m.focus);
          const scatter = (1 - m.presence) * m.direction * (m.arriving ? 1 : -1);
          const amplitude = 1 - Math.min(0.82, 0.69 * m.hover + 0.82 * m.focus);
          pose.x =
            base.x +
            0.245 * scatter +
            (lead ? 0.032 : 0.026) * Math.cos(clock + 0.32) * amplitude +
            0.044 * impulse * wind.x -
            0.026 * f.pan;
          pose.x += (lead ? -0.046 : side * 0.015) * arc + 0.115 * side * aside;
          pose.y = base.y + (lead ? 0.022 : 0.021) * eddy * amplitude - 0.035 * impulse * wind.y + 0.019 * f.tilt;
          pose.y += 0.051 * short + 0.024 * arc - 0.022 * m.hover - 0.127 * aside - 0.084 * scatter;
          pose.range = base.z + 0.815 * arc + 2.84 * aside + 0.21 * eddy * amplitude;
          pose.span = base.w * (1 + 0.117 * arc - 0.148 * glide + 0.047 * Math.sin(0.32 * t + phase) + 0.103 * m.hover);
          pose.span *= (1 - 0.631 * aside) * (1 - 0.092 * short) * (0.878 + 0.122 * ease(camera.aspect, 0.92, 1.392));
          const wheel = lead ? glide : ease(w, 0.14 + 0.028 * m.slot, 0.82 + 0.043 * m.slot);
          const heading = lead ? 2.413 : 2.14 + 0.34 * Math.cos(phase);
          pose.pitch = 0.085 + 0.232 * wheel + 0.083 * Math.cos(phase + 0.492 * t);
          pose.yaw = lerp(heading, 0.386, wheel) + (lead ? 0.108 : 0.245) * Math.cos(phase + 0.317 * t);
          pose.bank =
            lerp(lead ? 0.294 : 0.278 * drift, -0.185, wheel) +
            (lead ? 0.118 : 0.273) * bank +
            onWing +
            0.492 * Math.sin(Math.PI * wheel) +
            0.254 * wind.x * impulse -
            0.088 * m.hover;
          pose.noon = morning;
          pose.haze = 0.017 + 0.031 * m.slot + 0.268 * aside;
          // The lone guide can take a wider banking line. A reader's
          // gliding bird keeps the same reachable lane as its neighbours.
          if (!f.cue?.count && lead) {
            const bank = Math.sin(0.924 * t + 0.71 + w * 3.67);
            pose.x += 0.064 * bank;
            pose.y -= 0.034 * Math.sin(1.123 * t + 2.87 * w);
            pose.bank += 0.176 * Math.cos(0.924 * t + 0.71 + w * 3.67);
            pose.yaw += 0.153 * bank;
            pose.span *= 0.929 + 0.054 * Math.cos(0.692 * t);
          }
          // Watch the beak turn toward the coast, then fall behind the
          // same pair of wings. A gust can still lift the windward wing
          // when the reader is alongside. The turn follows route distance.
          const wheelAtEye = ease(w, 0.165, 0.856);
          const lean = Math.sin(Math.PI * wheelAtEye);
          const gust = wind.x * impulse;
          pose.yaw = lerp(pose.yaw, 2.521 - 2.112 * wheelAtEye + 0.184 * f.pan + 0.191 * gust, m.focus);
          pose.bank = lerp(
            pose.bank,
            0.277 - 0.491 * wheelAtEye + 0.418 * lean - 0.141 * f.tilt + 0.371 * gust,
            m.focus,
          );
          pose.pitch = lerp(pose.pitch, 0.114 + 0.179 * wheelAtEye + 0.121 * wind.y * impulse, m.focus);
          if (rise < 1) {
            if (lead) {
              overRidge(transfer, rise, 1, t, tall);
              blendBearing(pose, transfer, 1 - ease(rise, 0.687, 1));
            } else {
              const loose = 1 - ease(rise, 0.54, 0.972);
              pose.x += side * loose * 0.462;
              pose.y -= loose * 0.151;
              pose.span *= 1 - loose;
            }
          }
          if (descent > 0) {
            if (lead) {
              towardCape(transfer, descent, 0, t);
              blendBearing(pose, transfer, ease(descent, 0, 0.374));
              if (descent >= 0.734) pose.span = 0;
            } else {
              // Separate turns, staggered by depth. The nearer birds
              // overtake the far pair on the way down to the water.
              const lag = 0.012 * (depth - 5);
              const follow = Math.max(0, descent - lag);
              const far = ease(follow, 0.414, 0.904);
              towardCape(transfer, follow, 0, t);
              transfer.x += (x - 0.5) * (0.834 - 0.515 * far) - 0.709 * far;
              transfer.y += (y - 0.414) * (0.439 - 0.278 * far) + 0.073 * far + 0.018 * eddy;
              transfer.span *= 1.28 * size * (1.92 - far);
              transfer.yaw = lerp(transfer.yaw, 1.05 + 0.191 * bank, far);
              transfer.bank += 0.26 * bank;
              transfer.haze += 0.491 * lag + 0.287 * far;
              blendBearing(pose, transfer, ease(follow, 0.061, 0.518));
            }
          }
          const entry = ease(m.presence, 0, 1);
          pose.span *= entry;
          pose.haze = lerp(0.81, pose.haze, entry);
          fly(a, pose, camera, t, lead ? 0 : phase, Math.max(m.hover, m.focus, impulse) * entry, f.reduced);
          // Use the physical sun between the two shared camera bearings.
          // At each handoff leave matching light on both copies of the bird.
          a.sun.lerp(light.sun.value, ease(rise, 0.687, 1) * (1 - ease(descent, 0, 0.374)));
          return 0.816 * a.anchor.scale.x;
        },
        (goal, pos, a) => {
          const distance =
            a.anchor.scale.x * (tall ? 4.89 / camera.aspect : Math.max(4.66, 6.08 / camera.aspect) + 0.274 * short);
          // Approach on the bird's actual bearing so the outer primaries
          // clear the edge even on the far side of the formation.
          eye.subVectors(camera.position, pos).normalize();
          eye.x += 0.051 * f.pan;
          eye.y += 0.031 + 0.042 * f.tilt;
          eye.normalize();
          goal.eye.copy(pos).addScaledVector(eye, distance);
          goal.aim.copy(pos);
          goal.x = tall ? 0.488 : 0.664 + 0.033 * ease(camera.aspect, 1.05, 1.57);
          goal.y = tall ? 0.284 : 0.46;
        },
      );
    },
  };
}
