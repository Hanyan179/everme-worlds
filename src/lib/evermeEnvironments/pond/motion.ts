import { drawKoi } from './koi';
import { paintBank, surfaceLight } from './water';

const tau = Math.PI * 2;
const driftSpeed = 0.204;
const approach = (from: number, to: number, step: number) => from + (to - from) * (1 - Math.exp(-step));
const approachAngle = (from: number, to: number, step: number) =>
  approach(from, from + Math.atan2(Math.sin(to - from), Math.cos(to - from)), step);

interface Swimmer {
  id: number;
  x: number;
  y: number;
  angle: number;
  length: number;
  weight: number;
  glint: number;
  phase: number;
  target: HTMLElement | undefined;
}
interface Ripple {
  x: number;
  y: number;
  age: number;
}

// Keep a single public drawing across the React route change. Do not retain DOM nodes,
// note text, or a user's reading history. Other kinds of navigation discard it.
interface Passage {
  at: number;
  time: number;
  width: number;
  height: number;
  ids: readonly number[];
  school: Swimmer[];
  top: number;
}
let passage: Passage | undefined;

export function adjoiningTime(time: number, from: number, fromCount: number, to: number, toCount: number) {
  return time + (tau / driftSpeed) * (from / fromCount - to / toCount);
}

/** Each day is a current. Neighbouring fish start at different bends and keep their own depth. */
export function course(time: number, index: number, count: number, width: number, height: number) {
  const path = time * driftSpeed + (index * tau) / count + 0.6;
  const angle = path + 0.12 * Math.sin(path * 2.16);
  const horizontal = 0.255 + Math.sin(path * 1.64) * 0.045;
  const vertical = 0.273 + Math.cos(path * 1.55) * 0.037;
  const x = width * (0.5 + horizontal * Math.sin(angle) + 0.031 * Math.sin(path * 3));
  const y = height * (0.5 - vertical * Math.cos(angle) + 0.036 * Math.sin(path * 2.64));
  const heading = Math.atan2(height * vertical * Math.sin(angle), width * horizontal * Math.cos(angle));
  const length =
    Math.min(width, height * 1.18) * (count === 1 ? 0.49 : count === 2 ? 0.392 : count === 3 ? 0.315 : 0.276);
  return { x, y, angle: heading, length };
}

