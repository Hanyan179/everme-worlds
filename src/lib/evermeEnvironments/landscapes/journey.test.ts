// @vitest-environment jsdom
import * as T from 'three';
import { expect, it, vi } from 'vite-plus/test';
import { createLandscapeJourney } from './journey';
import { firstDraw } from './firstDraw';
import { archive } from './archive';
import { passage } from './passage';
import { passageBetween } from './crossings';
import { overture } from './overture';
import { echoBay } from './echoBay';
import { endCrossing, scrubTo, walkAt, walkTo, watchDepth } from '@/store/landscapeWalk';
import { harborStop, seaLandmark } from '@/lib/voyage';
import { ascentAt } from '@/scenes/gesture';
import nightDrift from '@/scenes/looks/look-night-drift';
import { pierHeight } from '../harborFlight';

vi.mock('./archive', () => ({ archive: vi.fn() }));
vi.mock('./echoBay', () => ({ echoBay: vi.fn() }));

function journeyRenderer(render?: (scene: T.Scene, camera: T.Camera) => void) {
  return {
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false },
    info: { programs: [] },
    getRenderTarget: () => null,
    getDrawingBufferSize: (size: T.Vector2) => size.set(1280, 720),
    setRenderTarget: vi.fn(),
    compileAsync: vi.fn().mockResolvedValue(undefined),
    render: render ?? vi.fn(),
  } as unknown as T.WebGLRenderer;
}

it('swims behind the ray through both bends before rising to the hull', async () => {
  const sea = 'look-night-drift';
  const original = walkAt(sea);
  const dt = 1 / 30;
  const last = new T.Quaternion();
  let stroke = 0;
  const release = watchDepth(sea, (_, progress) => (stroke = progress));
  const start = new T.Vector3();
  const eye = new T.Vector3();
  const guide = new T.Vector3();
  let frames = 0;
  let peak = 0;
  const renderer = journeyRenderer((scene, camera) => {
    const ray = scene.getObjectByName('spotted-eagle-ray');
    if (!ray) return;
    if (!frames) start.copy(camera.position);
    eye.copy(camera.position);
    if (stroke < 0.32) {
      ray.getWorldPosition(guide);
      expect(eye.z - guide.z).toBeGreaterThan(3);
      guide.project(camera);
      expect(Math.max(Math.abs(guide.x), Math.abs(guide.y))).toBeLessThan(0.85);
    }
    if (frames > 0) peak = Math.max(peak, T.MathUtils.radToDeg(last.angleTo(camera.quaternion)) / dt);
    frames++;
    last.copy(camera.quaternion);
  });
  walkTo(sea, 1);
  const journey = createLandscapeJourney(renderer, new T.Scene(), new T.PerspectiveCamera(55, 16 / 9), sea);
  let time = 0;
  function advance(seconds: number) {
    for (let i = 0; i < seconds / dt; i++) {
      time += dt;
      journey.draw(time, dt, 0, 0, false, false);
    }
    return seaLandmark(false, 100, Math.round(stroke * 100));
  }
  try {
    await vi.waitFor(() => expect(journey.ready).toBe(true));
    scrubTo(sea, 'hearth-ridge', false, 1);
    journey.move('hearth-ridge', false);
    expect(advance(4)).toBe('ray');
    expect(start.z - eye.z).toBeGreaterThan(7);
    expect(advance(5)).toBe('silverFish');
    expect(eye.x - start.x).toBeGreaterThan(3);
    expect(journey.ascending).toBe(0);
    expect(advance(5)).toBe('stardust');
    expect(eye.x).toBeLessThan(start.x);
    expect(start.z - eye.z).toBeGreaterThan(30);
    expect(advance(7)).toBe('keelLight');
    expect(peak).toBeLessThan(28);
    expect(advance(7)).toBe('backOnBoard');
    expect(advance(4)).toBe('cabinView');
  } finally {
    release();
    endCrossing(sea);
    walkTo(sea, original);
    journey.dispose();
  }
});

