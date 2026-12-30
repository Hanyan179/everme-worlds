// SPDX-License-Identifier: AGPL-3.0-only
import { MathUtils, Vector4 } from 'three';

// Measure travel along the keel in the water's coordinate system. The
// mooring moves a few centimetres even at rest. A change of shot, paused
// tab or reduced-motion seek must not leave a streak across the inlet.
export function launchWake() {
  const strength = new Vector4();
  let last = -Infinity,
    x = 0,
    z = 0;
  function advance(time: number, atX: number, atZ: number, bearing: number, reduced = false) {
    const dt = time - last;
    const dx = atX - x,
      dz = atZ - z;
    const jump = Math.hypot(dx, dz);
    last = time;
    x = atX;
    z = atZ;
    if (reduced || dt < 0 || dt > 0.36 || jump > 4.8 || (dt === 0 && jump > 0.001)) {
      strength.set(0, 0, 0, 0);
      return;
    }
    if (dt === 0) return;
    const travel = dx * Math.cos(bearing) - dz * Math.sin(bearing);
    const speed = travel / dt;
    const evolve = (old: number, velocity: number) => {
      const target = MathUtils.smoothstep(velocity, 0.235, 3.76);
      const value = MathUtils.damp(old, target, target > old ? 8.61 : 1.97, dt);
      return value < 0.001 ? 0 : value;
    };
    const forward = evolve(strength.x, speed);
    const reverse = evolve(strength.y, -speed);
    // Let the wave train grow from the first metre actually travelled.
    // A reversal can leave a dying crest on each side of the hull.
    strength.set(
      forward,
      reverse,
      forward ? Math.min(14, strength.z + Math.max(0, travel)) : 0,
      reverse ? Math.min(14, strength.w + Math.max(0, -travel)) : 0,
    );
  }
  return { strength, advance };
}

// A low displacement hull has two spreading pressure crests and a quiet
// trough, with no propeller wash. In the spirit of the littoral study,
// the slopes perturb real reflections. Output XZ slope and foam energy.
export const launchWaves = `
uniform vec4 wash;
vec3 keelWaves(vec2 p,float sense,float reach,float time,float chop){
  float aft=2.32-sense*p.x;
  float back=max(.0,aft);
  float y=abs(p.y);
  float travel=smoothstep(-.09,.58,aft)*(1.-smoothstep(4.1,14.7,back));
  travel*=1.-smoothstep(reach+.59,reach+2.41,back);
  float crossWave=y-.262*back-.367*(1.-exp(-1.647*back))-.11*chop;
  float width=.066+.031*back;
  float phase=crossWave/width;
  float ridge=exp(-phase*phase);
  float echo=phase-2.68-.23*sin(1.66*time+back);
  float train=ridge+.361*exp(-echo*echo);
  float stroke=.78+.22*cos(3.67*back+1.747*time+.79*chop);
  float aftWave=smoothstep(3.76,5.17,aft)*exp(-.275*max(.0,aft-4.3));
  float trough=exp(-2.7*y*y)*aftWave;
  float slope=.187*phase*ridge+.043*sin(phase*3.7+time)*train;
  return vec3(sense*(.314*slope+.034*trough),sign(p.y)*slope,train*stroke+.217*trough)*travel;
}
vec3 hullWake(vec2 at,vec3 pose,float time,float chop){
  vec2 q=at-pose.xy;
  if(max(wash.x,wash.y)<.001 || dot(q,q)>203.)return vec3(.0);
  vec2 axis=vec2(cos(pose.z),-sin(pose.z));
  mat2 ship=mat2(axis,-axis.y,axis.x);
  vec2 p=q*ship;
  vec3 waves=vec3(.0);
  if(wash.x>.0)waves+=wash.x*keelWaves(p,1.,wash.z,time,chop);
  if(wash.y>.0)waves+=wash.y*keelWaves(p,-1.,wash.w,time,chop);
  return vec3(ship*waves.xy,waves.z);
}
`;