export function mountPond(canvas: HTMLCanvasElement) {
  const host = canvas.parentElement;
  const g = canvas.getContext('2d');
  const bank = document.createElement('canvas');
  const background = bank.getContext('2d');
  if (!host || !g || !background) return;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fish = new Map<number, Swimmer>();
  const rings: Ripple[] = [];
  let width = 0,
    height = 0,
    dpr = 1,
    season = 0,
    bankSeason = -1,
    time = 0,
    speed = 1;
  let ids: readonly number[] = [];
  let selected: number | undefined;
  let attached = false;
  let continueUntil = -1;
  let hover = false,
    inView = true,
    requested = 0,
    last = 0;
  const ripple = (x: number, y: number) => {
    if (motion.matches) return;
    if (rings.length >= 6) rings.shift();
    rings.push({ x, y, age: 0 });
  };
  const bankLayer = () => {
    if (!width || !height) return;
    bank.width = canvas.width;
    bank.height = canvas.height;
    background.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintBank(background, width, height, season);
    bankSeason = season;
  };
  const frame = (dt: number) => {
    if (!width || !height) return;
    if (bankSeason !== season) bankLayer();
    const reduced = motion.matches;
    const snap = reduced || (!dt && performance.now() >= continueUntil);
    speed = approach(speed, hover ? 0 : 1, dt * 8);
    if (!reduced) time += dt * speed;
    g.clearRect(0, 0, width, height);
    g.drawImage(bank, 0, 0, width, height);
    for (const [id, item] of fish) {
      const slot = ids.indexOf(id);
      const visible = slot >= 0;
      const lead = selected === id;
      item.weight = snap ? Number(visible) : approach(item.weight, Number(visible), dt * 5.5);
      item.glint = snap ? Number(lead) : approach(item.glint, Number(lead), dt * 7);
      if (!visible && item.weight < 0.02) {
        fish.delete(id);
        continue;
      }
      if (!reduced) item.phase += dt * (2.8 + (id % 8) * 0.084 + (hover ? -0.86 : 0));
      if (visible) {
        const coursePoint = course(time, slot, ids.length, width, height);
        const step = snap || item.length === 0 ? 40 : dt * 7.5;
        item.x = approach(item.x, coursePoint.x, step);
        item.y = approach(item.y, coursePoint.y, step);
        item.angle = approachAngle(item.angle, coursePoint.angle, step);
        item.length = approach(item.length, coursePoint.length * (0.93 + (id % 5) * 0.026), step);
      } else {
        item.x += Math.cos(item.angle) * dt * item.length * 0.27;
        item.y += Math.sin(item.angle) * dt * item.length * 0.27;
      }
      const length = item.length * (0.73 + 0.27 * item.weight + 0.058 * item.glint);
      const { x, y, angle } = item;
      if (visible && item.target) {
        const link = item.target;
        const w = Math.max(44, Math.round(length * 0.94)),
          h = Math.max(44, Math.round(length * 0.36));
        // The transparent link moves with the body, including the wide head and the first part of the tail.
        link.style.width = w + 'px';
        link.style.height = h + 'px';
        link.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${angle.toFixed(4)}rad) translate(-62%,-50%)`;
      }
      g.save();
      g.globalAlpha = item.weight * (0.82 + item.glint * 0.18);
      g.translate(x, y);
      if (item.glint > 0.03) {
        const r = length * (0.53 + 0.04 * Math.sin(item.phase * 0.42));
        const glow = g.createRadialGradient(0, 0, 0, 0, 0, r);
        glow.addColorStop(0, `rgba(255,253,226,${0.58 * item.glint})`);
        glow.addColorStop(1, 'rgba(255,253,226,0)');
        g.fillStyle = glow;
        g.fillRect(-r, -r, r * 2, r * 2);
      }
      g.rotate(angle);
      drawKoi(
        g,
        id,
        (id + 2 + Math.floor(id / 11)) % 4,
        length,
        item.phase,
        0.6 + 0.32 * Math.cos(time * 0.6 + id),
        lead,
      );
      g.restore();
    }
    surfaceLight(g, width, height, time);
    if (reduced) rings.length = 0;
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.age += dt * 0.71;
      if (r.age >= 1) {
        rings.splice(i, 1);
        continue;
      }
      const size = Math.min(width, height) * 0.279;
      for (let wave = 0; wave < 3; wave++) {
        const phase = r.age - wave * 0.088;
        if (phase <= 0) continue;
        const radius = phase * (2 - phase) * size;
        g.beginPath();
        g.arc(r.x, r.y, radius, 0, tau);
        g.lineWidth = 1.2;
        g.strokeStyle = `rgba(255,255,244,${(1 - r.age) * 0.67})`;
        g.stroke();
        g.beginPath();
        g.arc(r.x, r.y, radius + 1.4, 0.21, 3.68);
        g.lineWidth = 0.8;
        g.strokeStyle = `rgba(66,111,126,${(1 - r.age) * 0.27})`;
        g.stroke();
      }
    }
  };
  const tick = (now: number) => {
    requested = 0;
    if (document.hidden || !inView || motion.matches) return;
    requested = requestAnimationFrame(tick);
    const elapsed = now - last;
    if (elapsed < 15) return;
    last = now;
    frame(Math.min(0.05, elapsed / 1000));
  };
  const restart = () => {
    cancelAnimationFrame(requested);
    requested = 0;
    if (document.hidden || !inView) return;
    last = performance.now();
    frame(0);
    if (!motion.matches) requested = requestAnimationFrame(tick);
  };
  const fit = () => {
    width = host.clientWidth;
    height = host.clientHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    bankSeason = -1;
    restart();
  };
  const touch = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const rect = canvas.getBoundingClientRect();
    ripple(event.clientX - rect.left, event.clientY - rect.top);
  };
  const pauseAtLink = () => {
    hover = !!host.querySelector('a:hover, a:focus-visible');
  };
  const resize = new ResizeObserver(fit);
  const watch = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    restart();
  });
  fit();
  resize.observe(host);
  watch.observe(host);
  host.addEventListener('pointerdown', touch);
  host.addEventListener('pointerover', pauseAtLink);
  host.addEventListener('pointerout', pauseAtLink);
  host.addEventListener('focusin', pauseAtLink);
  host.addEventListener('focusout', pauseAtLink);
  document.addEventListener('visibilitychange', restart);
  motion.addEventListener('change', restart);
  return {
    update(next: readonly number[], active: number | undefined, month: number) {
      const lastPage = !attached ? passage : undefined;
      const entering = !attached;
      attached = true;
      passage = undefined;
      if (lastPage && !motion.matches && performance.now() - lastPage.at < 750 && width && height) {
        const linked = lastPage.ids.find((id) => next.includes(id));
        if (linked !== undefined) {
          time = adjoiningTime(
            lastPage.time,
            lastPage.ids.indexOf(linked),
            lastPage.ids.length,
            next.indexOf(linked),
            next.length,
          );
          ids = lastPage.ids;
          for (const source of lastPage.school) {
            fish.set(source.id, {
              ...source,
              x: (source.x * width) / lastPage.width,
              y: (source.y * height) / lastPage.height,
              length: (source.length * Math.min(width, height)) / Math.min(lastPage.width, lastPage.height),
            });
          }
          continueUntil = performance.now() + 520;
          const rect = host.getBoundingClientRect();
          const shift = lastPage.top + lastPage.height / 2 - (rect.top + rect.height / 2);
          if (Math.abs(shift) > 2 && Math.abs(shift) < innerHeight * 0.46) {
            host.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], {
              duration: 420,
              easing: 'ease-out',
            });
          }
        }
      }
      season = month === 3 ? 3 : month >= 4 && month <= 8 ? 6 : month >= 9 && month <= 11 ? 10 : 0;
      // A quick flick may skip several days in a second. Only the last departing school needs to linger.
      for (const [id, item] of fish) {
        if (!next.includes(id) && (!ids.includes(id) || !inView || document.hidden)) fish.delete(id);
        else item.target = undefined;
      }
      ids = next;
      const changed = selected !== active;
      selected = active;
      for (const id of ids) {
        const item = fish.get(id) ?? {
          id,
          x: 0,
          y: 0,
          length: 0,
          angle: 0,
          weight: 0,
          glint: 0,
          phase: id % 6,
          target: undefined,
        };
        item.target = host.querySelector<HTMLElement>(`a[data-koi="${id}"]`) ?? undefined;
        fish.set(id, item);
      }
      if (changed && active !== undefined && inView && !document.hidden) {
        const point = course(time, ids.indexOf(active), ids.length, width, height);
        ripple(point.x, point.y);
      }
      pauseAtLink();
      if ((entering || motion.matches) && inView && !document.hidden) frame(0);
    },
    dispose() {
      if (document.documentElement.dataset.paperTrip === 'note' && !motion.matches && inView && width && height) {
        const at = performance.now();
        passage = {
          at,
          time,
          width,
          height,
          ids,
          top: host.getBoundingClientRect().top,
          school: Array.from(fish.values())
            .filter((item) => ids.includes(item.id))
            .map((item) => ({ ...item, target: undefined })),
        };
        window.setTimeout(() => {
          if (passage?.at === at) passage = undefined;
        }, 760);
      }
      cancelAnimationFrame(requested);
      watch.disconnect();
      resize.disconnect();
      host.removeEventListener('pointerdown', touch);
      host.removeEventListener('pointerover', pauseAtLink);
      host.removeEventListener('pointerout', pauseAtLink);
      host.removeEventListener('focusin', pauseAtLink);
      host.removeEventListener('focusout', pauseAtLink);
      document.removeEventListener('visibilitychange', restart);
      motion.removeEventListener('change', restart);
      bank.width = bank.height = 0;
      fish.clear();
    },
  };
}
