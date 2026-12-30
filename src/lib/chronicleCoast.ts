// SPDX-License-Identifier: AGPL-3.0-only
// A little paper theatre inside the journal. The layers are cut once per
// canvas size. Only the light, train and a few independent pieces move.
type Ink = string | CanvasGradient | CanvasPattern;
type Pen = CanvasRenderingContext2D;
function seeds(s: number) {
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const limit = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const u = limit(x);
  return u * u * (3 - 2 * u);
};
function color(a: number, b: number, t: number) {
  const c = (p: number) => Math.round(((a >> p) & 255) * (1 - t) + ((b >> p) & 255) * t);
  return `rgb(${c(16)},${c(8)},${c(0)})`;
}
function rect(g: Pen, ink: Ink, x: number, y: number, w: number, h: number) {
  g.fillStyle = ink;
  g.fillRect(x, y, w, h);
}
function round(g: Pen, ink: Ink, x: number, y: number, r: number) {
  g.fillStyle = ink;
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fill();
}
function path(g: Pen, ink: Ink, shape: string) {
  g.fillStyle = ink;
  g.fill(new Path2D(shape));
}
function gradient(g: Pen, start: number, end: number, ...colors: string[]) {
  const dye = g.createLinearGradient(0, start, 0, end);
  colors.forEach((c, i) => dye.addColorStop(i / (colors.length - 1), c));
  return dye;
}
function pine(g: Pen, x: number, y: number, h: number, ink: string, r: () => number) {
  const w = (0.158 + 0.084 * r()) * h;
  g.fillStyle = ink;
  g.beginPath();
  g.moveTo(x, y - h);
  for (const s of [-1, 1]) {
    for (let i = 1; i <= 12; i++) {
      const f = i / 12;
      g.lineTo(x + s * (0.57 + 0.48 * r()) * w * f, y - h * (1 - 0.89 * f));
      g.lineTo(x + s * 0.449 * w * f, y - h * (1.08 - 0.89 * f));
    }
    g.lineTo(x + s * w * 0.133, y);
    g.lineTo(x, y);
    g.lineTo(x, y - h);
  }
  g.fill();
}
function tower(g: Pen) {
  const ivory = '#ffedc6',
    shade = '#e6b278',
    red = '#c3422c',
    blue = '#163e4d',
    deep = '#122f3e';
  // Tapered, slightly faceted masonry with paper tabs on the dusk side.
  path(g, ivory, 'M-20 -123 L19 -123 L32 0 H-32Z');
  path(g, shade, 'M-20 -123 H-3 L-5 0 H-32Z');
  path(g, red, 'M-24 -83 H23 L26 -51 H-27Z M-19 -121 H19 L20 -109 H-21Z');
  path(g, '#96342a', 'M-24 -83 H-4 L-5 -51 H-27Z M-19 -121 H-4 L-4 -109 H-21Z');
  path(g, blue, 'M-29 -129 H29 L19 -119 H-19Z M-19 -133 V-157 H19 V-133Z M-6 0 V-21 Q0 -28 6 -21 V0Z');
  rect(g, '#f7b054', -17, -155, 34, 19);
  rect(g, '#fff5bb', -3, -155, 19, 19);
  for (const dx of [-10, -1, 9]) rect(g, blue, dx, -156, 1.9, 20);
  for (const h of [-103, -76, -45]) rect(g, deep, 4, h, 4, 10);
  path(g, red, 'M-25 -157 L0 -177 L25 -157Z');
  path(g, '#84342f', 'M-25 -157 L0 -177 L-5 -157Z');
  rect(g, blue, -24, -158, 48, 3);
  rect(g, deep, -1, -186, 2, 12);
  round(g, deep, 0, -184, 3);
  for (let x = -27; x <= 27; x += 6) rect(g, deep, x, -141, 1.4, 12);
  rect(g, deep, -28, -141, 56, 1.6);
  rect(g, deep, -30, -132, 60, 4);
  // Low station building. A small repeated warm light mirrors the house.
  rect(g, ivory, 26, -24, 61, 25);
  path(g, shade, 'M25 -25 L42 -45 L59 -25 V1 H25Z');
  path(g, red, 'M41 -46 H77 L94 -24 H58Z');
  path(g, blue, 'M20 -24 L41 -48 L62 -24 L58 -22 L41 -41 L25 -23Z');
  rect(g, deep, 31, -2, 57, 4);
  for (const x of [37, 65, 75]) {
    rect(g, deep, x, -17, 7, 10);
    rect(g, '#ffd381', x + 1, -16, 4, 8);
  }
  rect(g, red, 69, -51, 5, 11);
}