it.each([
  [1280, 720],
  [390, 844],
])('follows the ray into the same opening in the surface at %ix%i', (width, height) => {
  const sea = nightDrift();
  const { camera, scene } = sea;
  const water = scene.getObjectByName('open-water') as T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  const ray = scene.getObjectByName('spotted-eagle-ray');
  function swim(stroke: number) {
    sea.update({
      time: 8 + 38.59 * stroke,
      dt: 1 / 60,
      walk: 1,
      pan: 0,
      tilt: 0,
      crossing: 'surface',
      enter: ascentAt(stroke),
      reefStroke: stroke,
    });
    camera.updateMatrixWorld();
  }
  try {
    if (!ray) throw Error('Missing guide');
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    swim(0.3);
    const opening = water.material.uniforms.sunPool.value as T.Vector3;
    const target = opening.clone();
    expect(target.y).toBe(0);
    let range = camera.position.distanceTo(target);
    let closest = Infinity;
    const position = new T.Vector3();
    for (let i = 31; i <= 52; i++) {
      swim(i / 100);
      expect(opening.distanceTo(target)).toBeLessThan(1e-6);
      const light = target.clone().project(camera);
      expect(Math.max(Math.abs(light.x), Math.abs(light.y))).toBeLessThan(0.8);
      const next = camera.position.distanceTo(target);
      expect(next).toBeLessThan(range);
      range = next;
      if (i <= 47) {
        const guide = ray.getWorldPosition(position);
        expect(guide.y).toBeGreaterThan(camera.position.y);
        expect(guide.distanceTo(target)).toBeLessThan(range);
        guide.project(camera);
        closest = Math.min(closest, Math.hypot(light.x - guide.x, light.y - guide.y));
      }
    }
    expect(closest).toBeLessThan(0.15);
    const eye = camera.position.clone();
    const direction = camera.quaternion.clone();
    swim(0.65);
    expect(camera.position.distanceTo(target)).toBeLessThan(0.25);
    swim(0.36);
    swim(0.52);
    expect(camera.position.distanceTo(eye)).toBeLessThan(1e-6);
    expect(camera.quaternion.angleTo(direction)).toBeLessThan(1e-6);
  } finally {
    sea.dispose();
  }
});

it('leaves a shallow visit without diving through the bells on the way to the surface', async () => {
  const sea = 'look-night-drift';
  const original = walkAt(sea);
  let closestToBed = 0;
  const renderer = journeyRenderer((scene, camera) => {
    if (scene.getObjectByName('spotted-eagle-ray')) closestToBed = Math.min(closestToBed, camera.position.y);
  });
  walkTo(sea, 0.14);
  const journey = createLandscapeJourney(renderer, new T.Scene(), new T.PerspectiveCamera(), sea);
  try {
    await vi.waitFor(() => expect(journey.ready).toBe(true));
    journey.move('hearth-ridge', false);
    for (let i = 0; i < 90; i++) journey.draw(i / 30, 1 / 30, 0, 0, false, false);
    expect(journey.ascending).toBeGreaterThan(0.08);
    expect(closestToBed).toBeGreaterThan(-6);
    expect(closestToBed).toBeLessThan(-1);
  } finally {
    walkTo(sea, original);
    journey.dispose();
  }
});

