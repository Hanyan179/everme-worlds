import { useEffect, useState, type CSSProperties } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { currentTheme, setTheme, setThemeDirector, type Theme } from '@/lib/theme';
import { isEvermeHomeActive, triggerSeasonPulse } from '@/store/evermeStage';
import './ThemeSwitchDot.css';

const SEASON_RECOLOR_MS = 120;
const SEASON_HOLD_MS = 640;
const FIRST_INNER_HOLD_MS = 780;

const SHOWN_KEY = 'everme-season-showcased';
const showcasedBefore = () => {
  try {
    return sessionStorage.getItem(SHOWN_KEY) === '1';
  } catch {
    return false;
  }
};
const markShowcased = () => {
  try {
    sessionStorage.setItem(SHOWN_KEY, '1');
  } catch {
    // 無痕或受限環境下略過記憶
  }
};

interface Pt {
  x: number;
  y: number;
}

/**
 * 全站四季切換導演（接管 lib/theme 的 requestTheme）：
 *   由於全站已持久掛載 Everme 地球多地貌自然背景，不論在首頁或任意內頁切換四季，
 *   都不再將內容遮黑，而是直接在當前山海／雲海／峽谷／木屋天幕上觸發流光波紋、
 *   鏡頭呼吸與雙弧陪伴精靈光環，讓四季光色在不斷屏的狀態下自然滲透全頁。
 */
export default function ThemeSwitchDot() {
  const [dot, setDot] = useState<{ x: number; y: number; on: boolean; burst: boolean } | null>(null);
  const [glow, setGlow] = useState<{ x: number; y: number; r: number; on: boolean; showMascot: boolean } | null>(null);
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const dotOff = dot !== null && !dot.on;
  const glowOffNow = glow !== null && !glow.on;

  useEffect(() => {
    if (!dotOff) return;
    const t = window.setTimeout(() => setDot((d) => (d && !d.on ? null : d)), 420);
    return () => window.clearTimeout(t);
  }, [dotOff]);

  useEffect(() => {
    if (!glowOffNow) return;
    const t = window.setTimeout(() => setGlow((g) => (g && !g.on ? null : g)), 820);
    return () => window.clearTimeout(t);
  }, [glowOffNow]);

  useEffect(() => {
    let raf = 0;
    const timers = new Set<number>();
    let alive = true;
    let target: Theme | null = null;
    let recolored = false;
    let queued: Theme | null = null;
    let stop: (() => void) | null = null;

    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(() => {
        timers.delete(id);
        if (alive) fn();
      }, ms);
      timers.add(id);
    };

    const clearTimers = () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };

    const bloomOn = (c: Pt, showMascot: boolean) => {
      const r = Math.min(window.innerWidth, window.innerHeight) * 0.22;
      setGlow({ ...c, r: Math.max(120, Math.min(240, r)), on: false, showMascot });
      raf = window.requestAnimationFrame(() => {
        raf = window.requestAnimationFrame(() => setGlow((g) => (g ? { ...g, on: true } : g)));
      });
    };

    const bloomOff = () => setGlow((g) => (g ? { ...g, on: false } : g));

    const done = () => {
      stop = null;
      target = null;
      const next = queued;
      queued = null;
      if (next && next !== currentTheme()) start(next);
    };

    const runSeasonWave = () => {
      const prev = currentTheme();
      const home = isEvermeHomeActive();
      const c: Pt = home
        ? { x: window.innerWidth * 0.58, y: window.innerHeight * 0.36 }
        : { x: window.innerWidth * 0.64, y: window.innerHeight * 0.3 };

      stop = () => {
        window.cancelAnimationFrame(raf);
        clearTimers();
        const want = queued ?? target;
        queued = null;
        if (want && want !== currentTheme()) setTheme(want);
        setDot(null);
        setGlow(null);
        done();
      };

      const wantNow = target ?? prev;
      const firstInner = !home && !showcasedBefore();
      if (firstInner) markShowcased();

      triggerSeasonPulse(prev, wantNow);
      setDot({ ...c, on: true, burst: true });
      bloomOn(c, firstInner);

      later(SEASON_RECOLOR_MS, () => {
        const theme = target ?? currentTheme();
        recolored = true;
        if (theme !== wantNow) triggerSeasonPulse(prev, theme);
        setTheme(theme);
        later(firstInner ? FIRST_INNER_HOLD_MS : SEASON_HOLD_MS, () => {
          setDot((d) => (d ? { ...d, on: false } : d));
          bloomOff();
          done();
        });
      });
    };

    const start = (next: Theme) => {
      target = next;
      recolored = false;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setTheme(next);
        done();
      } else {
        runSeasonWave();
      }
    };

    setThemeDirector((next) => {
      if (target !== null) {
        if (!recolored) target = next;
        else queued = next;
        return;
      }
      start(next);
    });

    return () => {
      setThemeDirector(null);
      stop?.();
      alive = false;
      window.cancelAnimationFrame(raf);
      clearTimers();
    };
  }, [pathname]);

  return (
    <>
      {glow && (
        <div
          className="theme-switch-glow"
          data-on={glow.on ? '' : undefined}
          aria-hidden="true"
          style={{ left: glow.x, top: glow.y, '--glow-r': `${glow.r.toFixed(1)}px` } as CSSProperties}
          onTransitionEnd={(e) => {
            if (e.propertyName === 'opacity' && !glow.on) setGlow(null);
          }}
        >
          <span className="theme-switch-ring" />
          {glow.showMascot && (
            <img
              className="theme-switch-mascot"
              src="/brand/orbit.svg"
              alt=""
              width={56}
              height={56}
            />
          )}
        </div>
      )}
      {dot && (
        <i
          className="theme-switch-dot"
          data-on={dot.on ? '' : undefined}
          data-nova={dot.burst ? '' : undefined}
          aria-hidden="true"
          style={{ left: dot.x, top: dot.y }}
          onTransitionEnd={() => {
            if (!dot.on) setDot(null);
          }}
        />
      )}
    </>
  );
}
