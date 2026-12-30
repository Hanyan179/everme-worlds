// A translucent wash over the reading paper. The slow surface is drawn separately from the pond bed.
const turn = Math.PI * 2;
type Paint = CanvasRenderingContext2D;

export function sequence(seed: number) {
  let state = seed | 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 0) / 4294967296;
  };
}

function pad(g: Paint, x: number, y: number, size: number, angle: number, green: boolean) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.scale(size, size * 0.9);
  const contour = new Path2D();
  contour.moveTo(-0.04, 0);
  const radius = (a: number) => 1 + 0.044 * Math.sin(6 * a) + 0.023 * Math.cos(19 * a) + 0.031 * Math.sin(11 * a);
  for (let a = 0.17; a < turn - 0.16; a += 0.037) contour.lineTo(radius(a) * Math.cos(a), radius(a) * Math.sin(a));
  contour.closePath();
  g.save();
  g.translate(0.14, 0.19);
  g.fillStyle = 'rgba(25,75,75,.11)';
  g.fill(contour);
  g.restore();
  const tone = g.createLinearGradient(-1, -0.6, 0.85, 0.65);
  tone.addColorStop(0, green ? '#a8c491' : '#629897');
  tone.addColorStop(0.52, green ? '#7da980' : '#3d7b78');
  tone.addColorStop(1, green ? '#468379' : '#285f65');
  g.fillStyle = tone;
  g.fill(contour);
  g.lineWidth = 0.018;
  g.strokeStyle = 'rgba(230,246,201,.67)';
  g.stroke(contour);
  g.clip(contour);
  for (let a = 0.22; a < turn; a += 0.43) {
    g.save();
    g.rotate(a);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(0.59, -0.065, 1.06, 0.052);
    for (let k = 0; k < 4; k++) {
      g.moveTo(0.24 + k * 0.16, -0.02);
      g.lineTo(0.5 + k * 0.16, k % 2 ? 0.14 : -0.14);
    }
    g.lineWidth = 0.011;
    g.strokeStyle = 'rgba(226,240,180,.25)';
    g.stroke();
    g.restore();
  }
  for (const [u, v, r] of [
    [-0.37, 0.31, 0.084],
    [-0.46, 0.23, 0.026],
    [0.32, 0.44, 0.041],
  ]) {
    g.beginPath();
    g.arc(u, v, r, 0, turn);
    g.fillStyle = 'rgba(239,255,241,.57)';
    g.fill();
    g.strokeStyle = 'rgba(34,84,73,.55)';
    g.lineWidth = 0.018;
    g.stroke();
    g.beginPath();
    g.arc(u - r * 0.18, v - r * 0.3, r * 0.3, 0, turn);
    g.fillStyle = '#fff';
    g.fill();
  }
  g.restore();
}

function waterLily(g: Paint, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.scale(size, size * 0.76);
  for (let layer = 0; layer < 3; layer++) {
    const count = 11 - layer * 2;
    const r = 1 - 0.21 * layer;
    const petal = g.createLinearGradient(0, 0, 0, -r);
    petal.addColorStop(0, '#d99371');
    petal.addColorStop(0.5, '#ffdecc');
    petal.addColorStop(0.88, '#fffdf4');
    petal.addColorStop(1, '#f7a891');
    for (let i = 0; i < count; i++) {
      g.rotate(turn / count);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-0.4 * r, -0.44 * r, -0.16 * r, -0.81 * r, 0, -r);
      g.bezierCurveTo(0.14 * r, -0.83 * r, 0.35 * r, -0.35 * r, 0, 0);
      g.fillStyle = petal;
      g.fill();
      g.lineWidth = 0.014;
      g.strokeStyle = 'rgba(174,83,54,.25)';
      g.stroke();
    }
    g.rotate(0.25);
  }
  for (let a = 0; a < turn; a += 0.54) {
    g.beginPath();
    g.arc(Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.063, 0, turn);
    g.fillStyle = '#ebb048';
    g.fill();
  }
  g.restore();
}

function maple(g: Paint, x: number, y: number, size: number, tilt: number) {
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.scale(size, size * 0.82);
  g.strokeStyle = '#ad6044';
  g.lineWidth = 0.04;
  g.beginPath();
  g.moveTo(0, 0);
  g.quadraticCurveTo(0, 0.45, -0.23, 0.86);
  g.stroke();
  for (let i = -3; i <= 3; i++) {
    g.save();
    g.rotate(0.65 * i);
    const r = 1 - Math.abs(i) * 0.16;
    g.scale(r, r);
    g.beginPath();
    g.moveTo(0, 0.12);
    for (const sign of [-1, 1]) {
      for (let j = 0; j <= 12; j++) {
        const u = sign === -1 ? j / 12 : 1 - j / 12;
        const width = u === 0 ? 0.04 : Math.sin(u * Math.PI) ** 1.1 * (j % 2 === 0 ? 0.14 : 0.19);
        g.lineTo(width * sign, -u);
      }
    }
    g.closePath();
    g.fillStyle = i % 2 ? '#dc714a' : '#e5944a';
    g.fill();
    g.lineWidth = 0.021;
    g.strokeStyle = '#b55439';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -0.95);
    g.stroke();
    g.restore();
  }
  g.restore();
}

