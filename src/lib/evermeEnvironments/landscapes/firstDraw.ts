import * as T from 'three';
import type { Place } from './common';

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

// A linked program can still trigger pipeline work on the first real draw.
// Resolve it once for the multisample target and once for the screen, one
// program at a time. A zero-area scissor keeps the current image intact.
export function firstDraw(renderer: T.WebGLRenderer, buffer: T.WebGLRenderTarget) {
  const prepared = new Set<string>();
  const rect = new T.Vector4();
  return async function prime(view: Place, active: () => boolean) {
    const gl = renderer.getContext();
    if (!('fenceSync' in gl)) return;
    const pending = new Map<string, T.Mesh | T.Points>();
    view.scene.traverseVisible((object) => {
      if (!(object instanceof T.Mesh || object instanceof T.Points) || object.children.length) return;
      // Reflector renders a second full view in its draw hook. It must
      // remain paired with its own scene and the live water camera.
      if (object.type === 'Reflector') return;
      const m: unknown = object.material;
      if (!(m instanceof T.ShaderMaterial) || m.lights || m.fog) return;
      const variant = [object.type, object instanceof T.InstancedMesh, m.side, m.defines];
      const key = JSON.stringify(variant) + '/' + m.vertexShader + '\n' + m.fragmentShader;
      if (!prepared.has(key)) pending.set(key, object);
    });
    if (!pending.size) return;
    view.scene.updateMatrixWorld();
    const live = () => active() && !gl.isContextLost() && !document.hidden;
    for (const [key, object] of pending) {
      for (const target of [buffer, null]) {
        if (!live()) return;
        const oldTarget = renderer.getRenderTarget();
        const scissor = renderer.getScissorTest();
        renderer.getScissor(rect);
        const cull = object.frustumCulled;
        const clear = renderer.autoClear;
        try {
          renderer.autoClear = false;
          renderer.setRenderTarget(target);
          renderer.setScissor(0, 0, 0, 0);
          renderer.setScissorTest(true);
          object.frustumCulled = false;
          renderer.render(object, view.camera);
        } finally {
          object.frustumCulled = cull;
          renderer.autoClear = clear;
          renderer.setScissor(rect);
          renderer.setScissorTest(scissor);
          renderer.setRenderTarget(oldTarget);
        }
        const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        if (!fence) return;
        gl.flush();
        try {
          // Check on subsequent animation frames without blocking the main thread.
          const start = performance.now();
          do {
            await nextFrame();
            if (!live() || performance.now() - start > 550) return;
          } while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED);
        } finally {
          gl.deleteSync(fence);
        }
      }
      prepared.add(key);
    }
  };
}
