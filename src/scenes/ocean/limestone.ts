// SPDX-License-Identifier: AGPL-3.0-only
// Sample the sea cave as one solid. Blending before meshing keeps the
// underside of the arch continuous with the two reefs that support it.
type Join = (x: number, y: number, z: number, width: number, height: number, depth: number) => void;
interface Grid {
  spacing: number;
  origin: [number, number, number];
  cells: [number, number, number];
}

function grit() {
  const lattice = new Float32Array(32768);
  let seed = 4892237;
  for (let i = 0; i < lattice.length; i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    lattice[i] = seed / 4294967296 - 0.5;
  }
  const row = (k: number, u: number) => lattice[k & 32767] * (1 - u) + u * lattice[(k + 1) & 32767];
  return (x: number, y: number, z: number) => {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z);
    const at = i + 131 * j + 2153 * k;
    let u = x - i,
      v = y - j,
      w = z - k;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    return (
      (1 - w) * ((1 - v) * row(at, u) + v * row(at + 131, u)) +
      w * ((1 - v) * row(at + 2153, u) + v * row(at + 2284, u))
    );
  };
}

export function reefWall(positions: number[], index: number[], detail: number[]) {
  carveLimestone(
    positions,
    index,
    { spacing: 0.142, origin: [-8.6, -11.62, -2.36], cells: [122, 86, 128] },
    (lobe) => {
      // Looking out to sea, the left bank projects into the channel first.
      // The left-hand ledge is deep enough to shelter the fans beneath it.
      lobe(-6.12, -6.7, 11.7, 3.36, 4.25, 4.524);
      lobe(-4.451, -5.43, 10.64, 2.23, 2.42, 2.372);
      lobe(-5.87, -3.69, 8.27, 3.63, 3.964, 3.179);
      lobe(-4.71, -6.986, 6.371, 2.471, 2.564, 2.91);
      lobe(-5.186, -8.57, 4.65, 2.397, 2.287, 2.251);
      lobe(-7.35, -6.85, 1.23, 3.276, 4.675, 4.512);
      lobe(-7.943, -10.6, 1.223, 3.236, 3.715, 3.33);
      lobe(6.24, -6.46, 12.88, 3.291, 3.168, 3.76);
      lobe(5.487, -5.227, 10.413, 2.9, 2.066, 3.14);
      lobe(5.701, -7.28, 6.398, 3.124, 2.76, 3.719);
      lobe(6.179, -3.18, 4.52, 3.193, 3.588, 3.627);
      lobe(6.637, -7.02, 1.72, 3.396, 4.432, 3.752);
      lobe(7.628, -9.74, -2.44, 2.679, 2.163, 3.81);
      lobe(-3.833, -2.89, 6.04, 2.134, 1.502, 2.168);
      lobe(4.18, -2.051, 5.48, 1.88, 1.427, 2.119);
      for (let j = 0; j < 12; j++) {
        const u = j / 11;
        const high = -2.736 + 1.545 * Math.sin(u * Math.PI) + 0.183 * Math.sin(15.41 * u) + 0.26 * u;
        lobe(
          -3.42 + 7.223 * u,
          high,
          6.44 + 0.734 * Math.cos(3.63 * u),
          1.31,
          1.045 + 0.134 * Math.sin(j * 2.43),
          1.785,
        );
      }
    },
    detail,
  );
}

