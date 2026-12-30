// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { strokeAngle, strokePower } from './wing';
import { gull, gullBody, gullSpan, type Gull } from './gull';
import type { MotionFrame } from '../scene';

export const flightFov = 45;
const { lerp, smootherstep: ease } = T.MathUtils;
const direction = new T.Vector3(0, 0, -1);
const ray = new T.Vector3();
const attitude = new T.Quaternion();
const tilt = new T.Euler();

// A bearing relative to the active camera. The two independently
// rendered valleys share this ray, including in reverse and mid-bank.
export interface Bearing {
  x: number;
  y: number;
  range: number;
  span: number;
  yaw: number;
  bank: number;
  pitch: number;
  noon: number;
  haze: number;
}
export function bearing(): Bearing {
  return { x: 0, y: 0, range: 0, span: 0, yaw: 0, bank: 0, pitch: 0, noon: 0, haze: 0 };
}

export function overRidge(p: Bearing, rise: number, walk: number, t: number, portrait: boolean) {
  const bank = ease(rise, 0.05, 0.418);
  const glide = ease(rise, 0.352, 0.771);
  const cross = ease(walk, 0.347, 0.994);
  const loose = 0.019 * Math.sin(0.61 * t + 0.14);
  p.x = 0.795 + 0.349 * (1 - cross) - 0.421 * bank + 0.168 * glide + loose;
  p.y = 0.194 + 0.07 * (1 - cross) + 0.126 * bank + 0.047 * glide + 0.014 * Math.cos(0.796 * t);
  p.range = 17.151 - 10.144 * bank - 2.2 * glide;
  p.span = (0.044 + 0.082 * cross + 0.253 * bank + 0.247 * glide) * (portrait ? 1.22 : 1);
  p.pitch = 0.03 + 0.12 * bank - 0.044 * glide;
  p.bank = 0.112 + 0.39 * bank - 0.21 * glide;
  p.yaw = 2.067 + 0.657 * bank - 0.359 * glide;
  p.noon = 1;
  p.haze = 0.326 - 0.164 * cross - 0.152 * bank;
}

export function towardCape(p: Bearing, down: number, walk: number, t: number) {
  const out = ease(down, 0.084, 0.656),
    sail = ease(down, 0.43, 0.935);
  p.x = 0.51 - 0.263 * out + 0.188 * sail + 0.094 * Math.cos(0.149 * t + 1.1) - 0.611 * walk;
  p.y = 0.438 - 0.259 * out + 0.043 * sail + 0.029 * Math.sin(0.493 * t) + 0.134 * walk;
  p.span = 0.496 - 0.367 * out - 0.064 * sail;
  p.range = 5 + 14 * out + 11 * sail;
  p.yaw = 0.392 + 0.497 * out - 0.543 * sail + 0.162 * Math.sin(t * 0.262);
  p.pitch = 0.253 - 0.369 * out + 0.147 * sail;
  p.bank = -0.173 - 0.238 * Math.sin(Math.PI * out) + 0.431 * sail;
  p.noon = 0;
  p.haze = 0.021 + 0.11 * out + 0.192 * sail;
}

export function blendBearing(a: Bearing, b: Bearing, k: number) {
  a.x = lerp(a.x, b.x, k);
  a.y = lerp(a.y, b.y, k);
  a.span = lerp(a.span, b.span, k);
  a.range = lerp(a.range, b.range, k);
  a.yaw = lerp(a.yaw, b.yaw, k);
  a.bank = lerp(a.bank, b.bank, k);
  a.pitch = lerp(a.pitch, b.pitch, k);
  a.noon = lerp(a.noon, b.noon, k);
  a.haze = lerp(a.haze, b.haze, k);
}

export function fly(a: Gull, p: Bearing, c: T.PerspectiveCamera, t: number, offset: number, energy = 0, still = false) {
  const phase = strokeAngle(t, offset);
  const pulse = strokePower(t, offset);
  const power = 0.005 + 0.933 * pulse + 0.045 * energy;
  const lift = Math.sin(0.611 * t + offset + 0.81) * 0.052;
  const rise = Math.sin(0.824 * t + 0.97 * offset) * 0.019;
  const height = (2 * p.range * Math.tan(c.fov * T.MathUtils.DEG2RAD * 0.5)) / c.zoom;
  const span = height * p.span * Math.min(1, c.aspect);
  const anchor = a.anchor;
  anchor.visible = p.span > 0.0005;
  if (!anchor.visible) return;
  anchor.position.set(
    height * (p.x - 0.5) * c.aspect,
    height * (0.5 - p.y) - 0.017 * power * span * Math.sin(phase - 0.68),
    -p.range,
  );
  ray.copy(anchor.position).normalize();
  anchor.quaternion.setFromUnitVectors(direction, ray).premultiply(c.quaternion);
  anchor.position.applyQuaternion(c.quaternion).add(c.position);
  tilt.set(
    p.pitch + rise,
    p.yaw + 0.083 * Math.sin(0.372 * t + offset),
    p.bank + lift + 0.023 * power * Math.cos(phase),
    'YXZ',
  );
  anchor.quaternion.multiply(attitude.setFromEuler(tilt));
  anchor.scale.setScalar(span / gullSpan);
  a.beat.set(phase, power, Math.cos(t * 0.746 + offset), 0.52 * Math.sin(0.874 * t + 0.1) + 0.42 * energy);
  const glance = ease(Math.sin(0.689 * t + offset + 0.3 * Math.sin(t * 0.391)), 0.153, 0.91);
  const blink = Math.abs(((t + 0.31 * offset + 3.946) % 6.781) - 3.39);
  a.gaze.set(
    0.127 * Math.sin(0.834 * t + offset) - 0.062 * glance,
    -0.58 * p.pitch - 0.184 * glance + 0.048 * Math.sin(0.543 * t + offset),
    -0.68 * (p.bank + lift),
    still ? 0 : 1 - ease(blink, 0.014, 0.094),
  );
  a.sun.set(lerp(-0.82, 0.313, p.noon), lerp(0.274, 0.914, p.noon), -0.516);
  a.sun.normalize().applyQuaternion(c.quaternion);
  a.weather.set(p.noon, p.haze, energy);
}

// Never swap a butterfly for a bird. The first gull crosses the far
// ridge while the meadow is still visible and rejoins the cape in dusk.
export function passingGull(scene: T.Scene, camera: T.PerspectiveCamera, land: 'ridge' | 'cape') {
  const bird = gull(scene, gullBody());
  const p = bearing();
  return (f: MotionFrame) => {
    const t = f.reduced ? 1.48 : f.time;
    const u = land === 'ridge' ? (f.crossing === 'rise' ? f.enter : 0) : f.crossing === 'descent' ? 1 - f.enter : 1;
    if (land === 'ridge') {
      overRidge(p, u, f.walk, t, camera.aspect < 0.94);
      p.span *= ease(f.walk, 0.361, 0.687);
    } else {
      towardCape(p, u, f.walk, t);
      // The other camera draws this bird in front of the live coastal
      // window until both projections meet above the headland.
      p.span *= Number(u >= 0.734) * (1 - ease(f.walk, 0.28, 0.675));
    }
    fly(bird, p, camera, t, 0, 0, f.reduced);
  };
}