function printTrain(g: Pen, lit: number) {
  const cream = '#ffe8a7',
    red = '#c74232',
    steel = '#162b3c';
  for (let j = 0; j < 3; j++) {
    g.save();
    g.translate((j - 1) * 63, 0);
    rect(g, steel, -30, -5, 62, 5);
    rect(g, '#284759', -28, -22, 57, 5);
    rect(g, red, -30, -19, 61, 15);
    rect(g, cream, -30, -17, 61, 8);
    rect(g, cream, -30, -7, 61, 1.3);
    for (let k = -27; k < 29; k += 7.1) {
      rect(g, color(0x294554, 0xffcd76, lit), k, -16, 5.3, 6);
    }
    for (const x of [-21, 22]) round(g, steel, x, -2.1, 3.3);
    if (j === 2) rect(g, cream, 29, -12, 3, 6);
    g.restore();
  }
}

function frame(canvas: HTMLCanvasElement, print = false) {
  const density = Math.min(2, devicePixelRatio || 1);
  const width = print ? 582 : Math.max(1, Math.round(canvas.clientWidth * density));
  const height = print ? 258 : Math.max(1, Math.round(canvas.clientHeight * density));
  const W = 1000,
    H = (height / width) * W,
    scale = width / W;
  const sea = H * 0.571,
    rail = H * 0.729;
  const mast = H * 0.711,
    rock = H * 0.371;
  const lensX = 253,
    lensY = mast - 0.816 * rock;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  canvas.width = width;
  canvas.height = height;
  // Leave overscan for the small parallax at either edge.
  function layer(draw: (g: Pen) => void) {
    const layer = document.createElement('canvas');
    layer.width = Math.ceil(width * 1.136);
    layer.height = height;
    const g = layer.getContext('2d');
    if (g) {
      g.scale(scale, scale);
      g.translate(66, 0);
      draw(g);
    }
    return layer;
  }
  function ridges(y: number, depth: number, ink: string, seed: number) {
    return layer((g) => {
      const r = seeds(seed);
      const h = (x: number) =>
        y +
        depth *
          (0.273 * Math.sin(x * 0.029 + seed) +
            0.61 * Math.cos(0.011 * x + seed * 0.723) +
            0.21 * Math.sin(0.056 * x)) *
          H;
      g.beginPath();
      g.moveTo(-68, H);
      for (let x = -68; x < 1070; x += 5) g.lineTo(x, h(x) + r() * 3);
      g.lineTo(1070, H);
      g.fillStyle = ink;
      g.fill();
    });
  }
  const crest = ridges(0.514 * H, 0.079, '#d39773', 982);
  const remote = ridges(0.566 * H, 0.113, '#557e87', 16);
  const edge = layer((g) => {
    const r = seeds(713);
    const hill = (x: number) => H * (0.62 - 0.145 * Math.cos(x * 0.005 + 0.241) + 0.026 * Math.sin(x * 0.024));
    g.beginPath();
    g.moveTo(-68, H);
    for (let x = -68; x < 1080; x += 4) g.lineTo(x, hill(x) + 3 * r());
    g.lineTo(1080, H);
    g.fillStyle = '#245765';
    g.fill();
    for (let i = 0; i < 342; i++) {
      const x = r() * 1140 - 70;
      if (x < 378 || x > 763) pine(g, x, hill(x) + 4, 4 + r() ** 3 * 24, '#245765', r);
    }
  });
  const viaduct = layer((g) => {
    const tint = '#173e50';
    g.save();
    g.translate(0, rail + 3);
    g.scale(1, Math.max(1, H * 0.00236));
    for (let x = 363; x <= 1084; x += 93) {
      path(g, tint, `M ${x} 105 v-105 h94 v105 h-11 v-48 C ${x + 83} 5 ${x + 12} 5 ${x + 12} 57 V105 Z`);
      rect(g, '#2b6170', x + 7, 13, 3, 87);
      rect(g, '#193b49', x - 1, 37, 15, 5);
      rect(g, '#173e50', x + 3, -9, 1.46, 8);
      rect(g, '#173e50', x + 47, -9, 1.46, 8);
      rect(g, '#173e50', x, -8, 94, 1.18);
      rect(g, '#a15b40', x + 3, 41, 7, 1.21);
      rect(g, '#102e3e', x - 1, 96, 15, 11);
    }
    rect(g, tint, 361, -2, 730, 9);
    rect(g, '#ba6140', 361, -2, 730, 3);
    g.restore();
  });
  const bank = layer((g) => {
    const r = seeds(84);
    g.save();
    g.translate(lensX, mast);
    g.scale(rock / 176, rock / 176);
    tower(g);
    g.restore();
    const left = (x: number) =>
      mast + H * (0.009 * Math.sin(0.048 * x) + 0.17 * smooth((x - 332) / 227) - 0.142 * smooth((188 - x) / 206));
    const right = (x: number) => H * (0.846 - 0.27 * smooth((x - 766) / 262) + 0.008 * Math.sin(x * 0.049));
    for (const s of [1, -1]) {
      const level = s === 1 ? left : right;
      const x1 = s === 1 ? -68 : 657,
        x2 = s === 1 ? 519 : 1069;
      g.fillStyle = s === 1 ? '#103747' : '#16444d';
      g.beginPath();
      g.moveTo(x1, H);
      for (let x = x1; x < x2; x += 6)
        g.lineTo(x, level(x) - r() * 8 + 0.162 * H * (s === 1 ? smooth((x - 388) / 121) : 1 - smooth((x - 661) / 111)));
      g.lineTo(x2, s === 1 ? H * 0.956 : 0.914 * H);
      g.lineTo(x2, H);
      g.fill();
      for (let j = 0; j < 91; j++) {
        const x = x1 + r() * (x2 - x1);
        if ((s === 1 && ((x > 187 && x < 369) || x > 394)) || (s === -1 && x < 771)) continue;
        const h = 16 + r() ** 3 * H * (s === 1 ? (x < 190 ? 0.27 : 0.083) : x > 826 ? 0.218 : 0.058);
        pine(g, x, level(x) + 11, h, s === 1 ? '#103747' : '#16444d', r);
      }
    }
    for (let i = 0; i < 61; i++) {
      const x = -31 + 462 * r(),
        y = left(x) + 9 + 32 * r();
      path(g, i % 4 ? '#1a4b53' : '#367073', `M${x} ${y} l${6 + r() * 34} 3 l-13 4 l-18 -2 Z`);
    }
  });
  const first = layer((g) => {
    const r = seeds(984);
    const slope = (x: number) => H * (0.957 - 0.133 * Math.cos(0.00628 * x) + 0.021 * Math.cos(x * 0.017));
    g.beginPath();
    g.moveTo(-68, H);
    for (let x = -68; x < 1080; x += 8) g.lineTo(x, slope(x) - r() * 4);
    g.lineTo(1080, H);
    g.fillStyle = '#0b2737';
    g.fill();
    for (let i = 0; i < 676; i++) {
      const x = r() * 1142 - 71,
        y = slope(x) + r() * 19;
      const h = (0.014 + 0.143 * r() ** 3) * H;
      const drift = 0.246 * h * Math.cos(0.047 * x);
      const ink = i % 6 ? '#0b2737' : '#427575';
      path(g, ink, `M ${x} ${y} q-3 ${-h * 0.67} ${drift} ${-h} q ${-drift * 0.4 + 3} ${h * 0.48} ${3 - drift} ${h} Z`);
      if (i % 21 === 0) round(g, i % 2 ? '#fbbe5d' : '#d65e34', x + drift, y - h, 1.6 + r() * 3.7);
    }
    for (const x of [-27, 48, 913, 977, 1048]) pine(g, x, H * 0.994, H * (0.24 + 0.481 * r()), '#0a2435', r);
  });
  const dust = document.createElement('canvas');
  dust.width = 211;
  dust.height = 197;
  const nib = dust.getContext('2d');
  if (nib) {
    const r = seeds(431),
      grain = nib.createImageData(dust.width, dust.height);
    for (let i = 0; i < grain.data.length; i += 4) {
      const warm = r() > 0.48 ? 255 : 8;
      grain.data[i] = warm;
      grain.data[i + 1] = warm;
      grain.data[i + 2] = warm;
      grain.data[i + 3] = r() ** 1.65 * 23;
    }
    nib.putImageData(grain, 0, 0);
  }
  const fibre = ctx.createPattern(dust, 'repeat');
  return (time: number, u: number, view: number, open: number) => {
    const g = ctx;
    const night = smooth((u - 0.433) / 0.57);
    const sx = 411 + 236 * u;
    const sy = H * (0.293 + 0.071 * Math.cos(6.284 * u) + 0.109 * u);
    const sunset = smooth(u / 0.471);
    const sky = color(0x4a9eaa, 0xcc5b49, sunset);
    const dye = gradient(
      g,
      0,
      sea,
      night ? color(0xcc5b49, 0x123251, night) : sky,
      color(0xf2b06e, 0x375780, night),
      color(0xffe6ac, 0xd68276, night),
    );
    g.setTransform(scale, 0, 0, scale, 0, 0);
    rect(g, dye, 0, 0, W, H);
    const draw = (image: HTMLCanvasElement, factor: number, delay: number) => {
      const fold = smooth((open - delay) / (1 - delay));
      g.save();
      g.translate(0, H);
      g.scale(1, 0.136 + 0.864 * fold);
      g.translate(0, -H);
      g.shadowColor = 'rgba(11,33,45,.44)';
      g.shadowOffsetY = (-1 - 1.74 * factor) * scale;
      g.shadowBlur = (2.37 + factor * 1.263) * scale;
      g.drawImage(image, -66 - view * factor, 0, 1136, H);
      g.restore();
    };
    const r = seeds(501);
    g.globalAlpha = night;
    for (let i = 0; i < 124; i++) round(g, '#ffebae', r() * 1000, r() * sea, 0.39 + r() ** 4 * 1.63);
    g.globalAlpha = 1;
    const orb = Math.min(92, H * 0.145);
    for (let j = 3; j >= 1; j--) {
      g.globalAlpha = 0.062;
      round(g, '#ffedbf', sx, sy, orb * (1 + 0.307 * j));
    }
    g.globalAlpha = 1;
    round(g, color(0xfff6c6, 0xffd894, night), sx, sy, orb);
    for (let i = 0; i < 26; i++) {
      const x = -160 + ((r() * 1280 + time * (1.54 + r() * 2.41)) % 1320);
      const y = (0.067 + r() * 0.438) * H;
      g.globalAlpha = 0.122 + r() * 0.33;
      path(g, '#fff8dc', `M${x} ${y} q43 ${-3 - 11 * r()} 80 -3 l${32 + 57 * r()} 3 Z`);
    }
    g.globalAlpha = 1;
    draw(crest, 0.31, 0);
    draw(remote, 0.52, 0.056);
    draw(edge, 0.831, 0.108);
    rect(
      g,
      gradient(g, sea, H, color(0x5da7a4, 0x418599, night), color(0x1a5269, 0x152f57, night)),
      0,
      sea + 1,
      1000,
      H - sea,
    );
    for (let i = 0; i < 236; i++) {
      const x = r() * 1000;
      const y = r() * (H - sea);
      g.globalAlpha = 0.207 + r() * 0.46;
      rect(
        g,
        Math.abs(x - sx) < 32 + y * 0.58 ? '#ffefb0' : '#abe0c7',
        x + 4 * Math.sin(i + time),
        sea + y,
        3 + r() * 25,
        0.46 + r() * 1.5,
      );
    }
    g.globalAlpha = 1;
    // The piers are also cut into the reflected strip below the arches.
    for (let i = 0; i < 5; i++) {
      const x = 371 + i * 93 - view * 1.163;
      g.globalAlpha = 0.266;
      for (let j = 0; j < 11; j++) {
        const y = rail + 108 * Math.max(1, H * 0.00236) + 3 * j;
        rect(g, '#0a2235', x - 7 + (5 + r() * 6) * Math.sin(0.731 * time + 4.2 * j), y, 11 + r() * 7, 2.7);
      }
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 6; i++) {
      const x = 512 + 46 * i + 22 * Math.sin(0.538 * i + 0.242 * time) - view * 0.88;
      const y = H * (0.161 + 0.067 * Math.sin(i * 1.497)) + 0.122 * (x - 611) + 5 * Math.sin(0.96 * time + i);
      g.save();
      g.translate(x, y);
      const k = 0.675 + r() * 0.449;
      g.scale(k, k * (0.846 + 0.392 * Math.sin(3.122 * time + i)));
      path(g, color(0x1a3c4c, 0xd9bd8a, night), 'M -20 -6 Q -8 -8 0 0 Q 6 -9 21 -9 Q 9 -6 0 6 Q -8 -4 -20 -6');
      g.restore();
    }
    draw(viaduct, 1.163, 0.148);
    if (open > 0.148) {
      const fold = smooth((open - 0.148) / 0.852);
      g.save();
      g.translate(
        437 + 282 * u + 8 * Math.sin(time * 0.53) - view * 1.163,
        H - (H - rail - 1) * (0.136 + 0.864 * fold),
      );
      g.scale(0.942, 0.942 * fold);
      printTrain(g, night);
      g.restore();
    }
    draw(bank, 1.61, 0.234);
    if (open > 0.811) {
      const hx = lensX - view * 1.61,
        hy = H - (H - lensY) * (0.136 + 0.864 * smooth((open - 0.234) / 0.766));
      g.save();
      g.translate(hx, hy);
      g.rotate(-0.049 + 0.121 * Math.sin(time * 0.617));
      g.globalAlpha = (0.173 + 0.407 * night) * smooth((open - 0.811) / 0.189);
      const beam = g.createLinearGradient(0, 0, 671, 0);
      beam.addColorStop(0, '#fff496');
      beam.addColorStop(1, 'rgba(255,239,165,0)');
      path(g, beam, 'M0 -5 L710 -95 V101 L0 5 Z');
      g.globalAlpha = 0.34 + 0.28 * night;
      round(g, '#ffe986', 0, 0, rock * 0.133);
      g.restore();
    }
    draw(first, 2.083, 0.374);
    if (fibre) {
      g.resetTransform();
      rect(g, fibre, 0, 0, width, height);
    }
  };
}

