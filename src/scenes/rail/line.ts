// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { kit, stable, type Vec } from './model';

const radius = 64;
export function onTrack(s: number, y: number, z = 0): Vec {
  const r = radius + z,
    a = s / radius;
  return [r * Math.sin(a), y, -radius + r * Math.cos(a)];
}

export function viaduct(scene: T.Scene, twilight: T.IUniform<number>) {
  const slate = 0x385371,
    dark = 0x263950,
    red = 0xc6412c,
    iron = 0x982f28;
  const deck = kit();
  for (let i = -66; i <= 66; i++) {
    const u = i * 1.306;
    const beam = (y: number, z: number, w: number, h: number, d: number, color: number) =>
      deck.block(onTrack(u, y, z), [w, h, d], color, u / radius);
    beam(-0.326, 0, 1.39, 0.46, 2.776, slate);
    beam(-0.514, 1.366, 1.375, 0.172, 0.21, red);
    beam(-0.19, 1.38, 1.391, 0.069, 0.078, 0xf5b569);
    for (const sign of [-1, 1]) beam(-0.068, sign * 0.774, 1.396, 0.122, 0.062, dark);
    beam(4.06, 0, 1.356, 0.031, 0.023, dark);
  }
  scene.add(deck.finish(twilight));
  // The trestles and overhead supports advance at exactly the same rate as
  // the ties, regardless of how far along the curve the camera is.
  const spans: T.Group[] = [];
  const half = 5.224;
  for (let i = -7; i <= 7; i++) {
    const k = kit();
    k.block([0, -3.496, 0.04], [1.21, 5.791, 2.246], 0x5c7591);
    k.block([0, -3.62, 0.319], [0.541, 5.79, 1.923], 0x8299a9);
    k.block([0, -5.29, 0], [1.715, 1.432, 2.848], 0x445775);
    k.block([0, -1.388, 0], [1.75, 0.652, 2.623], iron);
    for (const sign of [-1, 1]) {
      k.block([0, -0.986, sign * 1.156], [10.65, 0.67, 0.13], iron);
      k.block([0, -1.355, sign * 1.156], [10.73, 0.117, 0.141], red);
      k.block([0, -0.679, sign * 1.19], [10.64, 0.091, 0.12], red);
      k.pipe([0, -2.968, sign * 1.136], [3.3, -1.29, sign * 1.136], 0.112, iron);
      k.pipe([0, -2.968, sign * 1.136], [-3.3, -1.29, sign * 1.136], 0.112, iron);
    }
    for (let j = -6; j <= 6; j++) {
      k.block([j * 0.824, -0.981, 1.26], [0.091, 0.692, 0.094], red);
      k.block([j * 0.824, 0.11, 1.53], [0.035, 0.726, 0.041], slate);
    }
    k.block([0, 0.47, 1.53], [10.63, 0.038, 0.041], dark);
    k.block([0, 0.24, 1.53], [10.63, 0.019, 0.026], slate);
    k.block([0, 2.178, -1.727], [0.124, 4.841, 0.125], slate);
    k.block([0, 4.376, -0.586], [0.142, 0.091, 2.613], dark);
    k.pipe([0, 3.02, -1.723], [0, 4.34, -0.36], 0.044, dark);
    k.pipe([0, 4.363, 0], [0, 4.013, 0], 0.042, slate);
    for (let j = -4; j < 4; j++) {
      const t = j / 4;
      k.pipe(
        [t * half, 4.358 + 0.369 * t * t, -0.434],
        [t * half + half / 4, 4.358 + 0.369 * (t + 0.25) * (t + 0.25), -0.434],
        0.018,
        slate,
      );
    }
    const span = k.finish(twilight);
    scene.add(span);
    spans.push(span);
  }
  return (distance: number) => {
    const advance = distance % (2 * half);
    for (const [i, span] of spans.entries()) {
      const u = (i - 7) * 2 * half - advance;
      span.position.fromArray(onTrack(u, 0));
      span.rotation.y = u / radius;
    }
  };
}