it('offers a shortcut only on the automatic boat return and releases the bay before the next flight', async () => {
  const release = vi.fn();
  vi.mocked(echoBay).mockReturnValueOnce({
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(),
    update: vi.fn(),
    dispose: release,
  });
  const journey = createLandscapeJourney(journeyRenderer(), new T.Scene(), new T.PerspectiveCamera(), 'tidal-inlet');
  try {
    await vi.waitFor(() => expect(journey.ready).toBe(true));
    scrubTo('tidal-inlet', 'hearth-ridge', true, 0.6, undefined, 'port');
    journey.move('hearth-ridge', false);
    expect(journey.finishReturn).toBeUndefined();
    scrubTo('orbital-cosmos', 'hearth-ridge', false, harborStop);
    const finish = journey.finishReturn;
    expect(finish).toBeDefined();
    finish?.();
    expect(journey.sailing).toBe(0);
    for (let i = 0; i < 2; i++) {
      journey.draw(5 + i / 60, 1 / 60, 0, 0, false, true);
      expect(journey.harbor).toBe(pierHeight);
      expect(journey.finishReturn).toBeUndefined();
    }
    expect(release).toHaveBeenCalledTimes(1);
  } finally {
    endCrossing('tidal-inlet');
    endCrossing('orbital-cosmos');
    journey.dispose();
  }
});

it('registers the coast in an off-axis orbit lens and restores the original sky on reversal', () => {
  const sky = overture();
  const source = sky.scene.getObjectByName('obsidian-earth-spin');
  if (!source || !sky.alignOrbit) throw Error('Missing globe');
  const frame = { time: 7, walk: 0.624, enter: 0, dt: 1 / 60, tilt: -0.19, pan: 0.27, reduced: true };
  const lens = new T.PerspectiveCamera(38, 1024 / 768, 0.1, 410);
  lens.position.set(0.67, -0.16, 17.2);
  lens.lookAt(0, 0, 0);
  lens.setViewOffset(1024, 768, 96, 0, 1024, 768);
  lens.updateMatrixWorld();
  const target = new T.Group();
  const spin = new T.Group();
  target.add(spin);
  target.position.set(0.24, 0.11, 0);
  target.scale.setScalar(0.86);
  spin.scale.setScalar(4.55);
  spin.rotation.set(0.38, -1.18, 0.217);
  const coast = [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)];
  function points(surface: T.Object3D, camera: T.Camera) {
    return coast.map((p) => surface.localToWorld(p.clone()).project(camera));
  }
  try {
    sky.camera.aspect = lens.aspect;
    sky.camera.updateProjectionMatrix();
    sky.update(frame);
    const start = points(source, sky.camera);
    sky.alignOrbit(spin, lens, 0.89);
    const expected = points(spin, lens);
    points(source, sky.camera).forEach((p, i) => expect(p.distanceTo(expected[i])).toBeLessThan(1e-6));
    sky.update(frame);
    points(source, sky.camera).forEach((p, i) => expect(p.distanceTo(start[i])).toBeLessThan(1e-6));
  } finally {
    sky.dispose();
  }
});

it('samples only depth attachments rendered in this frame when the study uses its own composer', () => {
  const size = new T.Vector2(1280, 720);
  const bound = new Set<T.Texture>();
  const seen: boolean[] = [];
  const renderer = {
    shadowMap: { enabled: false },
    getDrawingBufferSize: (out: T.Vector2) => out.copy(size),
    setRenderTarget: (target: T.WebGLRenderTarget | null) => {
      if (target?.depthTexture) bound.add(target.depthTexture);
    },
    render: (scene: T.Scene, camera: T.Camera) => {
      if (!(camera instanceof T.OrthographicCamera)) return;
      const quad = scene.children[0] as T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
      const depth = quad.material.uniforms.ground.value as T.Texture | null;
      if (depth) expect(bound.has(depth)).toBe(true);
      seen.push(!!depth);
      bound.clear();
    },
  } as unknown as T.WebGLRenderer;
  const mix = passage(renderer);
  const shot = () => ({ scene: new T.Scene(), camera: new T.PerspectiveCamera(), update: vi.fn(), dispose: vi.fn() });
  const texture = new T.Texture();
  const room = { ...shot(), linear: true, finishRoom: () => texture };
  const view = shot(),
    point = new T.Vector2(0.5, 0.5);
  try {
    mix.relay(
      'tidal-inlet',
      'hearth-ridge',
      point,
      point,
      false,
      0,
      0,
      0,
      passageBetween('tidal-inlet', 'hearth-ridge'),
    );
    mix.draw(view, room, 0.46, 1, false);
    size.set(1100, 619);
    mix.relay(
      'hearth-ridge',
      'look-ink-flight',
      point,
      point,
      false,
      0,
      0,
      0,
      passageBetween('hearth-ridge', 'look-ink-flight'),
    );
    mix.draw(room, view, 0.44, 2, false);
    mix.relay(
      'look-ink-flight',
      'hearth-ridge',
      point,
      point,
      false,
      0,
      0,
      0,
      passageBetween('look-ink-flight', 'hearth-ridge'),
    );
    mix.draw(view, room, 0.69, 3, false);
    expect(seen).toEqual([true, false, false]);
  } finally {
    texture.dispose();
    mix.dispose();
  }
});