/** Cache one set of paper cuts for the texture on the actual journal.
 * The selected page and its illustration use the same time of day. */
export function journalPrint() {
  const sheet = document.createElement('canvas');
  const cut = frame(sheet, true);
  return (page: number, total: number) => {
    cut?.(0, total > 1 ? page / (total - 1) : 0.37, 0, 1);
    return sheet;
  };
}

export function openChronicle(canvas: HTMLCanvasElement, read: () => number) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let draw: ReturnType<typeof frame>,
    raf = 0,
    last = 0,
    u = read(),
    pan = 0,
    angle = 0;
  const start = performance.now();
  function paint(now: number) {
    if (!reduce.matches && last && now - last < 32) {
      raf = requestAnimationFrame(paint);
      return;
    }
    const delta = last ? Math.min(0.127, (now - last) / 1000) : 0;
    last = now;
    const follow = reduce.matches ? 1 : 1 - Math.exp(-delta * 5.31);
    u += (read() - u) * follow;
    angle += (pan - angle) * follow;
    draw?.(reduce.matches ? 0 : (now - start) / 1000, u, angle, reduce.matches ? 1 : limit((now - start) / 1017));
    raf = reduce.matches ? 0 : requestAnimationFrame(paint);
  }
  function refresh() {
    if (!raf) raf = requestAnimationFrame(paint);
  }
  const resize = new ResizeObserver(() => {
    draw = frame(canvas);
    refresh();
  });
  resize.observe(canvas);
  function aim(e: PointerEvent) {
    pan = reduce.matches ? 0 : 28 * ((e.clientX - canvas.getBoundingClientRect().left) / canvas.clientWidth - 0.5);
  }
  function clear() {
    pan = 0;
  }
  canvas.addEventListener('pointermove', aim);
  canvas.addEventListener('pointerleave', clear);
  reduce.addEventListener('change', refresh);
  refresh();
  return {
    refresh,
    dispose() {
      cancelAnimationFrame(raf);
      resize.disconnect();
      canvas.removeEventListener('pointermove', aim);
      canvas.removeEventListener('pointerleave', clear);
      reduce.removeEventListener('change', refresh);
    },
  };
}