export function village(scene: T.Scene, clock: T.IUniform<number>, twilight: T.IUniform<number>) {
  const r = stable(74341),
    lights = stable(7163);
  const k = kit();
  for (const sign of [-1, 1]) {
    const warm = [0xc65140, 0xa64535, 0xe78a3a, 0x325572];
    const roofs = [0xfff5d9, 0xfdf6e8, 0xffd2aa, 0xd4dae7];
    for (let row = 0; row < 6; row++) {
      const rise = row * 0.681;
      const z = -39 - row * 3.26;
      const margin = sign === 1 ? 21.2 : 37.36;
      k.block([sign * (21 + margin + row * 0.71), -6.43 + rise, z], [42, 1.86, 3.52], 0x688e61);
      for (let i = 0; i < 18; i++) {
        const x = sign * (margin + i * 2.321 + row * 0.71 + 1.081);
        const y = -5.6 + rise;
        const h = 1.07 + r() * 2.12;
        k.block([x, y + 0.5 * h, z], [2.063, h, 2.37], roofs[Math.floor(r() * 4)]);
        const red = warm[Math.floor(r() * 4)];
        for (const s of [-1, 1]) {
          k.block([x + s * 0.541, y + h + 0.27, z], [1.422, 0.139, 2.641], red, 0, -s * 0.51);
          k.lamp(
            [x + s * 0.481, y + h * 0.62, z + 1.197],
            [0.393, 0.541, 0.063],
            0x31506a,
            lights() > 0.36 ? 0.52 + lights() * 0.48 : 0,
          );
          if (h > 1.92)
            k.lamp(
              [x + s * 0.481, y + h * 0.29, z + 1.197],
              [0.426, 0.43, 0.061],
              0x355064,
              lights() > 0.54 ? 0.46 + lights() * 0.52 : 0,
            );
        }
      }
    }
  }
  // A second view of the cape, from a window several bends down the line.
  const x = 7.78,
    z = -25.7,
    iron = 0x253047,
    stone = 0xf9edda,
    red = 0xb73821;
  k.block([9.62, -5.819, z], [10.47, 1.24, 4.183], 0x504959);
  for (let i = 0; i < 44; i++) {
    const angle = i * 0.791;
    k.block(
      [9.42 + Math.cos(angle) * 5.253, -5.342 + r() * 0.521, z + Math.sin(angle) * 2.211],
      [1.279 + r() * 0.933, 0.94 + r() * 0.7, 1.771],
      i % 3 === 0 ? 0x72645d : 0x434657,
      angle,
      0.4 * r() - 0.2,
      r() - 0.55,
    );
  }
  function drum(base: number, height: number, radius: number, tone: number) {
    k.pipe([x, base, z], [x, base + height, z], radius, tone);
  }
  drum(-5.295, 1.48, 1.549, 0x414352);
  for (let i = 0; i < 9; i++) drum(-3.859 + i, 1.006, 1.216 - 0.063 * i, i === 3 || i === 4 || i === 8 ? red : stone);
  for (const height of [-2.6, 0.331, 3.391])
    k.block([x, height, z + 1.056 - 0.053 * height], [0.24, 0.431, 0.06], iron);
  drum(4.96, 0.251, 1.294, iron);
  drum(5.184, 1.331, 0.596, 0xffca79);
  drum(6.419, 0.184, 0.951, iron);
  for (let i = 0; i < 6; i++) drum(6.53 + i * 0.116, 0.126, 0.957 - 0.143 * i, red);
  drum(7.19, 0.791, 0.042, iron);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const node = (u: number, y: number, r: number): Vec => [x + Math.sin(u) * r, y, z + Math.cos(u) * r];
    k.pipe(node(a, 5.11, 1.179), node(a, 5.813, 1.179), 0.029, iron);
    k.pipe(node(a, 5.799, 1.179), node(a + Math.PI / 6, 5.799, 1.179), 0.026, iron);
    if (i % 2 === 0) k.pipe(node(a, 5.21, 0.62), node(a, 6.47, 0.62), 0.051, iron);
  }
  scene.add(k.finish(twilight));
  const lantern = new T.Mesh(
    new T.PlaneGeometry(10.74, 8.183),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: { clock, twilight },
      vertexShader: `varying vec2 point;
     void main(){
       vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
       center.z+=1.21;center.xy+=position.xy;point=position.xy;
       gl_Position=projectionMatrix*center;
     }`,
      fragmentShader: `varying vec2 point;uniform float twilight,clock;
     void main(){
       float flash=.631+.671*pow(.5+.5*sin(clock*.937),22.);
       float haze=.428*exp(-1.164*length(point))+.958*exp(-3.428*dot(point,point));
       float spoke=exp(-abs(point.y)*8.5-abs(point.x)*.76);
       gl_FragColor=vec4(1.,.692,.277,(.089+.91*twilight)*flash*(haze+.55*spoke));
     }`,
    }),
  );
  lantern.position.set(x, 5.92, z);
  scene.add(lantern);
}
