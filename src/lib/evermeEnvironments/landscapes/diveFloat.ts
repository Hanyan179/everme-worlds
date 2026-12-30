// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { RoomFurniture } from '../roomGeometry';
import type { CollectionCue, SceneTarget } from '@/scenes/scene';
import { palette } from '@/scenes/ocean/echoColors';
import { silverFish } from '@/scenes/ocean/shoals';
import { apparentDepth } from '@/scenes/ocean/eagleRay';
import { random } from './common';

export const floatCenter = new T.Vector3(-1.013, 0.616, -27.195);

// One listening entry at a time. No title, reference, URL or text
// needs to enter the renderer. The reader resolves the selection.
// Its mooring stays put while small waves rock the bell and its cage.
export function diveFloat(scene: T.Scene, time: T.IUniform<number>) {
  const rig = new RoomFurniture();
  const paint = rig.finish(0xe43d1d, 0.56),
    enamel = rig.finish(0xfff0cb, 0.63),
    brass = rig.finish(0xb57532, 0.37, 0.377),
    iron = rig.finish(0x233235, 0.54, 0.205);
  const lamp = rig.own(new T.MeshBasicMaterial({ color: 0xffde83 }));
  const buoy = rig.group;
  buoy.name = 'dive-float';
  const rim = (y: number, r: number, wire: number, mat: T.Material) => {
    rig.mesh(new T.TorusGeometry(r, wire, 7, 42), mat, [0, y, 0]).rotation.x = Math.PI / 2;
  };
  rig.turned(
    [
      [0.04, -0.36],
      [0.22, -0.24],
      [0.351, -0.082],
      [0.401, 0.056],
      [0.377, 0.17],
      [0.253, 0.26],
      [0, 0.26],
    ],
    paint,
    [0, 0, 0],
  );
  rim(0.038, 0.391, 0.023, iron);
  rim(0.262, 0.249, 0.013, brass);
  rig.turned(
    [
      [0.362, 0.184],
      [0.305, 0.229],
    ],
    enamel,
    [0, 0, 0],
  );
  rig.turned(
    [
      [0.193, 0.26],
      [0.157, 0.324],
      [0.121, 0.677],
      [0, 0.68],
    ],
    enamel,
    [0, 0, 0],
  );
  rig.turned(
    [
      [0.174, 0.25],
      [0.17, 0.429],
      [0.152, 0.466],
      [0.144, 0.516],
    ],
    paint,
    [0, 0, 0],
  );
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const u = Math.sin(a),
      v = Math.cos(a);
    if (i % 2 === 0) rig.rod([0.22 * u, 0.247, 0.22 * v], [0.12 * u, 0.731, 0.12 * v], 0.013, paint);
    rig.mesh(new T.SphereGeometry(0.016, 8, 6), iron, [0.244 * u, 0.261, 0.244 * v]);
  }
  rim(0.657, 0.151, 0.017, paint);
  rig.rod([0, 0.667, 0], [0, 0.713, 0], 0.176, paint);
  rig.rod([0, 0.718, 0], [0, 0.825, 0], 0.079, lamp);
  rig.turned(
    [
      [0.159, 0.82],
      [0.126, 0.876],
      [0.105, 0.909],
      [0.082, 0.976],
      [0, 0.99],
    ],
    brass,
    [0, 0, 0],
  );
  rig.mesh(new T.TorusGeometry(0.053, 0.012, 6, 24), brass, [0, 1.03, 0]);
  rim(0.752, 0.106, 0.009, brass);
  rig.batch();
  for (const m of [paint, enamel, brass, iron, lamp]) m.toneMapped = false;
  paint.emissive.setHex(0x8e1a04);
  paint.emissiveIntensity = 0.414;
  brass.emissive.setHex(0x572403);
  brass.emissiveIntensity = 0.441;
  enamel.emissive.setHex(0x7f754d);
  enamel.emissiveIntensity = 0.46;
  scene.add(buoy);
  const rand = random(571);
  // Surface fry have real depth and steering. The small school turns
  // aside before the ray comes up to the gunwale.
  const group = silverFish();
  const count = 74;
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < count * 4; i++) seeds[i] = rand();
  group.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 4));
  group.instanceCount = count;

  const guide = { value: new T.Vector3() };
  const strength = { value: 0 };
  const fry = new T.Mesh(
    group,
    new T.ShaderMaterial({
      uniforms: { time, guide, center: { value: floatCenter }, strength },
      vertexShader: `
   uniform float time,strength;
   uniform vec3 center,guide;
   attribute vec4 seed;
   varying vec3 light,skin;varying float softness;
   void main(){
     float phase=seed.x*6.283+time*.701+1.28*seed.w;
     skin=position;
     float t=phase-.256*sin(phase*2.);
     float u=cos(t),v=sin(t);
     vec3 p=center+vec3(-.701+u*(1.56+seed.y*.91),-.83-.31*seed.z+.103*cos(phase*3.13),v*(.53+seed.y*.89)+.571*seed.z);
     vec2 alarm=p.xz-guide.xz;
     float avoid=1.-smoothstep(.51,1.96,length(alarm));
     p.xz+=.987*avoid*alarm/max(.07,length(alarm));
     vec2 heading=normalize(vec2(-v*(1.56+seed.y*.91),u*(.53+seed.y*.89))+.48*avoid*alarm);
     float wave=sin(13.7*time+seed.x*33.+position.x*6.8);
     float size=.168+.164*seed.w;
     vec2 local=size*vec2(position.x,position.z*1.491+.134*wave*smoothstep(-.08,.514,-position.x));
     p.xz+=mat2(heading,vec2(-heading.y,heading.x))*local*(.88+.48*seed.w);
     p.y=(p.y+size*(position.y+.038*sin(t*2.3)))*${apparentDepth};
     p.xz+=vec2(sin(p.z*8.+time),cos(9.*p.x-time))*.018;
     softness=smoothstep(.514,1.83,distance(cameraPosition,p));
     float q=(cameraPosition.y-.073)/max(.27,cameraPosition.y-p.y);
     p=mix(cameraPosition,p,clamp(q,.0,1.));
     float glint=pow(.5+.5*sin(t*5.+time*2.51+seed.y),6.);
     float bright=step(.684,seed.w);
     float fin=1.-smoothstep(-.385,-.295,position.x);
     float side=1.-smoothstep(.0,.068,abs(position.z));
     light=mix(vec3(.139,.349,.397),vec3(.99,.671,.155),bright);
     light*=.58+.51*side+(.13+.22*fin)*normal.y;
     light+=vec3(.743,.919,.864)*glint*(.293+.521*side);
     light=mix(light,vec3(.134,.683,.702),.081+.167*fin);
     gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
      fragmentShader: `
    uniform float strength; varying vec3 light,skin; varying float softness;
    void main(){
      float eye=1.-smoothstep(.016,.031,length(vec2(.305-skin.x,abs(skin.z)-.046)));
      float scales=1.-smoothstep(.004,.016,abs(skin.x-.236+skin.z*skin.z*2.2));
      float flash=1.-smoothstep(0.,.012,abs(skin.z-.019*cos(skin.x*7.)));
      vec3 fish=light*(1.-.68*eye-.383*scales)+vec3(.35,.64,.72)*flash;
      gl_FragColor=vec4(fish,strength*.85*softness);
    }`,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
    }),
  );
  fry.material.forceSinglePass = true;
  fry.name = 'shoal-by-the-buoy';
  fry.layers.set(1);
  fry.frustumCulled = false;
  fry.renderOrder = 2;
  scene.add(fry);
  const tether = new T.Vector3(0, -1, 0);
  const anchor = new T.Object3D();
  anchor.position.y = 0.51;
  buoy.add(anchor);
  const target: SceneTarget = { anchor, size: 0.49, slot: 0, presence: 0 };
  const color = new T.Color();
  return {
    target,
    tether,
    update(at: number, dive: number, ray: T.Vector3, cue?: CollectionCue) {
      const t = time.value;
      const present = !!cue?.count;
      buoy.visible = present;
      target.presence = present && dive === 0 ? T.MathUtils.smoothstep(at, 0.596, 0.762) : 0;
      if (present) {
        const ordinal = cue.start;
        const [tint, lip] = palette[ordinal % palette.length];
        const glow = 0.5 + 0.5 * Math.sin(1.74 * t + ordinal * 2.39996);
        color.fromArray(tint);
        lamp.color.copy(color).multiplyScalar(1.65 + glow * 1.15);
        enamel.emissive.copy(color).multiplyScalar(0.51 + 0.28 * glow + (cue.hover === 0 ? 0.42 : 0));
        paint.emissive.fromArray(lip).multiplyScalar(0.125 + 0.137 * glow);
        tether.copy(floatCenter);
      } else tether.y = -1;
      buoy.position.copy(floatCenter);
      buoy.position.y = 0.026 + 0.046 * Math.sin(t * 1.68) + 0.029 * Math.cos(t * 2.427);
      buoy.rotation.set(0.082 * Math.sin(t * 1.89), 0.791 + 0.058 * Math.sin(t * 0.94), 0.109 * Math.cos(t * 1.317));
      guide.value.copy(ray);
      strength.value = T.MathUtils.smoothstep(at, 0.417, 0.631) * (1 - T.MathUtils.smoothstep(dive, 0.05, 0.452));
      fry.visible = strength.value > 0.001;
    },
  };
}