// Each volume has a metric cell size and a local origin. The sea arch
// above the tide and the smaller reef below share the same erosion.
export function carveLimestone(
  positions: number[],
  index: number[],
  grid: Grid,
  deposit: (join: Join) => void,
  detail?: number[],
) {
  const {
      spacing,
      origin: [left, bottom, far],
      cells: [nx, ny, nz],
    } = grid,
    plane = nx * ny;
  const field = new Float32Array(plane * nz);
  field.fill(-1.1);
  const noise = grit();
  const x = (n: number) => left + n * spacing,
    y = (n: number) => bottom + n * spacing,
    z = (n: number) => far + n * spacing;
  function lobe(a: number, b: number, c: number, w: number, h: number, d: number) {
    const c0 = Math.max(0, Math.floor((c - d - 0.57 - far) / spacing));
    const c1 = Math.min(nz - 1, Math.ceil((c + d + 0.57 - far) / spacing));
    const a0 = Math.max(0, Math.floor((a - w - 0.52 - left) / spacing));
    const a1 = Math.min(nx - 1, Math.ceil((a + w + 0.52 - left) / spacing));
    const b0 = Math.max(0, Math.floor((b - h - 0.61 - bottom) / spacing));
    const b1 = Math.min(ny - 1, Math.ceil((b + h + 0.61 - bottom) / spacing));
    const scale = 0.536 * Math.min(w, h, d);
    const blend = Math.min(0.389, 0.69 * scale);
    for (let k = c0; k <= c1; k++) {
      const q = (z(k) - c) / d;
      for (let j = b0; j <= b1; j++) {
        const v = (y(j) - b) / h;
        const height = 1 - v * v - q * q;
        if (height < -0.76 / scale) continue;
        let n = k * plane + j * nx + a0;
        for (let i = a0; i <= a1; i++, n++) {
          const u = (x(i) - a) / w;
          const s = (height - u * u) * scale;
          const t = field[n];
          const f = Math.max(0, blend - Math.abs(t - s));
          field[n] = Math.max(s, t) + (0.25 * f * f) / blend;
        }
      }
    }
  }
  deposit(lobe);
  // Cut mineral beds and shallow cavities into the exposed band only.
  for (let k = 0, n = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, n++) {
        const weight = field[n];
        if (Math.abs(weight) > 0.64) continue;
        const a = x(i),
          b = y(j),
          c = z(k);
        const layer = b + 0.19 * a - 0.12 * c;
        const grain = noise(a * 1.23, layer * 2.63, c * 1.41);
        const shelf = noise(a * 0.691, b * 0.682, c * 0.627);
        const flake = noise(a * 4.31 + 3.76, b * 4.27, c * 4.026);
        field[n] += 0.661 * shelf + 0.429 * grain + 0.213 * flake + 0.048 * Math.sin(layer * 8.392 + 1.238 * shelf);
      }
  // Surface nets. One vertex at the mean edge crossing in each cut cell.
  // Only two slices of neighbour indices are needed to close the quads.
  const vertices = new Int32Array(plane * 2);
  const corner = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  const edges = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const connect = (here: number, p: number, q: number, out: boolean) => {
    const a = vertices[here],
      b = vertices[here - p],
      c = vertices[(here - p - q + vertices.length) % vertices.length],
      d = vertices[(here - q + vertices.length) % vertices.length];
    if (out) index.push(a, b, c, c, d, a);
    else index.push(a, d, c, c, b, a);
  };
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++) {
      let at = k * plane + j * nx,
        here = (k & 1) * plane + j * nx;
      for (let i = 0; i < nx - 1; i++, at++, here++) {
        const out = field[at] >= 0;
        if (
          field[at + 1] >= 0 === out &&
          field[at + nx] >= 0 === out &&
          field[at + plane] >= 0 === out &&
          field[at + nx + 1] >= 0 === out &&
          field[at + plane + 1] >= 0 === out &&
          field[at + plane + nx] >= 0 === out &&
          field[at + plane + nx + 1] >= 0 === out
        )
          continue;
        let px = 0,
          py = 0,
          pz = 0,
          total = 0;
        for (let t = 0; t < 24; t += 2) {
          const a = edges[t],
            b = edges[t + 1],
            u = field[at + corner[a]],
            v = field[at + corner[b]];
          if (u >= 0 === v >= 0) continue;
          const f = u / (u - v);
          px += (a & 1) + (t < 8 ? f : 0);
          py += ((a >> 1) & 1) + (t >= 8 && t < 16 ? f : 0);
          pz += (a >> 2) + (t >= 16 ? f : 0);
          total++;
        }
        const a = x(i + px / total),
          b = y(j + py / total),
          c = z(k + pz / total);
        vertices[here] = positions.length / 3;
        positions.push(a, b, c);
        detail?.push(1, 0.52 + 0.49 * noise(a, b, c), 0);
        if (j && k && field[at + 1] >= 0 !== out) connect(here, nx, plane, out);
        if (i && k && field[at + nx] >= 0 !== out) connect(here, 1, plane, !out);
        if (i && j && field[at + plane] >= 0 !== out) connect(here, 1, nx, out);
      }
    }
}
