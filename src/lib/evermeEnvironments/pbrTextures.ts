import * as THREE from 'three';

/**
 * 纯代码程序化高清 PBR 纹理生成器（CanvasTexture / DataTexture）：
 *   - 零外部图片依赖，完整生成 Albedo (sRGB) + Bump + Roughness + Alpha + 水面微浪法线贴图，
 *     为 Everme 个性化海角书房小屋提供真实触感（胡桃木纹、北欧抹灰墙面、亚麻纱帘、
 *     翻开的星轨笔记、定制星轨版画、极简时钟屏、有机垂藤/樱花叶卡、高频海浪法线）。
 */

export interface PbrMaterialMaps {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
  dispose(): void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function seeded(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function configureTex(tex: THREE.CanvasTexture, repeatX: number, repeatY: number, isColor: boolean) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 1. 真实木纹 PBR 贴图（胡桃木窗框 / 暖橡木书桌 / 风化栈桥木） */
export function createWoodTextures(
  variant: 'walnut' | 'oak' | 'weathered',
  repeatX = 1,
  repeatY = 1,
): PbrMaterialMaps {
  const w = 256;
  const h = 256;
  const [albedoC, aCtx] = makeCanvas(w, h);
  const [bumpC, bCtx] = makeCanvas(w, h);
  const [roughC, rCtx] = makeCanvas(w, h);

  const palette =
    variant === 'walnut'
      ? { base: [56, 36, 25], dark: [28, 17, 11], light: [88, 57, 38], rough: 158 }
      : variant === 'oak'
        ? { base: [124, 86, 56], dark: [82, 53, 33], light: [160, 116, 78], rough: 140 }
        : { base: [82, 74, 68], dark: [46, 40, 36], light: [112, 102, 94], rough: 205 };

  if (aCtx && bCtx && rCtx) {
    aCtx.fillStyle = `rgb(${palette.base.join(',')})`;
    aCtx.fillRect(0, 0, w, h);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, 0, w, h);
    rCtx.fillStyle = `rgb(${palette.rough},${palette.rough},${palette.rough})`;
    rCtx.fillRect(0, 0, w, h);

    for (let y = 0; y < h; y++) {
      const n1 = Math.sin(y * 0.085 + Math.sin(y * 0.017) * 4.2) * 0.5 + 0.5;
      const n2 = seeded(y * 1.7 + (variant === 'oak' ? 19 : 3));
      const grain = n1 * 0.65 + n2 * 0.35;
      const r = Math.round(palette.dark[0] + (palette.light[0] - palette.dark[0]) * grain);
      const g = Math.round(palette.dark[1] + (palette.light[1] - palette.dark[1]) * grain);
      const b = Math.round(palette.dark[2] + (palette.light[2] - palette.dark[2]) * grain);
      aCtx.fillStyle = `rgba(${r},${g},${b},0.68)`;
      aCtx.fillRect(0, y, w, 1.5);

      const bv = Math.round(108 + grain * 44);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(0, y, w, 1.5);

      const rv = Math.round(palette.rough - 28 + (1 - grain) * 46);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y, w, 1.5);
    }

    for (let p = 1; p < 4; p++) {
      const py = Math.round((h / 4) * p);
      aCtx.fillStyle = 'rgba(12, 7, 4, 0.42)';
      aCtx.fillRect(0, py, w, 2);
      bCtx.fillStyle = 'rgb(45,45,45)';
      bCtx.fillRect(0, py, w, 2);
    }

    for (let i = 0; i < 160; i++) {
      const fx = seeded(i * 3.1) * w;
      const fy = seeded(i * 7.7) * h;
      const fw = 28 + seeded(i * 5.3) * 140;
      aCtx.fillStyle = i % 2 === 0 ? 'rgba(18,10,6,0.16)' : 'rgba(215,175,130,0.08)';
      aCtx.fillRect(fx, fy, fw, 1);
    }
  }

