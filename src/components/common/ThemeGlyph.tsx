// 全站四季時序（lib/theme）的 16px 髮絲線小圖示：
//   saturn     → 秋暮：海平線落日半輪與波光細紋
//   neptune    → 夏夜：弦月與微星掠過海灣
//   betelgeuse → 春曉：遠山稜線與初昇晨日
//   blackhole  → 冬雪：絲綢極光弧帶與覆雪木屋山牆
// 頂欄左上的時序選單（layout/ThemeMenu）與後台站台設定共用。
import type { Theme } from '@/lib/theme';
import './ThemeGlyph.css';

export function ThemeGlyph({ theme = 'saturn' }: { theme?: Theme }) {
  return (
    <svg className={`sky-glyph sky-glyph-${theme}`} viewBox="-8 -8 16 16" width="16" height="16" aria-hidden="true">
      {theme === 'saturn' && (
        <>
          <path d="M-4.4 1.4 A4.4 4.4 0 0 1 4.4 1.4" />
          <line x1="-7" y1="1.4" x2="7" y2="1.4" />
          <line className="is-faint" x1="-4.6" y1="3.6" x2="4.6" y2="3.6" />
          <line className="is-faint" x1="-2.4" y1="5.6" x2="2.4" y2="5.6" />
        </>
      )}
      {theme === 'neptune' && (
        <>
          <path d="M1.6 -5.4 A4.6 4.6 0 1 0 5.4 1.2 A3.6 3.6 0 1 1 1.6 -5.4 Z" />
          <path className="is-faint" d="M3.4 -4.2 V-1.8 M2.2 -3 H4.6" />
          <path className="is-faint" d="M-6.6 5.2 Q-3.3 4.1 0 5.2 T6.6 5.2" />
        </>
      )}
      {theme === 'betelgeuse' && (
        <>
          <path className="is-faint" d="M-2.2 0.2 A3.2 3.2 0 1 1 4.2 0.2" />
          <path d="M-7 4.4 L-2.6 -0.8 L1.1 2.6 L4.1 -0.2 L7 4.4" />
          <line className="is-faint" x1="-7" y1="5.8" x2="7" y2="5.8" />
        </>
      )}
      {theme === 'blackhole' && (
        <>
          <path d="M-6.6 -3.2 C-3.2 -6.6 2.8 -0.2 6.6 -4.4" />
          <path className="is-faint" d="M-5.8 -0.8 C-2.4 -4.0 3.2 1.8 6.4 -1.8" />
          <path d="M-4.6 5.6 L0 1.8 L4.6 5.6" />
        </>
      )}
    </svg>
  );
}
