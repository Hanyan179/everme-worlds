// 全站持久地球自然背景提早起跑（AppShell 挂载前即预取 SpaceBackdropShell 与硬件加速探测）。
// 已不再预建重型 three.js spaceGpuWorker，避免每次进站多下载与解析约 250KB gzip 的太空包；
// 仍保留 loadStarfieldGpu / takeSpaceWorker / dropSpaceWorker 导出以兼容既有单元测试。

import { isBotUserAgent } from '@/lib/bot';
import { probeHardwareGpu } from '@/lib/webglSupport';
import { stripLocalePrefix } from '@/i18n/start-i18n';
import type * as SpaceBackdropShellModule from './SpaceBackdropShell';
import type * as StarfieldGpuModule from './StarfieldGpu';
import type * as HorizonModule from '@/components/home/EvermeHorizonWorld';

let early: Worker | null = null;
let starfield: Promise<typeof StarfieldGpuModule> | null = null;
let shell: Promise<typeof SpaceBackdropShellModule> | null = null;
let horizon: Promise<typeof HorizonModule> | null = null;

// The lightweight shell also runs for the CSS fallback. Load the renderer only after the hardware probe.
export const loadHorizon = () => (horizon ??= import('@/components/home/EvermeHorizonWorld'));

export const loadStarfieldGpu = () => (starfield ??= import('./StarfieldGpu'));
export const loadSpaceBackdropShell = () => (shell ??= import('./SpaceBackdropShell'));

export function prewarmSpaceBackdrop() {
  if (typeof window === 'undefined') return;
  if (/^(?:admin|thinking|photos)(\/|$)/.test(stripLocalePrefix(window.location.pathname))) return;
  if (isBotUserAgent(navigator.userAgent)) return;
  void probeHardwareGpu()
    .then((available) => {
      if (available) return loadHorizon();
    })
    .catch(() => undefined);
  void loadSpaceBackdropShell().catch(() => undefined);
}

export function takeSpaceWorker(): Worker {
  const w = early;
  early = null;
  return w ?? new Worker(new URL('../../workers/spaceGpuWorker.ts', import.meta.url), { type: 'module' });
}

export function dropSpaceWorker() {
  early?.terminate();
  early = null;
}