it.each([false, true])('finishes pending shader work on a cancelled trip (reduced motion %s)', async (reduced) => {
  let finish!: () => void;
  const idle = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const release = vi.fn();
  const destination = new T.Scene();
  vi.mocked(archive).mockReturnValueOnce({
    scene: destination,
    camera: new T.PerspectiveCamera(),
    update: vi.fn(),
    dispose: release,
  });
  const compile = vi.fn((scene: T.Scene) =>
    scene === destination ? idle : Promise.reject(new Error('Other pass unavailable')),
  );
  const renderer = {
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false },
    info: { programs: [] },
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    compileAsync: compile,
  } as unknown as T.WebGLRenderer;
  const journey = createLandscapeJourney(renderer, new T.Scene(), new T.PerspectiveCamera(), 'earth-orbit');
  journey.move('archive-orbit', reduced);
  await vi.waitFor(() => expect(compile).toHaveBeenCalled());
  journey.move('earth-orbit', reduced);
  // Even if a parallel target failed, the original program is still in use.
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(release).not.toHaveBeenCalled();
  finish();
  await vi.waitFor(() => expect(release).toHaveBeenCalledTimes(1));
  expect(journey.independent).toBe(false);
  expect(journey.crossing).toBe(false);
  expect(document.documentElement.dataset.passage).toBeUndefined();
  journey.dispose();
  expect(release).toHaveBeenCalledTimes(1);
});

it('restores the screen before waiting for the GPU and releases the fence on an interrupted entrance', async () => {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  const node = new T.Mesh(new T.PlaneGeometry(), new T.ShaderMaterial());
  scene.add(node);
  const view = { scene, camera, update: vi.fn(), dispose: vi.fn() };
  const target = new T.WebGLRenderTarget();
  const fence = {};
  const gl = {
    isContextLost: () => false,
    fenceSync: () => fence,
    flush: vi.fn(),
    clientWaitSync: vi.fn(),
    deleteSync: vi.fn(),
  };
  const rect = new T.Vector4(2, 3, 800, 600);
  const renderer = {
    getContext: () => gl,
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    getScissor: (v: T.Vector4) => v.copy(rect),
    getScissorTest: () => false,
    setScissor: vi.fn(),
    setScissorTest: vi.fn(),
    autoClear: true,
    render: vi.fn(() => {
      expect(node.frustumCulled).toBe(false);
    }),
  };
  const step = firstDraw(renderer as unknown as T.WebGLRenderer, target);
  let active = true;
  const started = step(view, () => active);
  expect(renderer.render).toHaveBeenCalledOnce();
  expect(renderer.autoClear).toBe(true);
  expect(renderer.setScissor).toHaveBeenLastCalledWith(rect);
  expect(renderer.setScissorTest).toHaveBeenLastCalledWith(false);
  expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
  expect(node.frustumCulled).toBe(true);
  active = false;
  await started;
  expect(gl.deleteSync).toHaveBeenCalledWith(fence);
  expect(gl.clientWaitSync).not.toHaveBeenCalled();
  expect(renderer.render).toHaveBeenCalledOnce();
  node.material.dispose();
  node.geometry.dispose();
  target.dispose();
});
