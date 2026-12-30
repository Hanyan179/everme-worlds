import { sequence } from './water';

type Paint = CanvasRenderingContext2D;
const tau = Math.PI * 2;
const sides = [-1, 1];
const varieties = [
  { ivory: '#fff3d4', ink: '#e6562d', trim: '#9e412d', fin: '#fff0cc', mark: '#e04925' },
  { ivory: '#e4e9dd', ink: '#31536a', trim: '#1e3b50', fin: '#b4d2d4', mark: '#1f4257' },
  { ivory: '#ffedb4', ink: '#f19324', trim: '#be6619', fin: '#ffce6f', mark: '#cb5a16' },
  { ivory: '#fff7e5', ink: '#e87c49', trim: '#904538', fin: '#fff8e2', mark: '#354b4e' },
];

function circle(g: Paint, x: number, y: number, r: number, paint: string) {
  g.beginPath();
  g.arc(x, y, r, 0, tau);
  g.fillStyle = paint;
  g.fill();
}

// The tail and paired fins share the spine's travelling wave. All measurements are in fish lengths.
export function drawKoi(
  g: Paint,
  id: number,
  variety: number,
  length: number,
  phase: number,
  turn: number,
  selected: boolean,
) {
  const random = sequence(id * 137 + 35);
  const hue = varieties[variety % varieties.length];
  const vigor = selected ? 1.08 : 0.88;
  const amplitude = vigor * (0.088 + random() * 0.034);
  const curve = (s: number) => Math.sin(phase - 4.4 * s) * (0.008 + amplitude * s * s) + (s - 0.28) ** 2 * turn * 0.139;
  const radius = (s: number) => Math.sin(Math.PI * s) ** 0.45 * (0.178 - s * 0.146) + 0.016 * s * s * s;
  const x = (s: number) => 0.33 - s * 0.76;
  const edge = (s: number, v: number) => curve(s) + radius(s) * v;
  const body = new Path2D();
  body.moveTo(x(0), curve(0));
  for (let j = 1; j <= 32; j++) body.lineTo(x(j / 32), edge(j / 32, 1));
  for (let j = 32; j >= 0; j--) body.lineTo(x(j / 32), edge(j / 32, -1));
  body.closePath();

  g.save();
  g.scale(length, length);
  g.lineCap = 'round';
  g.lineJoin = 'round';

  // A soft caustic shadow has its own displacement, not an outline around the body.
  g.save();
  g.translate(-0.016, selected ? 0.082 : 0.061);
  g.fillStyle = 'rgba(14,58,70,.13)';
  g.strokeStyle = 'rgba(17,70,73,.032)';
  g.fill(body);
  for (const d of [0.022, 0.044, 0.07, 0.1]) {
    g.lineWidth = d;
    g.stroke(body);
  }
  g.restore();

  const tailSway = (curve(1) - curve(0.9)) / 0.076;
  g.save();
  g.translate(x(1), curve(1));
  g.rotate(-Math.atan(tailSway) * 0.66);
  const flutter = Math.sin(phase - 5.4) * 0.058;
  const tail = g.createLinearGradient(0, 0, -0.297, 0);
  tail.addColorStop(0, hue.trim + 'c4');
  tail.addColorStop(0.32, hue.fin + 'e3');
  tail.addColorStop(0.84, hue.fin + '92');
  tail.addColorStop(1, '#fffdf346');
  for (const side of sides) {
    const fan = side * (0.135 + 0.025 * Math.cos(phase + side));
    const tip = flutter + fan;
    g.beginPath();
    g.moveTo(0.035, side * 0.018);
    g.bezierCurveTo(-0.11, side * 0.016, -0.168, tip + side * 0.013, -0.298, tip);
    g.bezierCurveTo(-0.255, tip * 0.84, -0.226, flutter + fan * 0.05, -0.178, flutter);
    g.quadraticCurveTo(-0.068, flutter * 0.3, 0.03, -side * 0.009);
    g.closePath();
    g.fillStyle = tail;
    g.fill();
    g.lineWidth = 0.004;
    g.strokeStyle = hue.trim + '5e';
    g.stroke();
    for (let j = 1; j < 10; j++) {
      const u = j / 10;
      g.beginPath();
      g.moveTo(0, side * 0.009 * u);
      g.bezierCurveTo(-0.12, 0, -0.146, flutter * 0.78 + fan * u * 0.91, -0.178 - u * 0.096, flutter + fan * u);
      g.strokeStyle = j % 3 ? '#ffffff87' : hue.trim + '66';
      g.lineWidth = 0.0027;
      g.stroke();
    }
  }
  g.restore();

  // A pectoral fan changes its opening as the fish turns into the current.
  for (const side of sides) {
    for (const s of [0.25, 0.59]) {
      g.save();
      g.translate(x(s), edge(s, side * 0.8));
      const size = s > 0.5 ? 0.52 : 1;
      g.scale(size, size * side);
      g.rotate(0.15 + 0.22 * Math.sin(phase * 0.67 + side * 1.3) + turn * side * 0.15);
      g.beginPath();
      g.moveTo(0.015, -0.01);
      g.bezierCurveTo(-0.006, 0.085, -0.054, 0.172, -0.156, 0.137);
      g.quadraticCurveTo(-0.176, 0.084, -0.06, -0.018);
      g.closePath();
      g.fillStyle = hue.fin + 'd1';
      g.fill();
      g.strokeStyle = hue.trim + '74';
      g.lineWidth = 0.003;
      g.stroke();
      for (let k = 1; k < 10; k++) {
        g.beginPath();
        g.moveTo(-0.018, 0);
        g.quadraticCurveTo(-0.038 - 0.008 * k, 0.072, -0.016 - 0.014 * k, 0.079 + Math.sin(k * 0.256) * 0.063);
        g.strokeStyle = k % 2 ? '#fffef4af' : hue.trim + '5e';
        g.lineWidth = 0.003;
        g.stroke();
      }
      g.restore();
    }
  }

  g.fillStyle = hue.ivory;
  g.fill(body);
  g.strokeStyle = hue.trim + '59';
  g.lineWidth = 0.005;
  g.stroke(body);
  g.save();
  g.clip(body);
  // The markings belong to the publication ID. A fish keeps them when the list is filtered.
  const patches = variety === 1 ? 7 : 5;
  for (let i = 0; i < patches; i++) {
    const s = i === 0 ? 0.115 : 0.19 + (0.73 * (i - 1 + random() * 0.53)) / (patches - 1);
    const u = i === 0 ? 0 : (random() - 0.5) * 1.3;
    const r = i === 0 ? 0.063 : 0.036 + random() * 0.064;
    const centerX = x(s),
      centerY = edge(s, u);
    g.beginPath();
    for (let a = 0; a < tau; a += 0.18) {
      const d = r * (0.98 + 0.14 * Math.cos(4 * a + i) + random() * 0.16);
      g.lineTo(centerX + Math.cos(a) * d, centerY + Math.sin(a) * d * (i === 0 ? 0.88 : 1.12));
    }
    g.closePath();
    g.fillStyle = i > 0 && i % 2 === 0 ? hue.mark : hue.ink;
    g.fill();
    g.lineWidth = 0.009;
    g.strokeStyle = hue.ink + '53';
    g.stroke();
  }

  for (let i = 0; i < 14; i++) {
    const s = 0.235 + i * 0.045;
    g.beginPath();
    for (let j = -3; j <= 3; j++) {
      const row = (j + (i % 2) * 0.5) * 0.28;
      const y = edge(s, row);
      const k = radius(s) * 0.149;
      g.moveTo(x(s), y - k);
      g.quadraticCurveTo(x(s) - 0.038, y, x(s), y + k);
    }
    g.strokeStyle = i % 3 ? '#fff8dd76' : '#a8744045';
    g.lineWidth = 0.0028;
    g.stroke();
  }
  // Cross-body shading follows the changing silhouette, including in a sharp turn.
  for (const side of sides) {
    const strip = new Path2D();
    for (let i = 0; i <= 26; i++) {
      const s = i / 26;
      strip.lineTo(x(s), edge(s, side));
    }
    for (let i = 26; i >= 0; i--) {
      const s = i / 26;
      strip.lineTo(x(s), edge(s, side * (0.61 + 0.15 * s)));
    }
    strip.closePath();
    g.fillStyle = side > 0 ? 'rgba(58,73,70,.2)' : 'rgba(249,255,243,.37)';
    g.fill(strip);
  }
  g.beginPath();
  g.moveTo(x(0.16), curve(0.16) - 0.016);
  for (let i = 17; i < 82; i++) g.lineTo(x(i / 100), curve(i / 100) - 0.016);
  g.lineWidth = 0.017;
  g.strokeStyle = '#fffcea58';
  g.stroke();
  g.beginPath();
  g.moveTo(x(0.28), curve(0.28));
  g.bezierCurveTo(x(0.46), curve(0.46) - 0.052, x(0.62), curve(0.62) + 0.013, x(0.79), curve(0.79));
  g.quadraticCurveTo(x(0.43), curve(0.43) - 0.012, x(0.28), curve(0.28));
  g.fillStyle = '#fff6dcc1';
  g.fill();
  g.restore();

  for (const sign of sides) {
    const eyeX = x(0.088),
      eyeY = edge(0.088, sign * 0.83);
    circle(g, eyeX, eyeY, 0.0165, hue.trim);
    circle(g, eyeX + 0.002, eyeY, 0.012, '#17333d');
    circle(g, eyeX + 0.005, eyeY - 0.004, 0.0042, '#fff');
    g.beginPath();
    g.moveTo(x(0.17), edge(0.17, 0.92 * sign));
    g.quadraticCurveTo(x(0.235), edge(0.21, sign * 0.78), x(0.22), edge(0.22, 0.47 * sign));
    g.strokeStyle = hue.trim + '9c';
    g.lineWidth = 0.004;
    g.stroke();
    g.beginPath();
    g.moveTo(x(0.02), edge(0.02, 0.83 * sign));
    g.quadraticCurveTo(0.344, curve(0) + 0.048 * sign, 0.334, curve(0) + 0.086 * sign);
    g.lineWidth = 0.003;
    g.strokeStyle = hue.trim + 'a4';
    g.stroke();
  }
  g.restore();
}