export function paintBank(g: Paint, w: number, h: number, month: number) {
  const size = Math.min(w, h);
  const summer = month >= 4 && month <= 8;
  const autumn = month >= 9 && month <= 11;
  const random = sequence(44);
  const haze = g.createRadialGradient(w * 0.53, h * 0.52, 0, w * 0.53, h * 0.52, Math.max(w, h) * 0.55);
  haze.addColorStop(0, summer ? '#91c8c1' : autumn ? '#9ac2c4' : '#a7becf');
  haze.addColorStop(0.59, summer ? '#b3d9cd' : '#bcdadd');
  haze.addColorStop(1, 'rgba(218,234,231,0)');
  g.fillStyle = haze;
  g.fillRect(0, 0, w, h);
  // Thin strokes of reflected sky, seed fixed so they do not jump on resize.
  for (let i = 0; i < 150; i++) {
    const x = random() * w,
      y = random() * h,
      r = (0.018 + random() * 0.21) * size;
    const patch = g.createRadialGradient(x, y, 0, x, y, r);
    patch.addColorStop(0, i % 4 === 0 ? 'rgba(49,109,124,0.18)' : 'rgba(255,255,235,0.22)');
    patch.addColorStop(1, 'rgba(204,223,214,0)');
    g.fillStyle = patch;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 4200; i++) {
    const x = random() * w,
      y = random() * h;
    g.fillStyle = i % 3 ? 'rgba(255,251,221,.21)' : 'rgba(20,92,111,.08)';
    g.fillRect(x, y, 0.3 + random() * 0.91, 0.7);
  }
  for (let i = 0; i < 48; i++) {
    const x = random() * w,
      y = random() * h;
    g.strokeStyle = 'rgba(251,255,252,.32)';
    g.lineWidth = random() * 1.2 + 0.36;
    g.beginPath();
    g.arc(x, y, random() * size * 0.13, 0.5 + i, 0.71 + i + random() * 0.43);
    g.stroke();
  }
  if (month >= 3 && month <= 11) {
    pad(g, w * 0.21, h * 0.77, size * 0.079, 2.4, false);
    pad(g, w * 0.14, h * 0.66, size * 0.106, 0.45, true);
    pad(g, w * 0.12, h * 0.79, size * 0.061, 0.1, false);
    pad(g, w * 0.84, h * 0.31, size * 0.081, 3.8, false);
    pad(g, w * 0.75, h * 0.21, size * 0.065, 2.15, true);
    if (summer || month === 3) {
      waterLily(g, w * 0.205, h * 0.695, size * 0.072);
      waterLily(g, w * 0.799, h * 0.248, size * 0.04);
    }
  }
  if (autumn) {
    maple(g, w * 0.84, h * 0.61, size * 0.056, 0.98);
    maple(g, w * 0.245, h * 0.26, size * 0.037, 2.72);
    maple(g, w * 0.8, h * 0.689, size * 0.025, -0.76);
  }
}

export function surfaceLight(g: Paint, w: number, h: number, time: number) {
  const size = Math.min(w, h);
  for (let i = 0; i < 67; i++) {
    const phase = i * 21.16;
    const x = w * (0.5 + Math.cos(phase) * 0.28 + Math.sin(phase * 1.76 + time * 0.21) * 0.14);
    const y = h * (0.5 + Math.sin(phase * 1.33) * 0.27 + Math.cos(phase * 1.38 + time * 0.13) * 0.16);
    const strength = Math.max(0, Math.sin(phase + time * (0.7 + (i % 5) * 0.17))) ** 4;
    if (strength < 0.02) continue;
    g.fillStyle = `rgba(255,255,250,${strength * 0.83})`;
    g.beginPath();
    g.ellipse(x, y, (0.6 + 1.45 * strength) * (size / 310), (0.8 * size) / 310, -0.42, 0, turn);
    g.fill();
    if (strength > 0.72 && i % 3 === 0) {
      const r = size * 0.013 * strength;
      g.strokeStyle = g.fillStyle;
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(x, y - r);
      g.lineTo(x, y + r);
      g.moveTo(x - r * 0.58, y);
      g.lineTo(x + r * 0.58, y);
      g.stroke();
    }
  }
}
