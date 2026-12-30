// SPDX-License-Identifier: AGPL-3.0-only
import type {} from './env';
import * as T from 'three';
import { renderScale } from '../../src/lib/evermeEnvironments/renderScale';
import { bindSceneDrag, studioDistance, approachSpeed } from '../../src/scenes/gesture';
import { ids, isLook, looks, type LookId } from '../../src/scenes/catalog';
import { whaleGroups } from '../../src/scenes/reading';
import { readingGroups, type SceneModule, type CollectionCue, type ScenePick } from '../../src/scenes/scene';

const modules = import.meta.glob<SceneModule>('../../src/scenes/looks/*.ts', { eager: true });
const get = <El extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as El;
const scenePicker = get<HTMLSelectElement>('scene');
const walk = get<HTMLInputElement>('walk');
const season = get<HTMLSelectElement>('season');
const seasons = ['spring', 'summer', 'autumn', 'winter'] as const;
const weather = () => seasons.find((key) => key === season.value) ?? 'autumn';
const position = get<HTMLInputElement>('progress');
const query = new URLSearchParams(location.search);
const requested = query.get('look') ?? get('screen').dataset.scene;
const podIndex = get<HTMLDialogElement>('pod-index');
if (requested === 'look-night-drift') walk.value = location.hash === '#dive-jellyfish' ? '89' : '59';
const outside = [...seasons, 'home'].find((key) => key === query.get('season'));
if (outside && requested === 'look-sea-rail') {
  season.value = outside;
  walk.value = outside === 'home' ? '0' : '86';
}
let id = isLook(requested) ? requested : ids[0];
const make = (key: LookId) => modules['../../src/scenes/looks/' + key + '.ts'].default();
let stage = make(id);
const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
const quality = renderScale(
  innerWidth,
  innerHeight,
  devicePixelRatio,
  navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4,
);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
get('surface').append(renderer.domElement);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const target = new T.Vector2(),
  pan = new T.Vector2(),
  p = new T.Vector3();
// The preview is a geometry and navigation check. No sample stories or personal data.
const entryLabel = (index: number) => '第 ' + (index + 1) + ' 件';
const sizes = [0, 1, 3, 7, 12, 100];
let total =
  query.has('n') && sizes.includes(Number(query.get('n')))
    ? Number(query.get('n'))
    : Number(get('screen').dataset.items ?? 3);
let page = 0,
  focus = -1,
  hover = -1,
  quiet = false,
  distance = walk.valueAsNumber * 0.01,
  time = 0;
