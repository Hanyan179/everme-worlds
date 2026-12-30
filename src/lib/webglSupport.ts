// 3D 背景掛載前的 GPU 探測：這台機器有沒有「硬體加速的 WebGL」。
//
// 背景：Chromium 137 移除了 SwiftShader WebGL fallback——硬體 context 建立失敗時
// `getContext()` 直接回 null（不再靜默降到 CPU 渲染）。加速被停用的機器（驅動
// blocklist / GPU process 崩潰過多 / 手動關閉）上，THREE.WebGLRenderer 會直接 throw。
// 官方建議：網站自行測試並處理 context 建立失敗（blink-dev "Intent to Remove:
// SwiftShader Fallback"）。
//
// 但「context 建得起來」不等於「跑得動」：使用者在瀏覽器設定裡關掉硬體加速時，
// Chrome/Edge 仍會給一個由 SwiftShader（純 CPU 光柵化）撐起來的 WebGL context。
// 兩萬多顆 instanced 星星在上面是個位數 fps——這時候降低星星數量救不了，唯一正解是
// 完全不掛 3D、只留 CSS 星空。所以連 renderer 字串一起看：軟體渲染 → 視同不可用。
//
// 站点的实时风景需要 WebGL 2。等待主线程空闲后探测，失败时保留可阅读的风景底图。
// 結果快取（加速狀態在分頁生命週期內不會自己好轉；真的變了重整即可）。
import { inspectWebGL } from './webglRenderer';

let pending: Promise<boolean> | null = null;
let verdict: boolean | null = null;

/** true = 有硬體加速的 WebGL。false = 拿不到 context，或拿到的是 CPU 光柵化。 */
export function probeHardwareGpu(): Promise<boolean> {
  pending ??= runProbe().then((v) => (verdict = v));
  return pending;
}

/** 探測的結果，還沒探測完（或根本沒探測）是 null。不會因為問了就去探測（lib/reportWebVitals 用） */
export const knownHardwareGpu = (): boolean | null => verdict;

function probeOnMainThread(): boolean {
  try {
    return inspectWebGL(document.createElement('canvas'), 'webgl2') === 'hardware';
  } catch {
    return false;
  }
}

function probeWhenIdle(): Promise<boolean> {
  return new Promise((resolve) => {
    const run = () => resolve(probeOnMainThread());
    if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 300 });
    else setTimeout(run, 0);
  });
}

async function runProbe(): Promise<boolean> {
  // 直接在主執行緒空閒時完成 4–6ms 輕量探測，避免部分瀏覽器/SW 下 module worker 載入受阻造成 4 秒空等
  return probeWhenIdle();
}
