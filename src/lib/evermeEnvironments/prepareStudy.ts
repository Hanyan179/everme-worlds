import * as T from 'three';
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { compileViews } from './compileViews';
import { assembleNow } from './roomGeometry';
import { buildHomeObjects } from './homeObjects';
import { buildMemoryHome, memoryHomeCamera } from './memoryHome';
import { buildRoomInterior } from './roomInterior';
import { walnutBoards } from './roomSurfaces';
import { pierHeight } from './harborFlight';
import { buildHarbor, comingHome } from './harbor';

const yieldFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

// Upload each group of buffers to the same off-screen target without
// redrawing the whole shoreline at once. Lights remain in place so all
// materials use the actual shader variants. Reflections and shadows run
// together once, after every mesh has its normal layers back.
async function stageRoomMeshes(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.Camera,
  output: T.WebGLRenderTarget,
  disposed: () => boolean,
) {
  const parts: { node: T.Object3D; mask: number; reflect: boolean }[] = [];
  scene.traverseVisible((node) => {
    if (node instanceof T.Mesh || node instanceof T.Points || node instanceof T.Line) {
      parts.push({ node, mask: node.layers.mask, reflect: node.type === 'Reflector' });
    }
  });
  const limit = 33;
  for (let from = 0; from < parts.length; from += limit) {
    await yieldFrame();
    if (disposed() || renderer.getContext().isContextLost()) return;
    const target = renderer.getRenderTarget();
    const { enabled, autoUpdate, needsUpdate } = renderer.shadowMap;
    try {
      for (const [i, item] of parts.entries()) {
        if (item.reflect || i < from || i >= from + limit) item.node.layers.disableAll();
      }
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.autoUpdate = false;
      renderer.shadowMap.needsUpdate = false;
      renderer.setRenderTarget(output);
      renderer.render(scene, camera);
    } finally {
      for (const { node, mask } of parts) node.layers.mask = mask;
      renderer.setRenderTarget(target);
      Object.assign(renderer.shadowMap, { enabled, autoUpdate, needsUpdate });
    }
  }
}

/** Build the desk just once, while the departing landscape keeps drawing.
 * Only geometry and the neutral lighting rig are staged. Reading data is
 * supplied by the mounted page after the camera moves. */
export async function prepareStudy(
  renderer: T.WebGLRenderer,
  environment: () => T.Texture,
  output: T.WebGLRenderTarget | null,
  bloom: UnrealBloomPass | null,
  disposed: () => boolean,
  direct: boolean,
) {
  await yieldFrame();
  if (disposed()) return;
  const light = environment();
  await yieldFrame();
  if (disposed()) return;
  const boards = walnutBoards();
  const height = boards.pixels.h;
  const rows = direct ? height : 64;
  for (let y = 0; y < height; y += rows) {
    boards.draw(y, Math.min(y + rows, height));
    await yieldFrame();
    if (disposed()) return;
  }
  // These are CPU-only batches. Leave room in the same frame for the
  // live sky, pointer input and paint. Direct openings have no outgoing
  // scene and can consume each builder immediately.
  async function build<T>(steps: Generator<void, T>) {
    if (direct) return assembleNow(steps);
    let until = performance.now() + 5;
    let part = steps.next();
    while (!part.done) {
      if (performance.now() >= until) {
        await yieldFrame();
        if (disposed()) return;
        until = performance.now() + 5;
      }
      part = steps.next();
    }
    return part.value;
  }
  const interior = await build(buildRoomInterior(boards.pixels));
  if (!interior) return;
  await yieldFrame();
  if (disposed()) return interior.dispose();
  const objects = await build(buildHomeObjects());
  if (!objects) return interior.dispose();
  await yieldFrame();
  if (disposed()) {
    objects.dispose();
    interior.dispose();
    return;
  }
  const harbor = direct ? undefined : await build(buildHarbor());
  if (harbor) await yieldFrame();
  const room = disposed() ? undefined : await build(buildMemoryHome(interior, objects, harbor));
  if (!room) {
    harbor?.dispose();
    objects.dispose();
    interior.dispose();
    return;
  }
  // Start the view through the wall frame while the house is being lit.
  // The room is free to open before its unbound illustration finishes.
  room.painting.develop(renderer, 0);
  if (harbor) {
    // Include the courtyard in the existing asynchronous compile. The
    // first glimpse through the glass should not create its leaf shaders.
    await yieldFrame();
    if (disposed()) return room.dispose();
    room.update(null, 0, 0, { arrival: pierHeight });
  }
  const stage = new T.Scene();
  stage.environment = light;
  stage.environmentIntensity = 0.62;
  stage.add(room.group);
  const main = { scene: stage, camera: new T.PerspectiveCamera(), target: output, shadows: true };
  if (bloom) {
    // The luminosity filter, blur chain and composite operate on unlit quads.
    // Reuse those exact materials outside the room's shadow and lighting setup.
    const effects = new T.Scene();
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), [
      bloom.materialHighPassFilter,
      ...bloom.separableBlurMaterials,
      bloom.compositeMaterial,
      bloom.blendMaterial,
    ]);
    // FullScreenQuad uses positions and UVs only. Adding normals would compile
    // a different shader variant from the one used by the actual bloom pass.
    quad.geometry.deleteAttribute('normal');
    effects.add(quad);
    await compileViews(renderer, [main, { scene: effects, camera: new T.OrthographicCamera(), target: output }]);
    quad.geometry.dispose();
  } else await compileViews(renderer, [main]);
  if (output) {
    // Stage the actual first view, including the reflection camera and
    // shadows, while the visible renderer is still showing the two stars.
    await yieldFrame();
    if (disposed()) return room.dispose();
    const camera = main.camera;
    camera.fov = 45;
    camera.aspect = output.width / output.height;
    camera.updateProjectionMatrix();
    const look = new T.Vector3();
    memoryHomeCamera(0, renderer.domElement.clientWidth < 768, camera.position, look);
    if (harbor) {
      comingHome(pierHeight, camera.aspect, camera.position, look, 0, 0);
    }
    camera.lookAt(look);
    if (!direct) {
      await stageRoomMeshes(renderer, stage, camera, output, disposed);
      await yieldFrame();
      if (disposed()) return room.dispose();
    }
    const previous = renderer.getRenderTarget();
    const shadow = renderer.shadowMap.enabled;
    try {
      renderer.shadowMap.enabled = true;
      renderer.setRenderTarget(output);
      renderer.render(stage, camera);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.shadowMap.enabled = shadow;
    }
    await yieldFrame();
  }
  stage.remove(room.group);
  if (disposed()) return room.dispose();
  return room;
}