let groups: ReturnType<typeof readingGroups> = [];
let pins: HTMLButtonElement[] = [];
let returnTarget: HTMLButtonElement | undefined;
let returnWhale: number | undefined;
const extraPins = new Map<string, HTMLButtonElement>();
let scope: { start: number; end: number } | undefined;
let openGroup: number | undefined;
let readingGroup: number | undefined;
const whaleName = (index: number) => (index === 1 ? '幼鲸' : '母鲸');
const firstEntry = () => scope?.start ?? 0;
const entryCount = () => (scope?.end ?? total) - firstEntry();
get('pod-reset').onclick = () => {
  scope = undefined;
  page = 0;
  redraw();
};
function selectCarrier(pick: ScenePick) {
  if (quiet || !total || podIndex.open || focus >= 0) return;
  if (pick.kind === 'entry') return choose(pick.index);
  const section = whaleGroups(total).at(pick.index);
  if (!section) return;
  const { start, end } = section;
  if (end - start === 1) {
    scope = total > 1 ? section : undefined;
    return choose(start);
  }
  get('pod-name').textContent = whaleName(pick.index) + ' · ' + (end - start) + ' 项';
  const rows = get('pod-entries');
  rows.replaceChildren();
  for (let i = start; i < end; i++) {
    const row = document.createElement('button');
    row.type = 'button';
    const name = document.createElement('strong');
    name.textContent = entryLabel(i);
    row.append(name);
    row.onclick = () => {
      scope = section;
      podIndex.close();
      choose(i);
    };
    rows.append(row);
  }
  get('pod-dive').textContent = '游向这组水母 · ' + (end - start) + ' →';
  get('pod-dive').onclick = () => {
    podIndex.close();
    scope = section;
    focus = -1;
    hover = -1;
    page = 0;
    intendedWalk = 89;
    walk.value = '89';
    seeking = false;
    redraw();
  };
  openGroup = pick.index;
  hover = -1;
  podIndex.showModal();
  rows.scrollTop = 0;
  rows.querySelector('button')?.focus({ preventScroll: true });
}
get('pod-close').onclick = () => podIndex.close();
podIndex.onpointerdown = (event) => {
  if (event.target !== podIndex) return;
  const box = podIndex.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
    podIndex.close();
};
podIndex.onclose = () => {
  openGroup = undefined;
};
let cue: CollectionCue = { start: 0, count: 0, total, chapter: 0, chapters: 0, hover: -1, focus: -1 };
function redraw() {
  returnTarget = undefined;
  returnWhale = undefined;
  const spec = looks[id];
  const mobile = innerWidth < 768 || innerWidth / innerHeight <= 0.94 || innerHeight <= 565;
  const limit = mobile ? spec.portrait : spec.wide;
  const within = scope;
  readingGroup =
    id === 'look-night-drift' && focus >= 0 ? whaleGroups(total).findIndex((range) => focus < range.end) : undefined;
  get('pod-reset').hidden = !within || focus >= 0 || quiet;
  walk.disabled = id === 'look-night-drift' && focus >= 0;
  groups = within
    ? readingGroups(within.end - within.start, limit).map(({ start, end }) => ({
        start: within.start + start,
        end: within.start + end,
      }))
    : readingGroups(total, limit);
  if (focus >= total) focus = -1;
  if (focus >= 0) page = groups.findIndex((g) => g.start <= focus && g.end > focus);
  page = Math.max(0, Math.min(groups.length - 1, page));
  const { start, end } = groups[page] ?? { start: 0, end: 0 };
  cue = {
    start,
    count: end - start,
    hover: -1,
    focus: focus >= 0 ? focus - start : -1,
    total,
    chapter: page,
    chapters: groups.length,
    section: scope,
  };
  get('screen').setAttribute('aria-expanded', String(focus >= 0));
  get('overlay').hidden = quiet;
  get('markers').hidden = quiet;
  get('quiet').setAttribute('aria-pressed', String(quiet));
  get('quiet').setAttribute('aria-label', quiet ? '显示操作' : '只看风景');
  get('intro').hidden = focus >= 0;
  get('reading').hidden = focus < 0;
  get('screen').dataset.scene = id;
  get('number').textContent = String(ids.indexOf(id) + 1).padStart(2, '0') + '   /   场景试映';
  get('name').textContent = spec.title;
  get('walk-name').textContent = spec.walk;
  get('lead').textContent = total
    ? id === 'look-night-drift'
      ? '点鲸选一组，点水母读一条。'
      : id === 'look-forest'
        ? '轻触林间的叶片，翻开手里的书。'
        : id === 'look-stars'
          ? '从海面仰望群星，靠近一颗有光晕的星。'
          : id === 'look-side-b'
            ? '轻触封套翻看，或用方向键逐项浏览。'
            : id === 'look-crosswind'
              ? '点一张票根，或向下翻页，看海鸥飞出画格。'
              : id === 'look-daybreak'
                ? '点一只近处的海鸥，看它带着什么心愿。'
                : '点选' + spec.carrier + '，或用方向键逐项浏览。'
    : '空景。移动视线，或选择要摆放的数量。';
  get('choose').hidden = ids.length < 2;
  get('itinerary').hidden = id !== 'look-sea-rail';
  get('change').hidden = groups.length < 2 || focus >= 0;
  get('position').textContent = start + 1 - firstEntry() + '–' + (end - firstEntry()) + ' / ' + entryCount();
  if (focus >= 0) {
    const whale = within ? whaleName(Number(within.start > 0)) + ' · ' : '';
    get('counter').textContent = whale + '试映 · ' + (focus + 1 - firstEntry()) + ' / ' + entryCount();
    get('title').textContent = entryLabel(focus);
    get('body').textContent = spec.carrier;
    position.max = String(entryCount());
    position.value = String(focus + 1 - firstEntry());
    if (position.parentElement) position.parentElement.hidden = entryCount() < 2;
  }
  get('sizes')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.value) === total)));
  get('markers').replaceChildren();
  extraPins.clear();
  pins = Array.from({ length: cue.count }, (_, slot) => {
    const index = slot + start;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'target';
    b.hidden = true;
    b.setAttribute('aria-label', entryLabel(index));
    b.setAttribute('aria-pressed', String(index === focus));
    const label = document.createElement('span');
    label.textContent = focus === index ? '' : entryLabel(index);
    b.append(label);
    b.onfocus = b.onpointerenter = () => {
      hover = slot;
    };
    b.onblur = b.onpointerleave = () => {
      if (hover === slot) hover = -1;
    };
    b.onclick = () => choose(index);
    get('markers').append(b);
    return b;
  });
}
function choose(index: number) {
  if (!total) return;
  const size = entryCount();
  focus = firstEntry() + ((index - firstEntry() + size) % size);
  hover = -1;
  redraw();
  get('close').focus({ preventScroll: true });
}
function close() {
  if (focus < 0) return;
  const prior = focus;
  const group = readingGroup;
  focus = -1;
  redraw();
  // A newly selected group may still be arriving. Its pins can remain hidden
  // for several frames, so hand focus back only once the actual pin is usable.
  returnTarget = pins[prior - cue.start];
  returnWhale = group;
}
function restoreFocus(el: HTMLButtonElement) {
  returnTarget = undefined;
  returnWhale = undefined;
  if (document.activeElement === document.body || get('reading').contains(document.activeElement))
    el.focus({ preventScroll: true });
}
function group(by: number) {
  if (groups.length < 2) return;
  page = (page + groups.length + by) % groups.length;
  hover = -1;
  focus = -1;
  redraw();
}
function resize() {
  renderer.setDrawingBufferSize(innerWidth, innerHeight, quality.resize(innerWidth, innerHeight, devicePixelRatio));
  stage.camera.aspect = innerWidth / innerHeight;
  stage.camera.updateProjectionMatrix();
  redraw();
}
for (const n of sizes) {
  const b = document.createElement('button');
  b.type = 'button';
  b.value = String(n);
  b.textContent = String(n);
  b.onclick = () => {
    page = 0;
    focus = -1;
    hover = -1;
    scope = undefined;
    total = n;
    redraw();
  };
  get('sizes').append(b);
}
for (const key of ids) {
  const option = document.createElement('option');
  option.value = key;
  option.textContent = looks[key].title;
  option.selected = String(key) === String(id);
  scenePicker.append(option);
}
scenePicker.onchange = () => {
  if (!isLook(scenePicker.value)) return;
  const next = make(scenePicker.value);
  stage.dispose();
  stage = next;
  id = scenePicker.value;
  scope = undefined;
  distance = intendedWalk * 0.01;
  hover = -1;
  resize();
};
get('newer').onclick = () => group(1);
get('older').onclick = () => group(-1);
get('close').onclick = close;
get('quiet').onclick = () => {
  quiet = !quiet;
  hover = -1;
  redraw();
};
get('prev').onclick = () => choose(focus - 1);
get('next').onclick = () => choose(focus + 1);
position.oninput = () => {
  choose(firstEntry() + position.valueAsNumber - 1);
  position.focus({ preventScroll: true });
};
window.addEventListener('keydown', (e) => {
  if (podIndex.open || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
  if (e.key === 'Escape') {
    if (quiet) get('quiet').click();
    else close();
    return;
  }
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (e.key.toLowerCase() === 'h') {
    get('quiet').click();
    return;
  }
  if (quiet || !total) return;
  if (e.key === 'Home') choose(firstEntry());
  else if (e.key === 'End') choose(firstEntry() + entryCount() - 1);
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (focus < 0) choose(e.key === 'ArrowRight' ? cue.start : cue.start + cue.count - 1);
    else choose(focus + (e.key === 'ArrowRight' ? 1 : -1));
  } else return;
  e.preventDefault();
});
// Keep fractional trackpad and touch deltas even when the visible range rounds to whole steps.
let intendedWalk = walk.valueAsNumber;
let seeking = false;
season.onchange = () => {
  intendedWalk = season.value === 'home' ? 0 : Math.max(intendedWalk, 86);
  walk.value = String(intendedWalk);
};
walk.addEventListener('input', () => {
  intendedWalk = walk.valueAsNumber;
  seeking = true;
});
const scroll = (by: number) => {
  if (id === 'look-night-drift' && (podIndex.open || focus >= 0)) return;
  seeking = false;
  intendedWalk = T.MathUtils.clamp(intendedWalk + by, 0, 100);
  walk.value = String(intendedWalk);
};
window.addEventListener(
  'wheel',
  (e) => {
    if (e.ctrlKey || e.metaKey || e.target !== renderer.domElement || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const pixels = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? innerHeight : 1);
    scroll((100 * pixels) / (1360 * studioDistance(id)));
  },
  { passive: true },
);
const surface = renderer.domElement;
const unbindDrag = bindSceneDrag(
  get('screen'),
  (target) => (target === surface ? surface : target.closest<HTMLElement>('.target')),
  (dy) => scroll((dy * 100) / (Math.max(innerHeight * 0.864, 372) * studioDistance(id))),
  (e, node) => {
    if (node === surface && (!reduce.matches || id === 'look-night-drift')) {
      const pick = stage.press?.(new T.Vector2((2 * e.clientX) / innerWidth - 1, 1 - (2 * e.clientY) / innerHeight));
      if (pick) selectCarrier(pick);
    }
  },
);
window.addEventListener('pointermove', (e) => {
  if (e.isPrimary && !podIndex.open && (id !== 'look-night-drift' || focus < 0))
    target.set((2 * e.clientX) / innerWidth - 1, 1 - (2 * e.clientY) / innerHeight);
});
window.addEventListener('resize', resize);
resize();
let prior = performance.now();
function render(now: number) {
  const scale = quality.sample(now - prior, now);
  if (scale !== undefined) renderer.setDrawingBufferSize(innerWidth, innerHeight, scale);
  const dt = T.MathUtils.clamp((now - prior) / 1000, 0.001, 0.05);
  prior = now;
  const still = reduce.matches;
  if (still) pan.set(0, 0);
  else {
    time += dt;
    pan.lerp(target, 1 - Math.exp(-4.3 * dt));
  }
  const holding = id === 'look-night-drift' && (podIndex.open || focus >= 0);
  const desired = holding ? distance : walk.valueAsNumber * 0.01;
  const speed = dt * (seeking ? (id === 'look-night-drift' ? 1.323 : 2.56) : approachSpeed(id));
  const to = T.MathUtils.damp(distance, desired, seeking ? 21 : 9, dt);
  distance = still ? desired : distance + T.MathUtils.clamp(to - distance, -speed, speed);
  if (id === 'look-night-drift') get('screen').toggleAttribute('data-deep', distance >= 0.73);
  cue.hover = hover;
  cue.groupFocus = podIndex.open ? openGroup : readingGroup;
  cue.focus = podIndex.open ? 0 : focus < 0 ? -1 : focus - cue.start;
  stage.update({
    cue,
    time,
    dt,
    viewportHeight: innerHeight,
    reduced: still,
    pan: pan.x,
    tilt: pan.y,
    walk: distance,
    season: id === 'look-sea-rail' ? weather() : undefined,
    homebound: id === 'look-sea-rail' && season.value === 'home',
    enter: 0,
  });
  const { camera, scene, targets } = stage;
  renderer.render(scene, camera);
  const k = innerHeight / Math.tan((camera.fov * Math.PI) / 360);
  // Additional targets include groups and individual records beyond
  // the current page. Keep them separate from foreground slot numbers.
  for (const [key, button] of extraPins) {
    if (!stage.markers?.some((m) => m.pick.kind + m.pick.index === key)) button.hidden = true;
  }
  for (const marker of stage.markers ?? []) {
    const { pick } = marker;
    const key = pick.kind + pick.index;
    let button = extraPins.get(key);
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'target';
      button.dataset.kind = pick.kind;
      button.onclick = () => selectCarrier(pick);
      if (pick.kind === 'group') {
        const section = whaleGroups(total)[pick.index];
        const amount = section.end - section.start;
        button.textContent = whaleName(pick.index) + ' · ' + (amount > 1 ? amount : entryLabel(section.start));
        if (amount > 1) {
          button.setAttribute('aria-haspopup', 'dialog');
          button.setAttribute('aria-label', whaleName(pick.index) + ' · ' + amount + ' · ' + entryLabel(section.start));
          const label = document.createElement('span');
          label.textContent = entryLabel(section.start);
          button.append(label);
        }
      } else {
        const tag = document.createElement('span');
        tag.textContent = entryLabel(pick.index);
        button.setAttribute('aria-label', tag.textContent);
        button.append(tag);
      }
      extraPins.set(key, button);
      get('markers').append(button);
    }
    marker.anchor.getWorldPosition(p);
    const size = T.MathUtils.clamp((k * marker.size) / Math.max(0.01, camera.position.distanceTo(p)), 44, 105);
    p.project(camera);
    const x =
      (p.x + 1) * innerWidth * 0.5 +
      (pick.kind === 'group' && pick.index === 1 && innerHeight <= innerWidth ? Math.min(144, 0.1 * innerWidth) : 0);
    const y =
      (1 - p.y) * innerHeight * 0.5 - (pick.kind === 'group' && pick.index === 1 && innerHeight > innerWidth ? 42 : 0);
    button.hidden =
      focus >= 0 ||
      podIndex.open ||
      marker.presence < 0.45 ||
      Math.abs(p.z) > 1 ||
      x < 8 ||
      x > innerWidth - 8 ||
      y < 38 ||
      y > innerHeight - 23;
    if (button.hidden) continue;
    if (returnTarget && pick.kind === 'group' && pick.index === returnWhale) restoreFocus(button);
    button.style.setProperty('--d', Math.round(size) + 'px');
    button.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) translate(-50%,-50%)';
  }
  for (const subject of targets) {
    const el = pins.at(subject.slot);
    if (!el) continue;
    subject.anchor.getWorldPosition(p);
    const maxHit = id === 'look-daybreak' ? innerHeight * 0.42 : 128;
    const d = T.MathUtils.clamp((k * subject.size) / Math.max(0.01, camera.position.distanceTo(p)), 44, maxHit);
    p.project(camera);
    el.hidden = subject.presence < 0.49 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || Math.abs(p.z) > 1;
    if (el.hidden) continue;
    el.style.setProperty('--d', Math.round(d) + 'px');
    el.style.transform =
      'translate3d(' +
      ((p.x + 1) * innerWidth * 0.5).toFixed(2) +
      'px,' +
      ((1 - p.y) * innerHeight * 0.5).toFixed(2) +
      'px,0) translate(-50%,-50%)';
    if (el === returnTarget) restoreFocus(el);
  }
}
renderer.setAnimationLoop(render);
window.addEventListener('pagehide', (e) => {
  if (e.persisted) return;
  unbindDrag();
  renderer.setAnimationLoop(null);
  stage.dispose();
  renderer.dispose();
});
