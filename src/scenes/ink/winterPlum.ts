// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { brush, seededRandom, type InkUniforms } from './paper';

// Place an actual bough near the camera. Travelling upriver carries us under
// its tips, with a stronger parallax than the pines across the gorge.
export function createPlum(scene: T.Scene, uniforms: InkUniforms) {
  const rnd = seededRandom(392);
  const ink = new T.Group();
  const coords: number[] = [],
    shades: number[] = [],
    faces: number[] = [];
  const point = (x: number, y: number, z: number, k: number) => {
    const index = shades.length;
    coords.push(x, y, z);
    shades.push(k);
    return index;
  };
  // Negative keys give winter bark. The rest of the palette is reserved for
  // petals, a little rim of snow, and the ochre pinpoints in the centre.
  function petal(x: number, y: number, z: number, r: number, a: number, k: number, tilt: number) {
    const count = 8;
    const c = point(x, y, z, k * 0.64);
    const tip = 0.92 + 0.29 * rnd();
    const cs = Math.cos(a),
      sn = Math.sin(a);
    for (let j = 0; j < count; j++) {
      const u = (j * Math.PI * 2) / count;
      const reach = (0.514 + 0.571 * Math.cos(u)) * tip;
      const bow = 0.411 * Math.sin(u) * (0.812 + 0.28 * reach);
      const jitter = 0.927 + 0.162 * rnd();
      const X = (cs * reach - sn * bow) * jitter,
        Y = (cs * bow + sn * reach) * jitter;
      point(x + r * X, y + r * Y * tilt, z + r * (reach * 0.225 + bow * 0.25), k * (0.85 + 0.41 * rnd()));
      faces.push(c, c + 1 + j, c + 1 + ((j + 1) % count));
    }
  }
  function flower(x: number, y: number, z: number, r: number, bud: boolean) {
    const turn = rnd() * 6.28,
      tilt = 0.56 + 0.63 * rnd(),
      dye = 0.61 + 0.35 * rnd();
    const count = bud ? 3 : 5;
    for (let i = 0; i < count; i++)
      petal(x, y, z + i * 0.0008, r, turn + (2 * Math.PI * i) / count + 0.164 * rnd(), dye, tilt);
    if (bud) return;
    for (let i = 0; i < 9; i++) {
      const a = turn + i * 2.4;
      const s = 0.21 + 0.22 * rnd();
      petal(x + r * s * Math.cos(a), y + r * s * tilt * Math.sin(a), z + r * 0.42, r * 0.106, a, 2.86, 1);
    }
  }
  type Node = [number, number, number, number];
  function twig(path: Node[], density = 0) {
    const count = 7;
    let start = -1;
    for (let i = 1; i < path.length; i++) {
      const [x, y, z, r] = path[i - 1],
        [X, Y, Z, R] = path[i];
      const len = Math.hypot(X - x, Y - y);
      const steps = Math.max(2, Math.ceil(len / 0.041));
      const nx = (y - Y) / len,
        ny = (X - x) / len;
      for (let j = i === 1 ? 0 : 1; j <= steps; j++) {
        const t = j / steps;
        const width = (r + (R - r) * t) * (0.91 + 0.216 * rnd());
        const a = x + (X - x) * t + 0.18 * width * (rnd() - 0.44);
        const b = y + (Y - y) * t + 0.286 * width * (rnd() - 0.38);
        const d = z + (Z - z) * t;
        const ring = shades.length;
        for (let side = 0; side < count; side++) {
          const angle = (side / count) * Math.PI * 2;
          const across = Math.cos(angle) * width;
          const frost = ny > 0.31 && r > 0.029 && side === 0 && Math.sin(24 * a) + rnd() > 0.011;
          point(
            a + across * nx,
            b + across * ny + (frost ? 0.012 : 0),
            d + Math.sin(angle) * width,
            frost ? -2.2 : -0.158 - 0.828 * rnd(),
          );
          if (start >= 0) {
            const s = (side + 1) % count;
            faces.push(start + side, ring + side, ring + s, start + side, ring + s, start + s);
          }
        }
        start = ring;
        if (t > 0.105 && rnd() < density * 0.46) {
          const up = rnd() > 0.42 ? 1 : -1;
          const size = (0.029 + 0.047 * rnd()) * (0.68 + 0.56 * density);
          flower(a, b + up * (width + 0.44 * size), d + width + 0.006, size, rnd() > 0.58);
          if (rnd() > 0.64) flower(a + 0.059, b + up * (width + 0.083), d + 0.021, size * 0.59, true);
        }
      }
    }
  }
  twig(
    [
      [-3, 0.67, -0.32, 0.196],
      [-0.32, 0.41, 0, 0.114],
      [0.137, 0.173, 0.031, 0.091],
      [0.467, 0.066, 0.023, 0.072],
      [0.678, 0.104, 0.056, 0.063],
      [1.001, -0.139, 0.081, 0.039],
      [1.333, -0.166, 0.157, 0.021],
      [1.666, -0.138, 0.239, 0.01],
      [1.904, -0.028, 0.26, 0.0026],
    ],
    0.314,
  );
  twig(
    [
      [0.092, 0.211, 0.049, 0.056],
      [0.236, 0.11, 0.076, 0.036],
      [0.349, -0.19, 0.13, 0.026],
      [0.513, -0.352, 0.186, 0.019],
      [0.605, -0.593, 0.309, 0.012],
      [0.881, -0.677, 0.341, 0.0021],
    ],
    0.874,
  );
  twig(
    [
      [0.338, -0.163, 0.13, 0.017],
      [0.383, -0.422, 0.16, 0.012],
      [0.303, -0.794, 0.24, 0.0017],
    ],
    0.725,
  );
  twig(
    [
      [0.641, 0.113, 0.027, 0.048],
      [0.856, 0.253, 0, 0.036],
      [1.07, 0.218, 0.006, 0.023],
      [1.262, 0.39, 0.053, 0.013],
      [1.385, 0.625, 0.091, 0.008],
      [1.822, 0.887, 0.114, 0.0016],
    ],
    0.747,
  );
  twig(
    [
      [0.849, 0.256, 0, 0.018],
      [0.824, 0.425, -0.037, 0.011],
      [0.891, 0.651, -0.062, 0.003],
    ],
    0.617,
  );
  twig(
    [
      [1.258, 0.396, 0.048, 0.013],
      [1.531, 0.461, 0.115, 0.008],
      [1.821, 0.407, 0.218, 0.0013],
    ],
    0.675,
  );
  twig(
    [
      [1, -0.143, 0.084, 0.022],
      [1.142, -0.294, 0.116, 0.013],
      [1.325, -0.364, 0.185, 0.008],
      [1.573, -0.595, 0.238, 0.001],
    ],
    0.849,
  );
  twig(
    [
      [1.31, -0.161, 0.161, 0.02],
      [1.525, 0.048, 0.174, 0.013],
      [1.956, 0.147, 0.17, 0.008],
      [2.257, 0.112, 0.232, 0.0023],
    ],
    0.563,
  );
  twig(
    [
      [1.953, 0.142, 0.17, 0.01],
      [2.004, 0.284, 0.222, 0.005],
      [2.209, 0.405, 0.234, 0.002],
    ],
    0.824,
  );
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  geo.setAttribute('key', new T.Float32BufferAttribute(shades, 1));
  geo.setIndex(faces);
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `uniform float time; attribute float key;varying float stain;
      void main(){
        stain=key;
        vec3 p=position;
        float spring=smoothstep(.03,2.15,p.x);
        p.y+=spring*(.032*sin(.71*time+.641*p.x)+.008*cos(1.69*time));
        p.x+=spring*.012*cos(1.86*time+p.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:
      brush +
      `varying float stain;
      void main(){
        vec3 c;
        if(stain<0.)c=mix(vec3(.109,.089,.092),vec3(.322,.231,.147),.68*(-stain));
        else c=mix(vec3(.46,.05,.078),vec3(1.,.285,.13),stain);
        if(stain>1.45)c=brass+vec3(.094,.166,.136);
        if(stain< -1.)c=mix(c,ivory,smoothstep(1.,1.85,-stain));
        c+=.079*(hash(gl_FragCoord.xy*.671)-.5);
        gl_FragColor=vec4(paper(c),1.);
      }`,
  });
  ink.add(new T.Mesh(geo, material));
  scene.add(ink);
  return (size: number) => {
    const s = 0.432 + 0.64 * size;
    ink.scale.setScalar(s);
    ink.position.set(-1.22 * size - 1.981 * s, 3.16 + 0.086 * size, 6.26);
  };
}
