/**
 * Everme 圖示（favicon / PWA / apple-touch-icon）從 scripts/icons/ 的靜態原稿產生。
 *
 *   node scripts/gen-icons.mjs
 *
 * 起步版圖形由源碼生成，這裡不載入工作台或動畫：
 *   icon.svg          標準三片標識，透明底；普通 PWA 與搜尋圖示使用它
 *   tab-planet.svg    微型三片標識，透明底；頁簽顏色跟隨瀏覽器深淺主題
 *
 * 分頁列與 Google 搜尋保留既有獨立宣告：
 *   · Google 只採用 Googlebot-Image 抓得到的圖示，所以 server/routes/robots.txt.ts 只對它擋掉
 *     favicon.svg 與 favicon.ico，它能選的就只剩 favicon-96.png。favicon.ico 也不放 48（多一道保險）
 *   · 分頁列：Chrome 有 SVG 就用 SVG；Firefox 取最後宣告的那支
 *     → __root.tsx 裡 favicon.svg 要宣告在**最後**
 *
 * 產出（都寫進 public/）：
 *   favicon.svg            tab-planet.svg 的副本（Chrome / Edge / Firefox 的分頁列）
 *   favicon.ico            16 + 32，透明底中性灰；供不支援 SVG 圖示的瀏覽器使用
 *   favicon-96.png         給 Google 搜尋結果——它要 48 的倍數，而且優先取 <link rel="icon"> 宣告的那支
 *   apple-touch-icon.png   180，滿版純色底、白色標識，圓角交給 iOS
 *   pwa-192.png / pwa-512.png      透明底標準版
 *   pwa-maskable-512.png   滿版純色底、圖案縮到 78%，保留 Android 遮罩安全區
 *   pwa-icon.svg           透明底標準版原稿的副本
 */
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const src = (f) => readFileSync(path.join(root, 'scripts/icons', f), 'utf8');
const out = (f) => path.join(root, 'public', f);

const full = src('icon.svg');
const tab = src('tab-planet.svg');

function viewBoxOf(svg) {
  const values = /\bviewBox="([^"]+)"/.exec(svg)?.[1].trim().split(/\s+/).map(Number) ?? [];
  const [x, y, width, height] = values;
  if (values.length !== 4 || !values.every(Number.isFinite) || width <= 0 || width !== height) {
    throw new Error('Icon source must have a square viewBox');
  }
  return { x, y, width, height };
}

/** These are trusted repository SVGs with an explicit root color and currentColor paths. */
function fixedColor(svg, color) {
  if (!/\bcolor="#[\da-f]{6}"/i.test(svg)) throw new Error('Icon source must declare its root color');
  return svg.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/\bcolor="#[\da-f]{6}"/i, `color="${color}"`);
}

/** Only Apple and maskable exports need an opaque platform background. */
function withBackground(svg, scale = 1) {
  const { x, y, width, height } = viewBoxOf(svg);
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  return fixedColor(svg, '#f7f8fc').replace(
    /(<svg\b[^>]*>)([\s\S]*)(<\/svg>)/,
    `$1<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#111318"/>` +
      `<g transform="translate(${centerX} ${centerY}) scale(${scale}) translate(${-centerX} ${-centerY})">$2</g>$3`,
  );
}

// ICO cannot adapt to theme changes, so neutral gray retains contrast on both light and dark tabs.
const tabFallback = fixedColor(tab, '#737373');
const apple = withBackground(full);
const maskable = withBackground(full, 0.78);

/** Rasterize at four times the requested size before downsampling. */
const png = (svg, size) =>
  sharp(Buffer.from(svg), { density: 72 * (size / viewBoxOf(svg).width) * 4 })
    .resize(size, size)
    .png()
    .toBuffer();

/** PNG 內嵌的 ICO（Vista 起所有瀏覽器都支援）：6 bytes 檔頭 + 每張 16 bytes 目錄 + PNG 本體。 */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = 6 + 16 * images.length;
  const dir = images.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...dir, ...images.map((i) => i.data)]);
}

writeFileSync(
  out('favicon.ico'),
  ico([
    { size: 16, data: await png(tabFallback, 16) },
    { size: 32, data: await png(tabFallback, 32) },
  ]),
);
copyFileSync(path.join(root, 'scripts/icons/tab-planet.svg'), out('favicon.svg'));
writeFileSync(out('favicon-96.png'), await png(full, 96));
writeFileSync(out('apple-touch-icon.png'), await png(apple, 180));
writeFileSync(out('pwa-192.png'), await png(full, 192));
writeFileSync(out('pwa-512.png'), await png(full, 512));
writeFileSync(out('pwa-maskable-512.png'), await png(maskable, 512));
copyFileSync(path.join(root, 'scripts/icons/icon.svg'), out('pwa-icon.svg'));
console.log('圖示已產生到 public/');
