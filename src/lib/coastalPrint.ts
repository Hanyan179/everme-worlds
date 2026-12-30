// SPDX-License-Identifier: AGPL-3.0-only
// A single illustration connects the book on the desk, the visitor's
// postcard, and the red train along the coast. No remote artwork.
export function drawCoastalPrint(canvas: HTMLCanvasElement) {
  canvas.width = 520;
  canvas.height = 700;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const line = (x: number, y: number, u: number, v: number, color: string, w: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(u, v);
      ctx.stroke();
    };
    const rect = (x: number, y: number, w: number, h: number, c: string) => {
      ctx.fillStyle = c;
      ctx.fillRect(x, y, w, h);
    };
    const paper = '#fff0cd',
      deep = '#253646',
      red = '#c63227';
    rect(0, 0, 520, 700, paper);
    ctx.save();
    ctx.beginPath();
    ctx.rect(36, 24, 462, 558);
    ctx.clip();
    const sky = ctx.createLinearGradient(0, 0, 0, 530);
    sky.addColorStop(0, '#1361a1');
    sky.addColorStop(0.47, '#86dce5');
    sky.addColorStop(0.8, '#ffe0a5');
    ctx.fillStyle = sky;
    ctx.fillRect(30, 0, 480, 584);
    ctx.fillStyle = '#fff7b9';
    ctx.beginPath();
    ctx.arc(322, 272, 57, 0, 2 * Math.PI);
    ctx.fill();
    for (let i = 0; i < 37; i++) {
      const x = 45 + i * 15;
      const y = 168 - 51 * Math.sin(i * 0.247) + 13 * Math.sin(i * 0.819);
      ctx.fillStyle = i % 5 ? '#f8f8ec' : '#fff7e1';
      ctx.beginPath();
      ctx.ellipse(x, y, 38, 14 + 17 * Math.abs(Math.cos(i)), 0, 0, 2 * Math.PI);
      ctx.fill();
    }
    rect(21, 364, 512, 236, '#1e87ae');
    for (let i = 0; i < 113; i++) {
      const t = i * 3.361,
        x = 320 + Math.sin(t * 6.73) * i * 1.07;
      rect(x, 369 + i * 1.93, Math.abs(Math.sin(t)) * 19, 2, i % 3 ? '#9be3df' : paper);
    }
    ctx.translate(16, 372);
    ctx.rotate(-0.103);
    rect(0, 23, 540, 15, deep);
    for (const x of [46, 265, 484]) {
      rect(x, 37, 25, 311, deep);
      line(x, 112, x - 69, 37, deep, 9);
      line(x + 22, 112, x + 92, 37, deep, 9);
    }
    for (let i = 0; i < 3; i++) {
      const x = i * 136 + 34;
      rect(x, -31, 133, 49, red);
      rect(x + 2, -33, 127, 5, paper);
      rect(x + 1, 17, 131, 7, deep);
      rect(x, -21, 133, 16, paper);
      for (let j = 0; j < 8; j++) rect(x + 6 + 16 * j, -20, 10, 14, j % 5 ? deep : '#fbba48');
    }
    line(0, -71, 551, -76, deep, 3);
    line(90, -112, 90, 22, deep, 6);
    line(58, -74, 129, -74, deep, 4);
    ctx.restore();
    ctx.fillStyle = deep;
    ctx.font = '500 24px Georgia';
    ctx.fillText('E V E R M E', 46, 642);
    ctx.textAlign = 'right';
    ctx.font = 'italic 42px Georgia';
    ctx.fillText('01', 478, 651);
    rect(8, 0, 6, 700, '#905842');
  }
}
