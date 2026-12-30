// SPDX-License-Identifier: AGPL-3.0-only
import { black as ink, paper, white, red, nib, random, print } from './pen';

// The station is drawn in layers. The overhead wires, the viaduct
// and the car are separated by the movement of the page.
export function seawall() {
  return print(
    1680,
    1000,
    (c) => {
      const { path, oval, line, box, dots, flick, crop } = nib(c);
      const r = random(43777);
      const veil = dots(0.196),
        grey = dots(0.324),
        shade = dots(0.24, paper, ink);
      box(0, 0, 1680, 1000, paper);
      const sky = c.createLinearGradient(0, 0, 0, 493);
      sky.addColorStop(0, '#77818a');
      sky.addColorStop(0.69, '#eae4d4');
      sky.addColorStop(1, paper);
      box(0, 0, 1680, 523, sky);
      box(0, 0, 1680, 494, dots(0.26, ink, 'transparent', 6));
      const sunX = 598,
        sunY = 304;
      oval(sunX, sunY, 158, 158, paper);
      oval(sunX, sunY, 154, 154, red);
      for (let i = 0; i < 77; i++) {
        const b = (r() - 0.5) * 305;
        const h = Math.sqrt(154 * 154 - b * b);
        const u = (r() - 0.5) * h;
        flick(
          sunX + u,
          sunY + b,
          sunX + u + 5 + r() * 9,
          sunY + b + 0.36,
          sunX + u + 12 + r() * 11,
          sunY + b + r(),
          0.66 + r() * 0.62,
          '#f59c75',
        );
      }
      // Rain clouds coming apart in the wind, reserved whites on one edge.
      function cloud(x: number, y: number, scale: number) {
        c.save();
        c.translate(x, y);
        c.scale(scale, scale);
        for (let j = 0; j < 19; j++) {
          const u = j / 18;
          const top = (1 - Math.sin(Math.PI * u)) * 142 - 119;
          const radius = 37 + r() ** 1.5 * 63;
          const xx = j * 23 + 31 * (r() - 0.5),
            yy = top + 22 * Math.sin(8 * u) + r() * 22;
          oval(xx, yy, radius * 1.33, radius, ink);
          oval(xx - 1, yy + 2, radius * 1.328, radius, white);
          oval(xx - 8, yy + 15, radius * 1.104, radius * 0.832, veil);
          oval(xx + 13, yy - 12, radius * 0.862, radius * 0.722, paper);
          for (let k = 0; k < 4; k++) {
            const a = xx - 13 + r() * 37,
              b = yy - radius * r();
            flick(a, b, a - 39, b + 12, a - 128 * r(), b + 14 * r(), 1.12 + r() * 2, white);
          }
        }
        path('M-141 86 C43 -18 104 1 183 -68 Q296 -79 471 23 L702 79 L582 112Z', paper);
        for (let i = 0; i < 67; i++) {
          const u = r() * 592 - 56,
            y = 16 + r() * 61;
          flick(
            u,
            y,
            u + 38,
            y - 13,
            u + 71 + r() * 177,
            y - 23 - r() * 4,
            0.714 + r() * 4.691,
            r() < 0.37 ? ink : white,
          );
        }
        c.restore();
      }
      cloud(-87, 307, 0.927);
      cloud(881, 353, 1.341);
      cloud(1323, 141, 1.56);
      for (let i = 0; i < 103; i++) {
        const u = 1680 * r(),
          y = 57 + 321 * r();
        if (Math.hypot(u - sunX, y - sunY) < 178) continue;
        const s = r() < 0.75 ? 1 : -1;
        flick(
          u,
          y,
          u + s * 59,
          y - s * 8,
          u + s * (172 * r() + 63),
          y - s * 27,
          1.236 + r() * 3.84,
          r() < 0.658 ? white : ink,
        );
      }
      // Cliffs facing the same sun as the red bridge on the cover.
      const coast =
        'M0 552 L0 306 L75 282 L96 294 L156 311 L204 302 L242 358 L281 357 L312 395 L341 403 L367 460 L498 482 L571 521 L703 503 L744 479 L848 452 L901 399 L983 419 L1029 347 L1077 371 L1189 302 L1294 296 L1418 225 L1610 288 L1680 319 L1680 610Z';
      path(coast, grey, 4.8);
      crop(coast, () => {
        for (let i = 0; i < 319; i++) {
          const x = r() * 1720,
            y = 183 + 327 * r();
          line(x, y, x - 63 * r(), y + 86 + r() * 168, r() * 4 + 1.43, r() < 0.52 ? ink : white);
        }
      });
      path(
        'M127 438L211 391L277 433L326 431L377 475L459 494L581 524L730 501L766 457L798 469L918 417L1014 437L1070 402L1145 428L1210 355L1270 361L1369 278L1443 289L1551 235L1681 209L1690 571L0 561L0 466Z',
        shade,
        3.6,
      );
      box(0, 517, 1680, 500, white);
      box(0, 518, 1680, 484, grey);
      for (let i = 0; i < 1426; i++) {
        const z = r(),
          x = r() * 1712,
          y = 519 + 481 * z * z;
        const w = (11 + r() * 54) * (1 + z);
        const colour = Math.abs(x - sunX) < (71 + 54 * z) * r() ? white : r() < 0.487 ? ink : paper;
        flick(x, y, x + w * 0.617, y - 3 * r(), x + w, y - (2 + 9 * z) * r(), 0.317 + 6 * r() * z, colour);
      }
      // White sail, breakwater and a row of small roofs.
      for (const [x, y, t] of [
        [813, 584, 0.87],
        [1073, 558, 0.534],
        [411, 567, 0.687],
        [293, 651, 1.1],
      ]) {
        c.save();
        c.translate(x, y);
        c.scale(t, t);
        path('M-56 -3 L33 -8 L49 -16 L34 1 L-41 5 Z M-8 -8 L-7 -91 L-2 -93 L-3 -11Z', ink);
        path('M-14 -12 L-11 -81 L-48 -8Z M-1 -15 Q34 -16 46 -29 Q20 -35 2 -96Z', paper, 2.47);
        line(-63, 12, 51, 9, 3, white);
        c.restore();
      }
      for (let j = 0; j < 76; j++) {
        const u = j * 0.013;
        const x = 967 + u * 748,
          y = 555 - 163 * u + Math.sin(17 * u) * 76 - r() * 71;
        const w = 12 + r() * 52,
          h = 28 + r() * 84;
        box(x, y, w, h, ink);
        box(x + 2, y + 3, w * 0.74, h - 3, j % 4 ? white : veil);
        path(
          `M${x - 7} ${y} l${w * 0.44} -${w * 0.237} h${w * 0.53} l${w * 0.31} ${w * 0.237} Z`,
          j % 6 === 0 ? red : ink,
          2,
        );
        for (let i = 0; i < 3; i++)
          for (let k = 0; k < 3; k++) box(x + 3 + k * w * 0.207, y + 6 + i * h * 0.211, w * 0.131, h * 0.097, ink);
      }
      for (let i = 0; i < 222; i++) {
        const x = r() < 0.54 ? -14 + r() * 281 : 1092 + r() * 673,
          y = 504 + r() * 173 - 56 * Math.sin(x * 1.74);
        const d = 6 + r() ** 2 * 37;
        oval(x, y, d * 1.1, d, ink);
        oval(x - 3, y - 3, d, d * 0.78, shade);
      }
      for (const [x, y, w] of [
        [391, 188, 14],
        [777, 176, 28],
        [817, 135, 16],
        [726, 203, 18],
        [832, 211, 9],
        [470, 257, 13],
      ]) {
        c.save();
        c.translate(x, y);
        c.scale(w / 42, w / 42);
        c.rotate(r() * 0.48 - 0.3);
        path('M-46 -9 Q-19 -16 0 3 Q18 -13 40 -17 Q22 -9 2 11 Q-19 -5 -46 -9Z', ink);
        c.restore();
      }
      for (let k = 0; k < 56; k++) {
        const x = r() * 1675,
          y = 739 + 251 * r();
        flick(x, y, x + 81, y - 23, x + 137 + r() * 245, y - 22 - r() * 19, 3 + r() * 6, r() > 0.68 ? white : ink);
      }
    },
    1.1,
  );
}

