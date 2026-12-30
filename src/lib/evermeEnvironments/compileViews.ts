import type * as T from 'three';

interface ViewPass {
  scene: T.Scene;
  camera: T.Camera;
  target: T.WebGLRenderTarget | null;
  shadows?: boolean;
  companion?: T.Object3D;
}

/** Link the variants for the canvas, the transition and postprocessing.
 * Restoring the live target before yielding keeps the previous camera moving.
 * A cancelled visit can free the materials only after all jobs have settled. */
export async function compileViews(renderer: T.WebGLRenderer, views: ViewPass[]) {
  const shadows = renderer.shadowMap.enabled;
  const target = renderer.getRenderTarget();
  const jobs: Promise<T.Object3D>[] = [];
  const linked = new Set(renderer.info.programs);
  try {
    for (const view of views) {
      renderer.shadowMap.enabled = !!view.shadows;
      renderer.setRenderTarget(view.target);
      jobs.push(renderer.compileAsync(view.scene, view.camera));
      if (view.companion) jobs.push(renderer.compileAsync(view.companion, view.camera, view.scene));
    }
  } catch {
    // Optional optimisation. A missing driver feature leaves regular first-use linking available.
  } finally {
    renderer.setRenderTarget(target);
    renderer.shadowMap.enabled = shadows;
    // Three delays introspection until a program's first use. Reading
    // locations between draw calls can repeatedly stall on preceding GPU
    // work. Resolve only the programs linked by these passes in one batch,
    // retaining normal shader error diagnostics. A disposed view may have
    // released its program before these promises finish.
    const pending = renderer.info.programs?.filter((program) => !linked.has(program));
    const results = await Promise.allSettled(jobs);
    if (
      pending?.length &&
      results.every((job) => job.status === 'fulfilled') &&
      !renderer.getContext().isContextLost()
    ) {
      for (const program of pending) {
        if (renderer.info.programs?.includes(program)) program.getUniforms();
      }
    }
  }
}
