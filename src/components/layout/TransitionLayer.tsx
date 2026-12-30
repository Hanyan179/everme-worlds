// Everme 专属换页动效 —— 「清风流光 · Breeze Ribbon & Horizon Depth」
//
// 告别上游“琥珀光点 + 圆形遮罩收缩”转场，改为契合 Everme 山海自然世界的原创动效：
//   1. 点击链接时，从触发点掠出三缕细柔的渐变清风流光丝带与十余粒随风散落的季候微光，
//      轻盈划过画面并与底部 3D 世界云雾运镜同步；
//   2. 旧页面文字轻抬柔化退场（200ms），新页面如镜头对焦般平滑浮现（320ms），
//      绝无收圆黑洞、绝无 Worker 阻塞，也绝不卡死在半路。
import { useEffect, useRef } from 'react';
import { useRouter } from '@tanstack/react-router';
import { stripLocalePrefix } from '@/i18n/start-i18n';
import { boundWorldAt, worldScene, publicSurface, isCollectionPlace, isOrbitPlace, studyLens } from '@/lib/worlds';
import { productsQuery } from '@/data/profilePages';
import { worldsQuery } from '@/data/worlds';
import { onPalette, palette } from '@/lib/palette';
import { harborStop, railStop } from '@/lib/voyage';
import { endCrossing, readCrossing, rememberVisit, walkAt, walkTo } from '@/store/landscapeWalk';
import { setRouteScene } from '@/store/evermeStage';
import { enterReading, readingPlace, sceneForVisit } from '@/store/readingPlace';
import { currentStage, leavePier, mooringAt, moveBoat } from '@/store/arrivalLens';
import { after, setArrive, takeTransitionFrom, type Pt } from '@/store/pageTransition';
import './TransitionLayer.css';

const ARTICLE = /^blog\/[^/]+$/;
const LEAVE_MS = 200;
const PAPER_MS = 300;
const RIBBON_MS = 640;
const ENTER_CLEAR_MS = 380;
const BOOT_MIN_MS = 380;
const BOOT_FADE_MS = 320;

interface Mote {
  phase: number;
  offsetX: number;
  offsetY: number;
  driftX: number;
  driftY: number;
  size: number;
  life: number;
}

interface BreezeRun {
  from: Pt;
  ctrl1: Pt;
  ctrl2: Pt;
  to: Pt;
  t0: number;
  dur: number;
  motes: Mote[];
}

function cubicPoint(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): Pt {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
  };
}

function easeOutCubic(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - k, 3);
}

function defaultTarget(w: number, h: number): Pt {
  const main = document.querySelector<HTMLElement>('.main-content-container > main');
  const h1 = main?.querySelector<HTMLElement>('h1');
  if (h1) {
    const r = h1.getBoundingClientRect();
    if (r.width > 4 && r.height > 4 && r.top < h) {
      return { x: Math.max(48, Math.min(w - 64, r.left + Math.min(r.width * 0.35, 140))), y: r.top + r.height * 0.5 };
    }
  }
  return { x: Math.min(w * 0.34, 380), y: Math.min(h * 0.24, 200) };
}

function createBreezeRun(from: Pt, to: Pt, now: number): BreezeRun {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const arch = Math.max(90, Math.min(220, dist * 0.32));
  const dirY = from.y > to.y ? -1 : 1;

  const ctrl1: Pt = {
    x: from.x + dx * 0.32 + (dx >= 0 ? 40 : -40),
    y: from.y + dy * 0.15 - arch * 0.65 * dirY,
  };
  const ctrl2: Pt = {
    x: from.x + dx * 0.72,
    y: to.y - arch * 0.35 * dirY,
  };

  const motes: Mote[] = Array.from({ length: 14 }, (_, i) => {
    const seed = Math.sin(i * 12.9898 + now * 0.001) * 43758.5453;
    const f1 = seed - Math.floor(seed);
    const seed2 = Math.sin(i * 78.233 + 1.7) * 43758.5453;
    const f2 = seed2 - Math.floor(seed2);
    return {
      phase: 0.08 + (i / 14) * 0.76,
      offsetX: (f1 - 0.5) * 34,
      offsetY: (f2 - 0.5) * 26,
      driftX: (dx >= 0 ? 1 : -1) * (18 + f1 * 32),
      driftY: -12 - f2 * 24,
      size: 1.4 + f1 * 2.1,
      life: 0.45 + f2 * 0.35,
    };
  });

  return { from, ctrl1, ctrl2, to, t0: now, dur: RIBBON_MS, motes };
}