export function viaduct() {
  return print(1680, 1000, (c) => {
    const { path, box, line, dots, flick } = nib(c);
    const r = random(641),
      steel = dots(0.412);
    const deck = (x: number) => 664 - 0.089 * x;
    // The piers and the handrail recede toward the right.
    for (let k = 0; k < 8; k++) {
      const x = -21 + k * 229,
        h = deck(x),
        scale = 1.11 - k * 0.061;
      c.save();
      c.translate(x, h);
      c.scale(scale, scale);
      path('M-32 28H37L53 395H-44Z', steel, 6);
      path('M-27 43 L-18 291 L-33 353 M11 29 L25 372 H48 L36 29Z', ink, 4);
      path('M-93 42 L-37 81 L-24 116 L-128 42Z M29 97 L112 39 L137 43 L16 132Z', red, 6);
      box(-49, 29, 101, 44, ink);
      for (let i = 0; i < 11; i++) line(-17, 97 + i * 23, 9, 89 + i * 23, 1.43);
      c.restore();
    }
    path('M-20 652L1690 500V547L-20 717Z', ink);
    path('M-18 669L1710 517L1708 538L-18 704Z', red);
    for (let i = 0; i < 145; i++) {
      const x = 12 * i,
        y = deck(x);
      line(x, y - 5, x + 21, y + 28, 3.73);
      line(x, y - 4, x - 23, y + 31, 2.54);
      if (i % 3 === 0) line(x, y - 19, x + 1, y - 53, 4.1);
    }
    line(0, 612, 1690, 461, 3.1);
    line(0, 637, 1690, 485, 1.86);
    for (const x of [56, 394, 891, 1301, 1607]) {
      const y = deck(x),
        h = 366 - x * 0.091;
      line(x, y - 8, x, y - h, 11.41);
      line(x - 7, y - 7, x - 5, y - h, 2.39, paper);
      line(x, y - h + 16, x + 118, y - h + 5, 6.45);
      line(x, y - h + 72, x + 73, y - h + 13, 4.32);
      box(x + 39, y - h + 1, 16, 14, ink);
      line(x + 8, y - h + 6, x + 93, y - h + 24, 1.377);
      line(x - 45, y - h + 52, x + 53, y - h + 46, 1.82);
    }
    path(
      'M0 300 Q344 317 437 277 Q686 317 936 248 Q1190 273 1344 228 L1680 197 M0 342 Q648 362 906 299 L1691 269',
      null,
      2.4,
    );
    for (let i = 0; i < 62; i++) {
      const x = r() * 1600,
        y = deck(x) + 36 + r() * 108;
      flick(x, y, x + 79, y - 7, x + 201 * r() + 109, y - 17, 1 + r() * 4, i % 4 === 0 ? ink : white);
    }
  });
}

