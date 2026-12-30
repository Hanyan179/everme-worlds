// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { oarTurns } from '../voyage';
import { GLSL_NOISE } from './climate';
import { RoomFurniture } from './roomGeometry';

// The five strokes at the jetty finish before the visitor takes the
// channel. Rest the oars again before leaning out to follow the ray.
function channelStroke(walk: number) {
  const pull = T.MathUtils.smootherstep(walk, 0, 0.093) * (1 - T.MathUtils.smootherstep(walk, 0.651, 0.761));
  const phase = 6 * T.MathUtils.clamp((walk - 0.047) / 0.628, 0, 1);
  return { pull, phase };
}

// Both banks draw the same boat. Oarlocks are rigid in the hull's frame,
// while the narrow wake stays level with the sea through pitch and roll.
export function fitOars(boat: T.Group, parent: T.Object3D, waterY: number) {
  const spar = new RoomFurniture();
  const timber = spar.finish(0x9f5724, 0.51);
  const brass = spar.finish(0xe2b36a, 0.29, 0.48);
  const grip = spar.finish(0x553626, 0.74);
  const cream = spar.finish(0xf2ddba, 0.53);
  const pine = spar.finish(0xc48649, 0.57);
  const handle = (z0: number, z1: number, r: number, mat: T.Material) => spar.rod([0, 0, z0], [0, 0, z1], r, mat);
  handle(-0.62, -0.327, 0.036, grip);
  handle(-0.615, -0.6, 0.039, brass);
  handle(-0.335, 1.38, 0.033, timber);
  handle(-0.341, -0.306, 0.037, brass);
  for (let n = 0; n < 10; n++) handle(-0.563 + n * 0.019, -0.555 + n * 0.019, 0.0364, timber);
  handle(-0.052, 0.134, 0.04, grip);
  handle(-0.073, -0.049, 0.046, brass);
  handle(0.134, 0.143, 0.044, brass);
  spar.box([0, 0, 1.523], [0.05, 0.154, 0.678], pine, 0.023);
  spar.box([0, 0, 1.791], [0.053, 0.157, 0.041], cream, 0.012);
  spar.batch();
  const pair = [spar.group, spar.group.clone()];
  pair.forEach((oar, i) => {
    const sign = i === 0 ? -1 : 1;
    oar.name = i === 0 ? 'port-oar' : 'starboard-oar';
    oar.position.set(1.136, 0.794, sign * 0.662);
    oar.scale.z = sign;
    boat.add(oar);
  });

  const clock = { value: 0 },
    speed = { value: 0 },
    dipped = { value: 0 };
  const blade = { value: [new T.Vector3(), new T.Vector3()] };
  const up = new T.Vector3(0, 1, 0);
  const foam = new T.Mesh(
    new T.PlaneGeometry(9, 7),
    new T.ShaderMaterial({
      uniforms: { clock, speed, dipped, blade },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 p;
    void main(){
      p=position.xy*vec2(1.,-1.)-vec2(1.26,0.);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader:
        GLSL_NOISE +
        `
    varying vec2 p;uniform float clock,speed,dipped;uniform vec3 blade[2];
    void main(){
      float swell=evNoise2(p*vec2(1.41,7.)+clock*.75);
      float froth=evNoise2((p+vec2(clock*1.08,.23*swell))*vec2(13.,64.));
      // Both banks now follow the two physical blades. The hull's
      // longer-lived wake is part of the sea, independent of the oars.
      float ripples=0.;
      for(int i=0;i<2;++i){
        vec2 d=p-blade[i].xz;
        float contact=1.-smoothstep(-.016,.171,blade[i].y);
        float wave=length(d*vec2(.89,1.18))-.042*froth;
        float crest=.21+.294*(1.-dipped);
        float lip=exp(-abs(wave-crest)*47.)+.317*exp(-abs(wave-crest-.162)*37.);
        ripples+=contact*(lip+1.19*exp(-wave*6.7));
      }
      float f=ripples*smoothstep(.128,.866,froth)*speed;
      gl_FragColor=vec4(.631,.862,.983,f*.723);
    }`,
    }),
  );
  foam.rotation.order = 'YXZ';
  foam.name = 'oar-wake';
  foam.rotation.x = -Math.PI / 2;
  foam.renderOrder = 4;
  parent.add(foam);
  let previous = 0,
    last = -1;
  return (seconds: number, t: number, walk = 0, reduced = false) => {
    const channel = channelStroke(walk);
    const turns = oarTurns(t) + channel.phase;
    const stroke = turns * Math.PI * 2;
    const dip = 0.5 - 0.5 * Math.cos(stroke);
    const ready = Math.max(
      channel.pull,
      T.MathUtils.smootherstep(t, 0.229, 0.326) * (1 - T.MathUtils.smootherstep(t, 0.725, 0.876)),
    );
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1;
      const oar = pair[i];
      const yaw = 0.641 * Math.cos(stroke - 0.66);
      const pitch = 0.114 + 0.511 * dip;
      oar.rotation.set(pitch * sign, T.MathUtils.lerp(-1.571, yaw, ready) * sign, 0.046 * Math.cos(stroke), 'YXZ');
      oar.position.set(0.513 + 0.623 * ready, 0.556 + 0.238 * ready, sign * (0.732 - 0.07 * ready));
      if (ready > 0) {
        const tip = blade.value[i];
        tip
          .set(0, 0, sign * 1.72)
          .applyQuaternion(oar.quaternion)
          .add(oar.position);
        tip.applyQuaternion(boat.quaternion).applyAxisAngle(up, -boat.rotation.y);
        tip.y += boat.position.y - waterY;
      }
    }
    const dt = seconds - last;
    const change = Math.abs(turns - previous);
    if (reduced || dt < 0 || dt > 0.36 || change > 1.41 || (dt === 0 && change > 0)) {
      speed.value = 0;
    } else if (dt > 0) {
      const velocity = Math.min(1, (1.67 * change) / dt);
      speed.value = T.MathUtils.damp(speed.value, velocity, velocity > speed.value ? 14 : 3.57, dt);
    }
    clock.value = seconds;
    dipped.value = dip;
    foam.visible = ready > 0.001 && speed.value > 0.002;
    foam.rotation.y = boat.rotation.y;
    foam.position.set(
      boat.position.x - 1.26 * Math.cos(boat.rotation.y),
      waterY + 0.024,
      boat.position.z + 1.26 * Math.sin(boat.rotation.y),
    );
    previous = turns;
    last = seconds;
    return channel.pull * Math.sin(stroke);
  };
}
