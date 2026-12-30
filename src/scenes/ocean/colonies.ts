// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

type Point = [x: number, y: number, z: number];

// Collect the inward-facing rock edges in a low-resolution elevation.
// Small organisms follow the actual stone, including underneath the arch.
function footholds(rock: T.BufferGeometry, garden: number) {
  const { position: p, normal: n, facies } = rock.attributes;
  const cells = new Map<number, number>();
  for (let i = 0; i < p.count; i++) {
    if (facies.getX(i) !== 1) continue;
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    if (
      y > -0.37 ||
      y < -9.24 ||
      z < 1.64 ||
      z > 13.81 + garden ||
      Math.abs(x) > 6.17 ||
      (Math.abs(x) < 1.13 && y < -2.59)
    )
      continue;
    const inward = -Math.sign(x) * n.getX(i);
    if (inward + 0.477 * n.getY(i) + 0.71 * n.getZ(i) < 0.382) continue;
    const key = (x > 0 ? 8192 : 0) + Math.floor(z * 1.861) * 96 + Math.floor(-y * 1.97);
    const last = cells.get(key);
    if (last === undefined || Math.abs(x) < Math.abs(p.getX(last))) cells.set(key, i);
  }
  return Array.from(cells.values(), (i) => [p.getX(i), p.getY(i), p.getZ(i)] as Point);
}