export function electricCar() {
  return print(1410, 320, (c) => {
    const { path, line, box, oval, dots } = nib(c);
    const tone = dots(0.29),
      dark = dots(0.257, paper, ink);
    const r = random(7923);
    // Three articulated coaches. The body and light band travel together.
    for (let j = 2; j >= 0; j--) {
      c.save();
      c.translate(32 + j * 456, 0);
      if (j !== 2) box(431, 123, 46, 121, dark);
      for (const x of [77, 344]) {
        box(x - 43, 227, 102, 42, ink);
        for (const k of [0, 49]) {
          oval(x + k, 268, 22, 22, ink);
          oval(x + k, 265, 13, 13, tone);
          oval(x + k, 266, 6, 6, ink);
        }
      }
      path('M3 246L4 101Q5 63 40 61L413 61Q442 62 442 92L442 246Z', paper, 6);
      path('M9 89 Q3 62 56 54 L379 52 Q432 52 443 86 L433 93 Q396 73 318 73 H27Z', tone, 4);
      box(5, 89, 434, 23, red);
      box(8, 176, 431, 54, red);
      box(5, 211, 437, 5, paper);
      box(4, 239, 438, 11, ink);
      for (let i = 0; i < 8; i++) {
        const x = 9 + 54 * i;
        const door = i === 1 || i === 6;
        if (door) {
          box(x - 2, 91, 53, 147, ink);
          box(x + 1, 94, 47, 141, red);
          line(x + 24, 99, x + 24, 233, 2.94);
          line(x + 7, 224, x + 42, 224, 1.77, paper);
        }
        box(x, 101, 47, 70, ink);
        box(x + 3, 105, 41, 58, dark);
        box(x + 4, 106, 38, 22, tone);
        const y = 128 + 23 * r();
        oval(x + 19, y, 9, 12, ink);
        oval(x + 20, y + 16, 15, 14, ink);
        path(`M${x + 5} 106 h11 l19 46 L${x + 5} 118Z`, paper);
        line(x + 24, 103, x + 24, 166, 2.863);
        if (!door) box(x + 9, 191, 17, 4, paper);
      }
      path('M111 53L159 13H270L239 52H227L249 20H164L126 53Z', ink);
      line(142, 14, 301, 13, 5);
      line(173, 20, 146, 47, 3.2);
      if (j === 0) {
        path('M-21 251L-18 105Q-14 71 13 63L51 65L53 245Z', red, 5.4);
        path('M-16 174L-14 93Q-9 77 7 78H45L46 174Z', ink);
        path('M-8 99 L36 90 L35 157 L-12 166Z', tone);
        path('M-9 101H3L28 149L9 134Z', white);
        box(-20, 187, 63, 25, paper);
        line(-17, 248, 72, 243, 6);
        for (const x of [-7, 29]) {
          oval(x, 198, 8, 8, ink);
          oval(x, 198, 5, 5, white);
        }
      }
      c.restore();
    }
  });
}
