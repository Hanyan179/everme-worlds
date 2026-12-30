// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

// Two inks and a warm stock. Only original line work is uploaded to
// the GPU. Text, profile entries and source media stay in the reader.
export const black = '#101820',
  paper = '#fff9e9',
  red = '#cf3827',
  white = '#fffef6';
export function random(initial: number) {
  let state = initial;
  return () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
}
export function nib(c: CanvasRenderingContext2D) {
  const paths = (d: string, fill: CanvasRenderingContext2D['fillStyle'] | null = null, weight = 0, stroke = black) => {
    const shape = new Path2D(d);
    if (fill) {
      c.fillStyle = fill;
      c.fill(shape);
    }
    if (weight) {
      c.lineWidth = weight;
      c.strokeStyle = stroke;
      c.stroke(shape);
    }
  };
  const line = (x: number, y: number, u: number, v: number, weight = 1, stroke = black) => {
    c.strokeStyle = stroke;
    c.lineWidth = weight;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  };
  const oval = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: CanvasRenderingContext2D['fillStyle'],
    angle = 0,
  ) => {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
    c.fill();
  };
  const box = (x: number, y: number, w: number, h: number, color: CanvasRenderingContext2D['fillStyle']) => {
    c.fillStyle = color;
    c.fillRect(x, y, w, h);
  };
  function dots(amount: number, colour = black, base = paper, cell = 7) {
    const screen = document.createElement('canvas');
    screen.width = screen.height = cell * 2;
    const v = screen.getContext('2d');
    if (!v) return base;
    v.fillStyle = base;
    v.fillRect(0, 0, cell * 2, cell * 2);
    v.fillStyle = colour;
    for (let i = 0; i < 2; i++) {
      v.beginPath();
      v.arc((i + 0.5) * cell, (i + 0.5) * cell, cell * amount, 0, Math.PI * 2);
      v.fill();
    }
    return c.createPattern(screen, 'repeat') ?? base;
  }
  // Pen accelerates towards the tip, giving each line its own taper.
  const flick = (x: number, y: number, ax: number, ay: number, u: number, v: number, width: number, color = black) => {
    const dx = u - x,
      dy = v - y;
    const k = width / Math.max(1, Math.hypot(dx, dy));
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(ax, ay, u, v);
    c.quadraticCurveTo(ax + dy * k, ay - dx * k, x + dy * k * 0.72, y - dx * k * 0.72);
    c.fill();
  };
  const crop = (d: string, work: () => void) => {
    c.save();
    c.clip(new Path2D(d));
    work();
    c.restore();
  };
  return { path: paths, line, oval, box, dots, flick, crop };
}
export function print(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, scale = 1) {
  // The CLI can validate the camera and pick targets without a DOM.
  if (typeof document === 'undefined') return new T.Texture();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Drawing surface unavailable');
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  draw(ctx);
  const image = new T.CanvasTexture(canvas);
  image.anisotropy = 4;
  return image;
}