export function colonies(rock: T.BufferGeometry, garden: number) {
  const positions: number[] = [],
    tones: number[] = [],
    indices: number[] = [];
  let seed = 43;
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const centered = () => rand() - 0.5;
  const surface = (point: Point, exposure: number, flex: number, pigment: number) => {
    positions.push(...point);
    tones.push(exposure, flex, pigment);
  };
  const join = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, c, d, a);
  const stem = (root: Point, tip: Point, w: number, shade: number, tone: number) => {
    const i = positions.length / 3;
    const angle = Math.atan2(tip[1] - root[1], tip[0] - root[0]);
    for (let j = 0; j < 3; j++) {
      const t = (2 * Math.PI * j) / 3;
      const x = 0.87 * w * Math.sin(angle) * Math.cos(t);
      const y = -0.87 * w * Math.cos(angle) * Math.cos(t),
        z = w * Math.sin(t);
      const k = j === 2 ? 0.74 : 1.14;
      surface([root[0] + x, root[1] + y, root[2] + z], shade * k, 0, tone);
      surface([tip[0] + 0.66 * x, tip[1] + 0.66 * y, tip[2] + 0.66 * z], (shade + 0.14) * k, 0, tone);
      const a = i + 2 * j,
        b = i + 2 * ((j + 1) % 3);
      join(a, a + 1, b + 1, b);
    }
  };
  function seaFan(point: Point, size: number, side: number, tone: number) {
    const angle = 0.412 * side + centered() * 0.57;
    const rotate = centered() * 1.96;
    const branch = (a: Point, q: number, l: number, g: number) => {
      const yaw = q + centered() * 0.32;
      const dx = l * Math.sin(yaw),
        dy = l * Math.cos(yaw);
      const end: Point = [
        a[0] + dx * Math.cos(rotate) + l * side * 0.21,
        a[1] + dy,
        a[2] + dx * Math.sin(rotate) + l * (0.233 + centered() * 0.732),
      ];
      const width = Math.max(0.0065, l * (0.083 + g * 0.013));
      const core: Point = [
        0.5 * (a[0] + end[0]) + l * 0.19 * centered(),
        0.5 * (a[1] + end[1]) + l * 0.192 * centered(),
        0.5 * (a[2] + end[2]) + l * 0.151 * centered(),
      ];
      const shade = 0.868 - 0.125 * g + 0.193 * centered();
      stem(a, core, width, shade, tone);
      stem(core, end, 0.813 * width, shade + 0.048, tone);
      if (g === 0) {
        // Short pale tips soften the silhouette of the fine twigs.
        const tip: Point = [end[0] + 0.009 * Math.sin(yaw), end[1] + 0.016 * rand(), end[2] + 0.007];
        stem(end, tip, 0.009, 1.532, tone);
      }
      if (g <= 0) return;
      branch(end, yaw + 0.16 + 0.436 * rand(), l * (0.53 + 0.28 * rand()), g - 1);
      branch(end, yaw - 0.207 - 0.37 * rand(), l * (0.57 + 0.28 * rand()), g - 1);
      if (g > 1 && rand() < 0.325) branch(end, yaw, l * 0.687, g - 1);
    };
    branch(point, angle, size * 0.334, size > 0.55 ? 4 : 3);
    branch(point, angle + side * 0.575, size * 0.279, 3);
  }
  function cups([x, y, z]: Point, size: number, side: number, tone: number) {
    const steps = 8;
    for (let m = 0; m < 3; m++) {
      const h = size * (rand() * 0.291 + 0.353);
      const r = size * (0.049 + 0.077 * rand());
      const az = (6.283 * m) / 3 + 0.368 * rand();
      const dx = side * 0.392 + 0.266 * Math.cos(az),
        dz = 0.315 + 0.277 * Math.sin(az);
      const start = positions.length / 3;
      for (let i = 0; i < steps; i++) {
        const a = (2 * Math.PI * i) / steps,
          s = Math.sin(a),
          c = Math.cos(a);
        for (let j = 0; j < 4; j++) {
          const k = j === 0 ? 0 : j === 3 ? 0.952 : 1;
          const w = (j === 0 ? 1.55 : j === 1 ? 1 : 0.72) * (1 + 0.113 * Math.sin(3 * a + az));
          const t = k * h - 0.537 * r * c + 0.161 * r * Math.cos(3 * a + az);
          surface(
            [x + dx * k * h + r * w * s, y + t - 0.3 * r * s, z + dz * k * h + r * w * c],
            j === 0 ? 0.222 : j === 3 ? 0.046 : j === 2 ? 1.2 : 0.748 - 0.29 * s + 0.172 * c,
            0.03 * k * h,
            tone,
          );
          if (j) {
            const f = start + i * 4 + j,
              g = start + 4 * ((i + 1) % steps) + j;
            join(f - 1, g - 1, g, f);
          }
        }
      }
    }
  }
  function grass([x, y, z]: Point, size: number, side: number, tone: number) {
    const leaves = 6 + Math.floor(rand() * 7);
    for (let n = 0; n < leaves; n++) {
      const h = size * (0.39 + 0.671 * rand()),
        w = h * (0.009 + 0.024 * rand());
      const a = (6.283 * n) / leaves + centered() * 0.4;
      const swing = 0.15 + 0.57 * rand(),
        push = side * 0.37 + 0.06 * centered();
      for (let i = 0; i <= 7; i++) {
        const k = i / 7,
          d = k * h;
        const lean = swing * (0.49 + 0.39 * k);
        const px = x + Math.cos(a) * lean * d + d * push + 0.128 * k * k * Math.sin(7.61 * k + a);
        const py = y + d * (1.067 - 0.241 * k * swing);
        const pz = z + Math.sin(a) * lean * d + 0.149 * d;
        const taper = w * Math.pow(Math.sin(3.14 * k) * 0.87 + 0.054, 0.63);
        const turn = a + 1.347 * k + 0.19 * Math.cos(5.14 * k + a);
        const start = positions.length / 3;
        const value = 0.291 + 0.667 * k + 0.283 * Math.sin(turn),
          bend = d * k * k;
        surface([px - taper * Math.sin(turn), py, pz + taper * Math.cos(turn)], value, bend, tone);
        surface([px + taper * Math.sin(turn), py, pz - taper * Math.cos(turn)], value * 1.34, bend, tone);
        if (i) join(start - 2, start - 1, start + 1, start);
      }
    }
  }
  // Plate corals grow outward in uneven tiers. The pale lips catch
  // the sun, even when the rest of the colony is in shade.
  function plates([x, y, z]: Point, reach: number, side: number) {
    const count = 3 + Math.floor(3 * rand());
    const sectors = 21;
    const colour = rand() < 0.38 ? 6 : rand() < 0.4 ? 7 : 8;
    for (let k = 0; k < count; k++) {
      const yaw = (k - count * 0.5) * 0.76 + centered() * 0.32;
      const radius = (0.48 + 0.57 * rand()) * reach;
      const rise = (k / count) * 0.58 * reach;
      const wave = 0.76 + 0.21 * Math.sin(1.43 * k);
      const base = positions.length / 3;
      for (let s = 0; s <= sectors; s++) {
        const a = (s / sectors - 0.5) * 4.57;
        const r = radius * (0.78 + 0.22 * Math.cos(a) + 0.052 * Math.sin(7 * a + k) + 0.067 * centered());
        const pitch = 0.17 * Math.sin(yaw + a) + 0.074 * Math.sin(5 * a + 0.71 * x) + 0.046 * centered();
        for (let j = 0; j < 4; j++) {
          const u = j === 0 ? 0.01 : j === 1 ? 0.653 : j === 2 ? 0.942 : 1;
          const dx = 0.38 * Math.cos(yaw) + Math.cos(yaw + a) * u;
          const dz = 0.38 * Math.sin(yaw) + Math.sin(yaw + a) * u;
          const h = y + rise + r * (0.23 * u * u + pitch * u);
          const light = (0.32 + 0.64 * u + 0.12 * centered()) * wave;
          surface([x + side * r * dx, h, z + r * dz], j === 3 ? 1.23 : light, 0, j === 3 ? 9 : colour);
          const n = base + s * 4 + j;
          if (s && j) join(n - 5, n - 1, n, n - 4);
        }
      }
    }
  }
  for (const p of footholds(rock, garden)) {
    if (rand() < 0.24) continue;
    const [x, y, z] = p,
      side = -Math.sign(x);
    if (Math.abs(x) > 5.4 || y < -9.07 || z < 2.07 || z > 13.29 + garden) continue;
    const ceiling = y > -2.667 && z < 9.41 + garden;
    const size = Math.min(1.03, Math.abs(x) * 0.38) * (0.194 + 0.586 * rand() ** 1.85) * (z < garden ? 1.42 : 1);
    const origin: Point = [x - 0.032 * side, y - 0.048, z - 0.024];
    const choice = rand();
    if (!ceiling && z < garden + 4.1 && choice < 0.25 && Math.abs(x) > 2.07) {
      plates(origin, 0.187 + size * 0.62, side);
    } else if (ceiling || choice < 0.324) {
      if (ceiling && rand() < 0.641) continue;
      seaFan(origin, size * (ceiling ? 0.433 : 1.079), side, rand() < 0.6 ? 1 : 2);
    } else if (choice < 0.579) cups(origin, size * 0.687, side, rand() > 0.46 ? 3 : 4);
    else grass(origin, size * 1.226, side, rand() > 0.5 ? 0 : 5);
  }
  return {
    position: new Float32Array(positions),
    tone: new Float32Array(tones),
    index: new Uint32Array(indices),
  };
}