export default function TransitionLayer() {
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const waterRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;

    const root = document.documentElement;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let colors = palette();
    const offPalette = onPalette((p) => {
      colors = p;
    });

    let activeRun: BreezeRun | null = null;
    let rafId = 0;
    let clearTimer = 0;
    let bootTimer = 0;
    const bootAbort = new AbortController();

    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      const rw = Math.round(w * dpr);
      const rh = Math.round(h * dpr);
      if (cv.width !== rw || cv.height !== rh) {
        cv.width = rw;
        cv.height = rh;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawRibbon = (run: BreezeRun, now: number) => {
      const raw = (now - run.t0) / run.dur;
      if (raw >= 1) {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        activeRun = null;
        return;
      }

      fit();
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      const head = easeOutCubic(Math.min(1, raw * 1.18));
      const tail = easeOutCubic(Math.max(0, (raw - 0.22) / 0.78));
      const globalFade = Math.sin(Math.min(1, raw) * Math.PI);

      // 三缕交织的清风流光丝带（主丝带 + 两条轻柔伴风细丝）
      const strands = [
        { spreadY: 0, spreadX: 0, width: 2.2, alpha: 0.78, color: colors.amber },
        { spreadY: -14, spreadX: 12, width: 1.1, alpha: 0.44, color: colors.paper },
        { spreadY: 16, spreadX: -10, width: 0.9, alpha: 0.34, color: colors.amber },
      ];

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      const steps = 28;
      for (const st of strands) {
        if (head - tail < 0.01) continue;
        const pts: Pt[] = [];
        for (let i = 0; i <= steps; i++) {
          const t = tail + ((head - tail) * i) / steps;
          const base = cubicPoint(run.from, run.ctrl1, run.ctrl2, run.to, t);
          const bell = Math.sin(t * Math.PI);
          const wave = Math.sin(t * 9.0 - raw * 7.0 + st.spreadY) * 5.0 * bell;
          pts.push({
            x: base.x + st.spreadX * bell,
            y: base.y + st.spreadY * bell + wave,
          });
        }

        const first = pts[0];
        const last = pts[pts.length - 1];

        const grad = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
        grad.addColorStop(0, `rgba(${st.color}, 0)`);
        grad.addColorStop(0.55, `rgba(${st.color}, ${(st.alpha * globalFade).toFixed(3)})`);
        grad.addColorStop(0.88, `rgba(${colors.paper}, ${(st.alpha * 0.92 * globalFade).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${colors.paper}, 0)`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = st.width;
        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i];
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      // 丝带前沿轻柔光晕（无实心硬点，呈现柔和流光呼吸）
      const tip = cubicPoint(run.from, run.ctrl1, run.ctrl2, run.to, head);
      const glowR = 26 * (0.65 + 0.35 * globalFade);
      const tipGrad = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, glowR);
      tipGrad.addColorStop(0, `rgba(${colors.paper}, ${(0.42 * globalFade).toFixed(3)})`);
      tipGrad.addColorStop(0.45, `rgba(${colors.amber}, ${(0.22 * globalFade).toFixed(3)})`);
      tipGrad.addColorStop(1, `rgba(${colors.amber}, 0)`);
      ctx.fillStyle = tipGrad;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, glowR, 0, Math.PI * 2);
      ctx.fill();

      // 随清风飘散的柔光微粒
      for (const m of run.motes) {
        const age = (raw - m.phase * 0.65) / m.life;
        if (age <= 0 || age >= 1) continue;
        const origin = cubicPoint(run.from, run.ctrl1, run.ctrl2, run.to, m.phase);
        const k = easeOutCubic(age);
        const mx = origin.x + m.offsetX + m.driftX * k;
        const my = origin.y + m.offsetY + m.driftY * k + Math.sin(age * 6.0 + m.phase * 10) * 4;
        const ma = Math.sin(age * Math.PI) * 0.72 * globalFade;
        ctx.fillStyle = `rgba(${colors.paper}, ${ma.toFixed(3)})`;
        ctx.beginPath();
        ctx.ellipse(mx, my, m.size * 1.4, m.size * 0.75, -0.35 + k * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      rafId = requestAnimationFrame((nextNow) => {
        if (activeRun) drawRibbon(activeRun, nextNow);
      });
    };

    const launchBreeze = (from: Pt, to?: Pt) => {
      if (reduce.matches) return;
      cancelAnimationFrame(rafId);
      const w = window.innerWidth;
      const h = window.innerHeight;
      activeRun = createBreezeRun(from, to ?? defaultTarget(w, h), performance.now());
      rafId = requestAnimationFrame((now) => {
        if (activeRun) drawRibbon(activeRun, now);
      });
    };

    // 记录点击触发位置（供流光起点与 3D 镜头方向使用）
    const lastClickRef: { pt: Pt | null } = { pt: null };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest('a[href]');
      if (!a) return;
      const tagged = a.closest<HTMLElement>('[data-tx]');
      if (tagged?.dataset.tx) {
        lastClickRef.pt = { x: Number(tagged.dataset.tx), y: Number(tagged.dataset.ty ?? 0) };
      } else if (e.detail > 0) {
        lastClickRef.pt = { x: e.clientX, y: e.clientY };
      } else {
        const r = a.getBoundingClientRect();
        lastClickRef.pt = { x: r.left + r.width * 0.5, y: r.top + r.height * 0.5 };
      }
    };
    document.addEventListener('click', onClick, true);

    // 兼容主题切换等外部柔和到达光效
    setArrive((from) => {
      if (reduce.matches) return false;
      launchBreeze(from);
      return true;
    });

    // 首次冷启动轻快收尾（同标签页刷新已由 bootRing 跳过，绝不阻塞）
    const endBoot = () => {
      root.removeAttribute('data-boot');
      delete root.dataset.bootRing;
      delete root.dataset.bootCollapse;
    };
    const enterBoot = async () => {
      if (!root.hasAttribute('data-boot')) return;
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      const remain = Math.max(0, BOOT_MIN_MS - performance.now());
      if (remain > 0) await after(remain);
      if (bootAbort.signal.aborted) return;
      window.__bootP?.(1);
      root.dataset.boot = 'out';
      bootTimer = window.setTimeout(endBoot, BOOT_FADE_MS);
    };
    void enterBoot();

    let navEpoch = 0;
    const clearPt = () => {
      window.clearTimeout(clearTimer);
      delete root.dataset.pt;
      delete root.dataset.paperTrip;
    };

    const rides = new Map<string, number>();
    const dives = new Map<string, number>();
    const horizons = new Map<string, number>();
    const unblock = router.history.block({
      enableBeforeUnload: false,
      blockerFn: async ({ currentLocation, nextLocation, action }) => {
        const a = stripLocalePrefix(currentLocation.pathname);
        const b = stripLocalePrefix(nextLocation.pathname);
        const mark = takeTransitionFrom();
        const origin = mark?.pt ?? lastClickRef.pt ?? { x: window.innerWidth * 0.5, y: window.innerHeight * 0.25 };
        lastClickRef.pt = null;

        const search = new URL(nextLocation.href, window.location.origin).searchParams;
        const catalog = router.options.context.queryClient.getQueryData(worldsQuery.queryKey) ?? [];
        const published = router.options.context.queryClient.getQueryData(productsQuery.queryKey);
        const bound = boundWorldAt(b, search.get('space'), catalog, search.get('place'), published);
        const previousSearch = new URL(currentLocation.href, window.location.origin).searchParams;
        const previous = boundWorldAt(a, previousSearch.get('space'), catalog, previousSearch.get('place'), published);
        const fromKey = currentLocation.state.__TSR_key ?? currentLocation.state.key ?? '';
        const toKey = nextLocation.state.__TSR_key ?? nextLocation.state.key ?? '';
        const departure = sceneForVisit(a, previous, Object.fromEntries(previousSearch), fromKey);
        const destination = enterReading(
          { path: a, scene: departure, key: fromKey, index: currentLocation.state.__TSR_index },
          { path: b, key: toKey, search, scene: worldScene(b, bound, Object.fromEntries(search)) },
          action,
        );
        const sameFlight = destination === 'comet-orbit' && departure === destination;
        const fromPierPage = readingPlace(a, departure, fromKey)?.pier !== undefined;
        const toPierPage = readingPlace(b, destination, toKey)?.pier;
        if (a === '' && previousSearch.get('view') !== 'atlas') {
          const leavingByWater = destination === 'tidal-inlet';
          const leavingByRail = destination === 'look-sea-rail' && search.get('via') === 'port';
          leavePier(fromKey, leavingByWater || leavingByRail || currentStage() === 'port', toPierPage);
        }

        // Each visit has its own stretch of track. Restore it before the
        // camera is staged, including when browser Back skips a room.
        const train = 'look-sea-rail';
        if (departure === train) rememberVisit(rides, fromKey, walkAt(train));
        if (destination === train) {
          const saved = rides.get(toKey);
          if (saved !== undefined) walkTo(train, saved);
          else if (
            action === 'PUSH' &&
            departure !== train &&
            !search.has('sample') &&
            !previousSearch.has('fromLook')
          ) {
            // Boarding from a platform or the album starts at the bridge.
            // A ticket on a return link leads back to the arrival window.
            const stop = railStop(nextLocation.search);
            walkTo(train, stop && stop !== 'home' ? 1 : 0);
          }
        }
        const archive = 'archive-orbit';
        if (departure === archive) rememberVisit(horizons, fromKey, walkAt(archive));
        if (destination === archive && departure !== archive && readCrossing()?.to !== archive) {
          // History returns to the same depth. A new approach from the
          // clock must find the outside of the disc.
          walkTo(archive, horizons.get(toKey) ?? 0);
        }
        const ocean = 'look-night-drift';
        if (departure === ocean) {
          rememberVisit(dives, fromKey, walkAt(ocean));
        }
        if (destination === ocean && !search.has('sample')) {
          const depth = dives.get(toKey);
          if (depth !== undefined) walkTo(ocean, depth);
          else if (action === 'PUSH' && departure === 'tidal-inlet') walkTo(ocean, 0);
        }
        const place = search.get('place');
        const skyTarget = isOrbitPlace(place) && b === 'worlds/' + place ? place : bound?.id;
        const launch = a === '' && skyTarget !== undefined;
        const cameraTrip = isCollectionPlace(place) || isCollectionPlace(previousSearch.get('place'));
        const destSurface = publicSurface(b, bound, search.get('via'));
        const mooring = b === '' ? mooringAt(toKey) : undefined;
        const docking =
          b === '' &&
          (search.get('view') === 'harbor' || !!mooring) &&
          (fromPierPage ||
            departure === 'look-sea-rail' ||
            departure === 'look-night-drift' ||
            departure === 'tidal-inlet' ||
            departure === 'archive-orbit');
        const deck = docking && mooring?.ride?.still === false ? mooring.ride : undefined;
        if (deck) moveBoat(deck.distance);
        if (fromPierPage && !toPierPage && !docking) endCrossing('orbital-cosmos');
        if (!b.startsWith('admin') && destSurface !== 'reading')
          setRouteScene(
            destination,
            launch ? skyTarget : undefined,
            toPierPage ? 'about' : studyLens(b, destination),
            docking && !deck ? harborStop : undefined,
          );
        const mine = ++navEpoch;

        if (
          a === b ||
          sameFlight ||
          readCrossing()?.to === destination ||
          a.startsWith('admin') ||
          b.startsWith('admin') ||
          (ARTICLE.test(a) && ARTICLE.test(b)) ||
          reduce.matches
        ) {
          clearPt();
          return false;
        }

        void router
          .preloadRoute({ href: nextLocation.href } as Parameters<typeof router.preloadRoute>[0])
          .catch(() => undefined);

        const fromPaper =
          publicSurface(a, previous, previousSearch.get('via')) === 'reading' ||
          previous?.resource.reference.kind === 'thought';
        const toPaper = destSurface === 'reading' || bound?.resource.reference.kind === 'thought';
        const tide = fromPaper !== toPaper;
        const inJournal = /^thinking(\/|$)/.test(a) && /^thinking(\/|$)/.test(b);
        window.clearTimeout(clearTimer);
        delete root.dataset.paperTrip;
        if (tide) {
          waterRef.current?.style.setProperty('--water-x', origin.x + 'px');
          waterRef.current?.style.setProperty('--water-y', origin.y + 'px');
          root.dataset.paperTrip = toPaper ? 'in' : 'out';
        } else if (inJournal) {
          root.dataset.paperTrip = 'note';
        } else if (
          departure !== destination &&
          !toPierPage &&
          !docking &&
          !launch &&
          !cameraTrip &&
          (destSurface === 'world' || destSurface === 'study')
        ) {
          launchBreeze(origin);
        }
        root.dataset.pt = 'leave';
        await after(tide ? PAPER_MS : inJournal ? 150 : LEAVE_MS);
        if (navEpoch !== mine) return true;

        root.dataset.pt = 'enter';
        window.clearTimeout(clearTimer);
        clearTimer = window.setTimeout(clearPt, ENTER_CLEAR_MS + 420);
        return false;
      },
    });

    const unsubscribe = router.subscribe('onResolved', () => {
      if (root.dataset.pt === 'enter' || root.dataset.pt === 'leave') {
        // 新路由就绪：将流光终点微调至新页面主标题，并丝滑对焦显现
        if (activeRun) {
          activeRun.to = defaultTarget(window.innerWidth, window.innerHeight);
        }
        root.dataset.pt = 'arrive';
        window.clearTimeout(clearTimer);
        clearTimer = window.setTimeout(clearPt, root.dataset.paperTrip ? 540 : ENTER_CLEAR_MS);
      } else {
        clearPt();
      }
    });

    return () => {
      setArrive(null);
      bootAbort.abort();
      window.clearTimeout(bootTimer);
      window.clearTimeout(clearTimer);
      cancelAnimationFrame(rafId);
      unblock();
      unsubscribe();
      offPalette();
      document.removeEventListener('click', onClick, true);
      delete root.dataset.pt;
      delete root.dataset.paperTrip;
      ctx.clearRect(0, 0, cv.width, cv.height);
    };
  }, [router]);

  return (
    <>
      <canvas ref={canvasRef} className="pt-canvas" aria-hidden="true" />
      <div className="pt-water" ref={waterRef} aria-hidden />
    </>
  );
}
