// Keep all upstream controls, including their keyboard and motion behaviour.
// A CPU renderer may offer WebGL 2 but stall the UI while drawing an entire
// frosted dialog. In that case use the suite's built-in CSS fallback.
import { inspectWebGL } from '@/lib/webglRenderer';
import { knownHardwareGpu } from '@/lib/webglSupport';
import { announceGlass as announce, getGlassEngine as engine } from '../liquid-glass/engine';
export * from '../liquid-glass/engine';

let hardware: boolean | undefined;
function accelerated() {
  if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') return false;
  if (hardware === undefined) {
    try {
      hardware = knownHardwareGpu() ?? inspectWebGL(document.createElement('canvas'), 'webgl2') === 'hardware';
    } catch {
      hardware = false;
    }
  }
  return hardware;
}

export function getGlassEngine() {
  return accelerated() ? engine() : null;
}

export function announceGlass(...parts: Parameters<typeof announce>) {
  if (accelerated()) announce(...parts);
}
