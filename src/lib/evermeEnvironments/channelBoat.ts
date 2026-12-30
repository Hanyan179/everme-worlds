import * as T from 'three';

type Point = [number, number, number];

// A passing island launch, built as a single coloured mesh. At the window the entire
// vessel is about a hundred pixels wide, so the silhouette does most of the work.
export function createChannelBoat() {
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new T.Color();
  function quad(a: Point, b: Point, c: Point, d: Point, color: number, gain = 1) {
    // The distant hull shares the colour of the air in front of the headland.
    tint.setHex(color).multiplyScalar(0.71 * gain);
    for (const p of [a, b, c, c, d, a]) {
      positions.push(...p);
      colors.push(tint.r + 0.026, tint.g + 0.041, tint.b + 0.055);
    }
  }
  function box(x: number, y: number, z: number, w: number, h: number, depth: number, color: number, gain = 1) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      f = z + depth / 2,
      k = z - depth / 2;
    quad([l, b, f], [r, b, f], [r, t, f], [l, t, f], color, gain * 0.73);
    quad([l, t, k], [l, b, k], [r, b, k], [r, t, k], color, gain * 0.53);
    quad([l, t, k], [l, b, k], [l, b, f], [l, t, f], color, gain * 0.46);
    quad([r, b, f], [r, b, k], [r, t, k], [r, t, f], color, gain * 0.92);
    quad([l, t, k], [l, t, f], [r, t, f], [r, t, k], color, gain);
  }
  function line(x: number, y: number, x2: number, y2: number, z: number, w: number, ink: number) {
    const s = (w * 0.5) / Math.hypot(x2 - x, y2 - y);
    const dx = (y2 - y) * s,
      dy = (x - x2) * s;
    quad([x - dx, y - dy, z], [x + dx, y + dy, z], [x2 + dx, y2 + dy, z], [x2 - dx, y2 - dy, z], ink);
  }

  const blue = 0x113747,
    red = 0xc03b1b,
    white = 0xfbf3cd,
    rail = 0x324251,
    glass = 0x132733;
  // Cross sections run from the square stern to the raised stem.
  const stations = [
    [-1.68, 0.293, 0.317],
    [-1.51, 0.361, 0.291],
    [-1.05, 0.41, 0.264],
    [-0.3, 0.436, 0.25],
    [0.6, 0.408, 0.29],
    [1.05, 0.331, 0.346],
    [1.37, 0.215, 0.41],
    [1.62, 0.118, 0.478],
    [1.83, 0.001, 0.56],
  ];
  const hull = (i: number, side: number, k: number): Point => {
    const [x, z, h] = stations[i];
    return [x * (0.92 + 0.08 * k), -0.195 + k * (0.195 + h), side * z * (0.71 + 0.29 * k)];
  };
  for (const side of [-1, 1]) {
    const bands = [0, 0.33, 0.75, 0.805, 0.966, 1];
    const paint = [0x82312a, blue, red, blue, white];
    for (let i = 1; i < stations.length; i++) {
      for (let b = 0; b < paint.length; b++) {
        const a = bands[b],
          c = bands[b + 1];
        quad(
          hull(i - 1, side, a),
          hull(i, side, a),
          hull(i, side, c),
          hull(i - 1, side, c),
          paint[b],
          0.56 + 0.16 * b + 0.02 * i,
        );
      }
      if (side === 1) quad(hull(i - 1, 1, 1), hull(i, 1, 1), hull(i, -1, 1), hull(i - 1, -1, 1), 0x775945);
    }
    // Safety rail, fenders and skylights.
    for (let k = 0; k < 6; k++) {
      const x = 0.63 + k * 0.178,
        y = 0.32 + k * 0.033;
      box(x, y + 0.076, side * (0.358 - 0.036 * k), 0.016, 0.171, 0.016, rail);
    }
    line(0.625, 0.48, 1.594, 0.655, side * 0.32, 0.014, rail);
    for (let k = 0; k < 4; k++) box(-1.19 + 0.42 * k, 0.217, 0.422 * side, 0.067, 0.173, 0.046, 0x221d1d);
  }
  quad(hull(0, 1, 0), hull(0, -1, 0), hull(0, -1, 1), hull(0, 1, 1), blue);
  box(-0.23, 0.495, 0, 1.98, 0.431, 0.682, white);
  box(-0.24, 0.513, 0, 2.01, 0.201, 0.698, glass);
  for (let i = 0; i < 10; i++) {
    const x = -1.18 + 0.206 * i;
    box(x, 0.515, 0, 0.023, 0.207, 0.705, white);
    if (i < 9 && ![0, 3, 7].includes(i))
      box(x + 0.101, 0.508, 0, 0.147, 0.134, 0.713, 0xff9f3c, i % 3 === 2 ? 1.6 : 0.73);
  }
  box(-0.232, 0.72, 0, 2.18, 0.044, 0.815, white);
  box(-0.26, 0.751, 0, 2.131, 0.028, 0.816, red);
  box(0.335, 0.883, 0, 0.859, 0.245, 0.615, white);
  box(0.345, 0.93, 0, 0.88, 0.118, 0.637, glass);
  for (let k = 0; k < 4; k++) box(-0.049 + 0.254 * k, 0.933, 0, 0.024, 0.169, 0.64, white);
  box(0.33, 1.036, 0, 1.037, 0.055, 0.75, red);
  box(-0.58, 0.887, 0, 0.205, 0.31, 0.218, red);
  box(-0.58, 1.05, 0, 0.226, 0.072, 0.225, blue);
  box(-0.91, 0.814, 0.15, 0.295, 0.094, 0.258, white);
  box(0.128, 1.296, 0, 0.025, 0.462, 0.029, rail);
  box(0.128, 1.275, 0, 0.315, 0.019, 0.026, rail);
  box(0.128, 1.54, 0, 0.047, 0.05, 0.038, 0xffa557, 4);
  line(0.127, 1.464, -1.41, 0.51, 0.08, 0.009, rail);
  line(0.133, 1.454, 0.77, 1.093, 0.08, 0.007, rail);
  line(-1.45, 0.28, -1.45, 0.623, 0.1, 0.021, rail);
  quad([-1.45, 0.623, 0.1], [-1.714, 0.594, 0.09], [-1.741, 0.488, 0.1], [-1.457, 0.51, 0.12], red);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const material = new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
  });
  const hullMesh = new T.Mesh(geometry, material);
  hullMesh.scale.setScalar(0.84);
  hullMesh.renderOrder = 1;
  const path = new T.Vector2();
  // Match the same swells used by the channel surface. Sample the hull at both
  // ends so it pitches through a wave instead of floating parallel to the horizon.
  function surface(x: number, z: number, t: number) {
    return (
      -0.05 +
      0.075 * Math.sin(x * 0.76 + z * 1.6 + t * 0.67) +
      0.05 * Math.sin(z * 0.86 - x * 0.61 - t * 0.41) +
      0.024 * Math.sin(x * 2.94 + z * 2.55 + t * 0.88)
    );
  }
  let entered = 0,
    last = -1;
  return {
    mesh: hullMesh,
    path,
    update(t: number, opacity: number, dusk: number, passing: number) {
      if (last < 0 || t < last || t - last > 1) entered = t;
      last = t;
      const elapsed = t - entered;
      // One unhurried crossing. The reset is outside the frame, behind the mist.
      const x = ((elapsed * 0.155 + 24.61 + 9.8 * passing) % 52) - 26;
      const z = -25.72 + 0.097 * x;
      path.set(x, z);
      const bow = surface(x + 1.12, z + 0.107, t),
        stern = surface(x - 1.12, z - 0.107, t);
      const middle = surface(x, z, t);
      hullMesh.position.set(x, 0.033 + 0.41 * middle + 0.295 * (bow + stern), z);
      hullMesh.rotation.set(0.045 * Math.sin(t * 0.94 + 0.91), -0.097, Math.atan2(bow - stern, 2.24), 'YXZ');
      material.color.setRGB(1 - 0.6 * dusk, 1 - 0.65 * dusk, 1 - 0.44 * dusk);
      material.opacity = opacity * (1 - T.MathUtils.smootherstep(Math.abs(x), 18, 25));
      hullMesh.visible = material.opacity > 0.001;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