export function seaGarden(
  geometry: T.BufferGeometry,
  time: T.IUniform<number>,
  depth: T.IUniform<number>,
  entry: T.IUniform<number>,
  noise: string,
  coastalShadow: T.Texture,
) {
  const mat = new T.ShaderMaterial({
    uniforms: { time, depth, entry, coastalShadow: { value: coastalShadow } },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: true,
    vertexShader: `
    attribute vec3 tone;
    uniform float time;
    varying vec3 at,colour,site;
    void main(){
      vec3 p=position;site=position;
      float flow=.83*time+.681*p.z+.522*p.x;
      float wave=.113*sin(flow)+.041*sin(2.138*flow+1.221*p.y);
      p.x+=tone.y*(.142+wave);p.z+=tone.y*.108*sin(flow*.671+.061*time);
      p.y-=tone.y*.227*wave;
      float k=tone.z;
      vec3 hue=k<.5?vec3(.346,.365,.102):k<1.5?vec3(1.,.263,.119):
        k<2.5?vec3(.985,.537,.124):k<3.5?vec3(.569,.181,.143):k<4.5?
        vec3(.698,.397,.096):k<5.5?vec3(.241,.479,.346):
        k<6.5?vec3(.876,.297,.241):k<7.5?vec3(.447,.282,.626):
        k<8.5?vec3(.933,.511,.184):vec3(.957,.856,.657);
      colour=hue*tone.x;
      vec4 q=modelMatrix*vec4(p,1.);
      at=q.xyz;
      gl_Position=projectionMatrix*viewMatrix*q;
    }
  `,
    fragmentShader:
      noise +
      `
    uniform float depth,entry;
    varying vec3 at,colour,site;
    void main(){
      float d=distance(at,cameraPosition);
      vec2 sun=at.xz+vec2(.226,.831)*at.y;
      vec2 exposure=sunlight(site);
      float ambient=.187+.489*exposure.x+.324*exposure.y;
      float light=noise2(sun*1.82+vec2(.071,-.135)*time);
      float glint=bell((noise2(sun*3.73+.286*light+time*.086)-.411)*13.);
      float pores=noise2((at.xy+at.yz*.817)*68.);
      float cap=(.376+.493*light+.347*glint*exposure.x+.31*pores)*(.58+.524*ambient);
      vec3 c=colour*cap*exp(-vec3(.076,.046,.039)*(d-2.02-.33*at.y));
      c+=vec3(.014,.053,.074)*(.9+light)*(.53+min(.8,d*.069));
      c=mix(c,vec3(.023,.307,.352),.54*smoothstep(3.,17.,d));
      c=mix(c,vec3(.006,.143,.203),smoothstep(.114,.338,depth)*.75);
      c*=1.-vec3(.17,.43,.37)*entry;
      gl_FragColor=vec4(c,(1.-smoothstep(.219,.344,depth))*(1.-smoothstep(15.,28.,d)));
    }
  `,
  });
  mat.forceSinglePass = true;
  const bed = new T.Mesh(geometry, mat);
  bed.name = 'reef-garden';
  bed.renderOrder = -9;
  return bed;
}
