import * as T from 'three';
import type { EvermeSceneId } from '@/lib/evermeWorld';
import type { SceneProjection } from '@/store/landscapeCollection';
import { bindSceneDrag } from '@/scenes/gesture';
import type { CollectionCue } from '@/scenes/ensemble';
import { whaleGroups } from '@/scenes/reading';
import { createLandscapeJourney } from './journey';

export interface LayoutFrame {
  id: EvermeSceneId;
  phone: boolean;
  cue: CollectionCue;
}

// This is a second host for the public renderer, mounted only in the editor.
// It receives numbers for the composition, never records or an access token.
export function mountPlacementPreview(
  canvas: HTMLCanvasElement,
  initial: LayoutFrame,
  choose: (ordinal: number, near: boolean) => void,
  projected: (points: readonly SceneProjection[]) => void,
  status: (mode: 'ready' | 'failed') => void,
) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  let model = { ...initial, cue: { ...initial.cue } };
  const camera = new T.PerspectiveCamera(45, 1, 0.04, 480);
  const pan = new T.Vector2(),
    gaze = new T.Vector2();
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const distance = new Map<EvermeSceneId, number>([['look-night-drift', 0.59]]);
  let pins: readonly SceneProjection[] = [];
  let painting = true,
    visible = true,
    started = false,
    last = 0,
    time = 0,
    frame = 0;
  const fail = () => {
    if (!painting) return;
    painting = false;
    cancelAnimationFrame(frame);
    status('failed');
  };
  const ride = createLandscapeJourney(renderer, new T.Scene(), camera, initial.id, {
    frameHeight: () => (model.phone ? 844 : 900),
    walk: (id) => distance.get(id) ?? 0,
    cue: () => model.cue,
    project: (id, p) => {
      if (id === model.id) {
        pins = p;
        projected(pins);
      }
    },
    unavailable: fail,
  });

  function render(now: number) {
    frame = 0;
    if (!painting || !visible || document.hidden) return;
    const dt = last ? T.MathUtils.clamp((now - last) / 1000, 0.001, 0.05) : 1 / 60;
    last = now;
    if (reduce.matches) pan.set(0, 0);
    else {
      time += dt;
      pan.lerp(gaze, 1 - Math.exp(-4.1 * dt));
    }
    try {
      ride.draw(reduce.matches ? 0 : time, dt, pan.x, pan.y, reduce.matches, false);
    } catch {
      fail();
      return;
    }
    if (canvas.dataset.lookFallback) return fail();
    if (ride.ready && !started) {
      started = true;
      status('ready');
    }
    if (!reduce.matches || !ride.ready || ride.crossing) request();
  }
  function request() {
    if (!frame && painting && visible && !document.hidden) frame = requestAnimationFrame(render);
  }
  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height || !painting) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    request();
  }
  function seek(delta: number) {
    const id = model.id;
    distance.set(id, T.MathUtils.clamp((distance.get(id) ?? 0) + delta, 0, 1));
    request();
  }
  function locate(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left,
      y = e.clientY - r.top;
    gaze.set((2 * x) / r.width - 1, 1 - (2 * y) / r.height);
    let slot = -1,
      best = Infinity;
    for (const pin of pins) {
      if (pin.opacity < 0.45) continue;
      const d = Math.hypot(pin.x * r.width - x, pin.y * r.height - y);
      const extent = Math.max(19, Math.min(0.22 * r.height, pin.radius));
      if (d <= extent && d < best) {
        best = d;
        slot = pin.slot;
      }
    }
    model.cue.hover = pins[slot]?.pick ? -1 : slot;
    canvas.style.cursor = slot >= 0 ? 'pointer' : 'grab';
    request();
    return slot;
  }
  function leave() {
    model.cue.hover = -1;
    gaze.set(0, 0);
    request();
  }
  const unbind = bindSceneDrag(
    canvas,
    () => canvas,
    (dy) => seek(dy / Math.max(1, canvas.clientHeight)),
    (e) => {
      if (ride.crossing || !ride.ready) return;
      const slot = locate(e);
      const pick = pins[slot]?.pick ?? (slot < 0 && model.id === 'look-night-drift' ? ride.press(gaze) : undefined);
      if (pick?.kind === 'entry') choose(pick.index, true);
      else if (pick?.kind === 'group') {
        const section = whaleGroups(model.cue.total).at(pick.index);
        if (section) choose(section.start, false);
      } else if (slot >= 0) choose(model.cue.start + slot, model.cue.focus !== slot);
      else if (model.cue.focus >= 0) choose(model.cue.start + model.cue.focus, false);
      else if (!reduce.matches && model.id !== 'look-night-drift') ride.press(gaze);
    },
  );
  const observer = new ResizeObserver(resize);
  const visibility = new IntersectionObserver((entries) => {
    visible = entries.at(-1)?.isIntersecting ?? true;
    last = 0;
    request();
  });
  observer.observe(canvas);
  visibility.observe(canvas);
  document.addEventListener('visibilitychange', request);
  reduce.addEventListener('change', request);
  canvas.addEventListener('pointermove', locate);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('webglcontextlost', fail);
  resize();
  return {
    seek,
    show(next: LayoutFrame) {
      if (!painting) return;
      const change = next.id !== model.id;
      model = { ...next, cue: { ...next.cue } };
      if (change) {
        pins = [];
        projected(pins);
        ride.move(next.id, reduce.matches);
      }
      request();
    },
    dispose() {
      painting = false;
      cancelAnimationFrame(frame);
      unbind();
      observer.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', request);
      reduce.removeEventListener('change', request);
      canvas.removeEventListener('pointermove', locate);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('webglcontextlost', fail);
      ride.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
