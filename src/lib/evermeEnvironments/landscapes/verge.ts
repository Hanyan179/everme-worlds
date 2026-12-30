// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { wildflowers } from './bankGarden';
import { random, smooth, gl } from './common';
import { meadow, meadowStems } from './meadow';
import { grid, terrainGeometry } from './terrain';

// A low shoulder of the stream bank in summer coordinates. The eye flies
// over its crown and out above the lower meadow. All roots use one surface.
function bankHeight(x: number, z: number) {
  const d = 0.276 * (x + 3) - 0.961 * (z - 13.8);
  const side = 0.961 * (x + 3) + 0.276 * (z - 13.8);
  const roll = 0.055 * Math.sin(1.58 * side - 0.67 * d) + 0.041 * Math.cos(3.18 * side + 0.89 * d);
  return 0.553 - 0.142 * d + roll - 5.24 * smooth(3.43 + roll * 3, 5.41, d) - 5.25 * smooth(3.64, 5.69, Math.abs(side));
}

export function vergeTerrain() {
  const soil = grid(16, 17, 6, 72, 68, bankHeight, -2.2);
  const root = (r: () => number) => {
    const d = 0.25 + 3.85 * r();
    const side = (r() - 0.5) * (1.91 + 1.83 * d);
    const x = -3 + 0.276 * d + 0.961 * side;
    const z = 13.8 - 0.961 * d + 0.276 * side;
    return [x, bankHeight(x, z), z];
  };
  const field = meadowStems(
    false,
    (r) => {
      const [x, y, z] = root(r);
      return [x, y + 0.019, z];
    },
    3080,
  );
  const r = random(73);
  const sites: number[] = [],
    seeds: number[] = [];
  for (let i = 0; i < 415; i++) {
    const [x, y, z] = root(r);
    if (z > 12.79 && Math.abs(x + 2.8) < 0.39) continue;
    sites.push(x, y - 0.012, z);
    seeds.push(0.014 + 0.024 * r(), r() < 0.492 ? 0.712 : 0.884, r());
  }
  // A few tall flowers pass close by, outside the insect's flight corridor.
  for (const [d, side, size, variety, age] of [
    [1.02, 0.448, 0.061, 0.712, 0.84],
    [0.845, 0.26, 0.043, 0.884, 0.684],
    [1.385, -0.593, 0.048, 0.884, 0.657],
    [1.24, -0.355, 0.042, 0.712, 0.442],
  ]) {
    const x = -3 + 0.276 * d + 0.961 * side,
      z = 13.8 - 0.961 * d + 0.276 * side;
    sites.push(x, bankHeight(x, z), z);
    seeds.push(size, variety, age);
  }
  return { soil, field, sites: new Float32Array(sites), seeds: new Float32Array(seeds) };
}

export function verge(scene: T.Scene, data: ReturnType<typeof vergeTerrain>, time: T.IUniform<number>) {
  const bank = new T.Group();
  bank.name = 'flowering-bank';
  const soil = new T.Mesh(
    terrainGeometry(data.soil),
    new T.ShaderMaterial({
      vertexShader: `varying vec3 p;
    void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:
        gl +
        `varying vec3 p;
      void main(){
        float tufts=evNoise2(p.xz*4.25);
        float clover=evNoise2(p.xz*1.48);
        vec3 green=mix(vec3(.068,.237,.103),vec3(.304,.517,.127),clover*.72+tufts*.28);
        gl_FragColor=vec4(green,1.);
      }`,
    }),
  );
  bank.add(soil, wildflowers(data.sites, data.seeds, time));
  meadow(bank, time, data.field);
  scene.add(bank);
  return bank;
}