  const map = configureTex(new THREE.CanvasTexture(albedoC), repeatX, repeatY, true);
  const bumpMap = configureTex(new THREE.CanvasTexture(bumpC), repeatX, repeatY, false);
  const roughnessMap = configureTex(new THREE.CanvasTexture(roughC), repeatX, repeatY, false);

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

/** 2. 北欧暖灰泥建筑墙面贴图 */
export function createPlasterTextures(): PbrMaterialMaps {
  const w = 256;
  const h = 256;
  const [albedoC, aCtx] = makeCanvas(w, h);
  const [bumpC, bCtx] = makeCanvas(w, h);

  if (aCtx && bCtx) {
    aCtx.fillStyle = '#c8beb0';
    aCtx.fillRect(0, 0, w, h);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    for (let i = 0; i < 120; i++) {
      const x = seeded(i * 2.31) * w;
      const y = seeded(i * 5.17) * h;
      const rad = 16 + seeded(i * 9.13) * 68;
      const warm = seeded(i * 4.07) > 0.5;
      const grad = aCtx.createRadialGradient(x, y, 2, x, y, rad);
      grad.addColorStop(0, warm ? 'rgba(218,208,192,0.12)' : 'rgba(142,130,116,0.1)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.arc(x, y, rad, 0, Math.PI * 2);
      aCtx.fill();

      const bVal = warm ? 148 : 112;
      const bGrad = bCtx.createRadialGradient(x, y, 1, x, y, rad * 0.7);
      bGrad.addColorStop(0, `rgba(${bVal},${bVal},${bVal},0.16)`);
      bGrad.addColorStop(1, 'rgba(128,128,128,0)');
      bCtx.fillStyle = bGrad;
      bCtx.beginPath();
      bCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const map = configureTex(new THREE.CanvasTexture(albedoC), 2, 2, true);
  const bumpMap = configureTex(new THREE.CanvasTexture(bumpC), 2, 2, false);
  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/** 3. 轻薄亚麻纱帘织纹贴图 */
export function createLinenTextures(): PbrMaterialMaps {
  const w = 256;
  const h = 256;
  const [albedoC, aCtx] = makeCanvas(w, h);
  const [bumpC, bCtx] = makeCanvas(w, h);

  if (aCtx && bCtx) {
    aCtx.fillStyle = '#efe8dc';
    aCtx.fillRect(0, 0, w, h);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, w, h);

    for (let i = 0; i < w; i += 3) {
      const alpha = 0.06 + seeded(i * 1.9) * 0.08;
      aCtx.fillStyle = `rgba(175,160,142,${alpha})`;
      aCtx.fillRect(i, 0, 1, h);
      aCtx.fillRect(0, i, w, 1);

      const bv = Math.round(115 + seeded(i * 3.7) * 32);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(i, 0, 1, h);
      bCtx.fillRect(0, i, w, 1);
    }
  }

  const map = configureTex(new THREE.CanvasTexture(albedoC), 5, 6, true);
  const bumpMap = configureTex(new THREE.CanvasTexture(bumpC), 5, 6, false);
  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/** 4. 翻开的精装笔记本双页贴图（“翻翻书，看看星星”个性化细节） */
export function createOpenBookTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  if (ctx) {
    ctx.fillStyle = '#ded6c4';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#c0b3a0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 256);
    ctx.stroke();
    ctx.strokeStyle = '#59635e';
    ctx.lineWidth = 3;
    for (const y of [43, 112, 181]) {
      ctx.strokeRect(33, y, 52, 37);
      ctx.strokeRect(118, y, 81, 37);
      ctx.beginPath();
      ctx.moveTo(85, y + 17);
      ctx.lineTo(116, y + 17);
      ctx.stroke();
    }
    ctx.strokeRect(282, 43, 202, 157);
    ctx.strokeRect(292, 54, 182, 16);
    ctx.beginPath();
    ctx.moveTo(298, 176);
    ctx.bezierCurveTo(338, 168, 334, 83, 371, 133);
    ctx.bezierCurveTo(407, 174, 418, 71, 467, 91);
    ctx.stroke();
    ctx.fillStyle = '#b26246';
    ctx.beginPath();
    ctx.arc(371, 133, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Pinboard studies of a page, a selected component and its interaction. */
export function createWallArtTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(704, 464);
  if (ctx) {
    ctx.fillStyle = '#7d6859';
    ctx.fillRect(0, 0, 704, 464);
    const sheet = (
      x: number,
      y: number,
      w: number,
      h: number,
      angle: number,
      draw: (c: CanvasRenderingContext2D) => void,
    ) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = '#e7dfcf';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#435756';
      ctx.lineWidth = 3;
      draw(ctx);
      ctx.fillStyle = '#b56a4f';
      ctx.beginPath();
      ctx.arc(w / 2, 10, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    sheet(28, 33, 340, 394, -0.038, (c) => {
      c.strokeRect(20, 36, 300, 56);
      c.strokeRect(20, 106, 86, 212);
      c.strokeRect(119, 106, 201, 212);
      c.strokeRect(20, 333, 300, 36);
      c.fillStyle = '#b9c7bd';
      c.fillRect(135, 124, 168, 85);
      c.beginPath();
      c.moveTo(139, 267);
      c.lineTo(180, 224);
      c.lineTo(217, 241);
      c.lineTo(286, 205);
      c.stroke();
    });
    sheet(405, 35, 263, 182, 0.045, (c) => {
      c.strokeRect(18, 42, 85, 80);
      c.strokeRect(144, 42, 101, 80);
      c.beginPath();
      c.moveTo(103, 83);
      c.lineTo(144, 83);
      c.stroke();
    });
    sheet(392, 241, 271, 181, -0.055, (c) => {
      c.beginPath();
      for (let x = 16; x < 250; x += 4) {
        const f = (x - 16) / 234;
        const y = 92 + Math.sin(f * 65) * Math.sin(f * Math.PI) * 46;
        if (x === 16) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.stroke();
    });
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A live design canvas. Only the public profile and the visitor's local control feed it. */
export function createDeskScreenTexture() {
  const [canvas, ctx] = makeCanvas(960, 520);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  let previousAuthor: string | undefined,
    previousFocus: string | undefined,
    previousAmplitude = -1;
  function draw(author: string, focus: string, amplitude: number) {
    if (!ctx || (author === previousAuthor && focus === previousFocus && amplitude === previousAmplitude)) return;
    previousAuthor = author;
    previousFocus = focus;
    previousAmplitude = amplitude;
    ctx.fillStyle = '#101e24';
    ctx.fillRect(0, 0, 960, 520);
    ctx.fillStyle = '#e6e2d5';
    ctx.fillRect(0, 0, 960, 72);
    ctx.fillStyle = '#1c302f';
    ctx.font = '600 31px system-ui, sans-serif';
    ctx.fillText(author || 'Everme', 37, 47, 490);
    ctx.textAlign = 'right';
    ctx.font = '18px ui-monospace, monospace';
    ctx.fillText('WAVEFORM', 922, 44);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f0efe2';
    ctx.font = '500 33px system-ui, sans-serif';
    if (focus) ctx.fillText(focus, 38, 135, 865);
    const left = 38,
      right = 922,
      middle = 298;
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#314448';
    ctx.beginPath();
    for (let x = left; x <= right; x += 44) {
      ctx.moveTo(x, 166);
      ctx.lineTo(x, 430);
    }
    for (let y = 166; y <= 430; y += 33) {
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#92d8d1';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = left; x <= right; x += 5) {
      const t = (x - left) / (right - left);
      const envelope = 0.18 + 0.75 * Math.pow(Math.sin(Math.PI * t), 2) * (0.58 + 0.42 * Math.cos(14 * t));
      const height = amplitude * envelope * (0.2 + 0.96 * Math.abs(Math.sin(39 * t) + 0.36 * Math.sin(91 * t)));
      ctx.moveTo(x, middle - height);
      ctx.lineTo(x, middle + height);
    }
    ctx.stroke();
    ctx.fillStyle = '#eea475';
    ctx.fillRect(586, 166, 2, 264);
    ctx.beginPath();
    ctx.moveTo(578, 166);
    ctx.lineTo(596, 166);
    ctx.lineTo(587, 179);
    ctx.fill();
    ctx.fillStyle = '#abc2bd';
    ctx.font = '18px ui-monospace, monospace';
    ctx.fillText('AMPLITUDE', left, 477);
    ctx.fillStyle = '#e9b493';
    ctx.fillText(String(amplitude) + '%', 160, 477);
    texture.needsUpdate = true;
  }
  draw('', '', 55);
  return { texture, draw, dispose: () => texture.dispose() };
}

/** 7. 有机植物叶片 Alpha 贴图（窗檐垂藤与室内绿植，彻底告别低模多面体） */
export function createLeafCardTexture(): {
  map: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
  dispose(): void;
} {
  const [c, ctx] = makeCanvas(256, 256);
  const [aC, aCtx] = makeCanvas(256, 256);

  if (ctx && aCtx) {
    ctx.clearRect(0, 0, 256, 256);
    aCtx.fillStyle = '#000000';
    aCtx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#3e5432';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(128, 246);
    ctx.quadraticCurveTo(124, 130, 128, 16);
    ctx.stroke();

    aCtx.strokeStyle = '#ffffff';
    aCtx.lineWidth = 6;
    aCtx.beginPath();
    aCtx.moveTo(128, 246);
    aCtx.quadraticCurveTo(124, 130, 128, 16);
    aCtx.stroke();

    const leaves: readonly [number, number, number, number, number][] = [
      [128, 42, 0, 34, 62],
      [94, 78, -0.68, 28, 54],
      [162, 86, 0.65, 28, 54],
      [88, 136, -0.78, 30, 58],
      [168, 142, 0.76, 30, 58],
      [96, 194, -0.7, 26, 48],
      [160, 198, 0.72, 26, 48],
    ];

    for (const [lx, ly, rot, rx, ry] of leaves) {
      for (const isAlpha of [false, true]) {
        const g = isAlpha ? aCtx : ctx;
        g.save();
        g.translate(lx, ly);
        g.rotate(rot);
        if (isAlpha) {
          g.fillStyle = '#ffffff';
        } else {
          const lg = g.createLinearGradient(0, -ry, 0, ry);
          lg.addColorStop(0, '#9fc47d');
          lg.addColorStop(0.55, '#648f50');
          lg.addColorStop(1, '#3b5c34');
          g.fillStyle = lg;
        }
        g.beginPath();
        g.moveTo(0, ry * 0.55);
        g.bezierCurveTo(-rx, ry * 0.15, -rx * 0.85, -ry * 0.5, 0, -ry * 0.85);
        g.bezierCurveTo(rx * 0.85, -ry * 0.5, rx, ry * 0.15, 0, ry * 0.55);
        g.closePath();
        g.fill();

        if (!isAlpha) {
          g.strokeStyle = 'rgba(220,240,185,0.28)';
          g.lineWidth = 1.5;
          g.beginPath();
          g.moveTo(0, ry * 0.45);
          g.lineTo(0, -ry * 0.72);
          g.stroke();
        }
        g.restore();
      }
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const alphaMap = new THREE.CanvasTexture(aC);
  alphaMap.needsUpdate = true;

  return {
    map,
    alphaMap,
    dispose: () => {
      map.dispose();
      alphaMap.dispose();
    },
  };
}

/** 7B. 窗外四季花枝 Alpha 贴图（春晓樱花簇 / 秋暮红枫枝，随气候动态变色显隐） */
export function createBlossomCardTexture(): {
  map: THREE.CanvasTexture;
  alphaMap: THREE.CanvasTexture;
  dispose(): void;
} {
  const [c, ctx] = makeCanvas(256, 256);
  const [aC, aCtx] = makeCanvas(256, 256);

  if (ctx && aCtx) {
    ctx.clearRect(0, 0, 256, 256);
    aCtx.fillStyle = '#000000';
    aCtx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#3a2c26';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(228, 224);
    ctx.quadraticCurveTo(145, 138, 38, 48);
    ctx.moveTo(156, 148);
    ctx.quadraticCurveTo(118, 178, 52, 168);
    ctx.moveTo(118, 112);
    ctx.quadraticCurveTo(132, 62, 108, 24);
    ctx.stroke();

    aCtx.strokeStyle = '#ffffff';
    aCtx.lineWidth = 7;
    aCtx.beginPath();
    aCtx.moveTo(228, 224);
    aCtx.quadraticCurveTo(145, 138, 38, 48);
    aCtx.moveTo(156, 148);
    aCtx.quadraticCurveTo(118, 178, 52, 168);
    aCtx.moveTo(118, 112);
    aCtx.quadraticCurveTo(132, 62, 108, 24);
    aCtx.stroke();

    for (let i = 0; i < 36; i++) {
      const bx = 34 + seeded(i * 3.3 + 1.1) * 182;
      const by = 24 + seeded(i * 6.7 + 2.3) * 176;
      const rad = 11 + seeded(i * 9.1) * 13;
      const shade = seeded(i * 4.5);

      const cg = ctx.createRadialGradient(bx, by, 1, bx, by, rad);
      cg.addColorStop(0, shade > 0.45 ? '#fff2f6' : '#ffe0ea');
      cg.addColorStop(1, '#f4b8cb');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(bx, by, rad, 0, Math.PI * 2);
      ctx.fill();

      aCtx.fillStyle = '#ffffff';
      aCtx.beginPath();
      aCtx.arc(bx, by, rad, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.needsUpdate = true;

  const alphaMap = new THREE.CanvasTexture(aC);
  alphaMap.needsUpdate = true;

  return {
    map,
    alphaMap,
    dispose: () => {
      map.dispose();
      alphaMap.dispose();
    },
  };
}

/** 8. 高频可无缝平铺海面微浪法线贴图（驱动细腻碎波反光与月光/夕照银波光道） */
export function createWaterNormalTexture(): THREE.DataTexture {
  const size = 128;
  const heights = new Float32Array(size * size);

  const waves: readonly [number, number, number, number][] = [
    [2, 1, 0.32, 0.4],
    [-3, 2, 0.25, 1.7],
    [5, -3, 0.18, 2.9],
    [-4, -6, 0.14, 0.8],
    [9, 5, 0.09, 4.1],
    [-11, 7, 0.07, 5.2],
    [14, -9, 0.05, 1.3],
    [-17, -13, 0.04, 3.6],
  ];

  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      let h = 0;
      for (const [fx, fy, amp, phase] of waves) {
        h += Math.sin(u * fx + v * fy + phase) * amp;
      }
      heights[y * size + x] = h;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = ((heights[y * size + xp] ?? 0) - (heights[y * size + xm] ?? 0)) * strength;
      const dy = ((heights[yp * size + x] ?? 0) - (heights[ym * size + x] ?? 0)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
