import { useCallback, useEffect, useRef } from 'react';

/** Move to an element, not a stale scroll coordinate. Older articles can
 * contain images without intrinsic dimensions. While they load, the
 * heading may move by multiple screens. A reader gesture always wins. */
export function useArticleJump() {
  const previousRef = useRef<(() => void) | null>(null);
  useEffect(() => () => previousRef.current?.(), []);
  return useCallback((target: HTMLElement | null) => {
    previousRef.current?.();
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const input = new AbortController();
    let frame = 0,
      timer = 0;
    let y = window.scrollY,
      speed = 0,
      last = performance.now();
    const stop = () => {
      input.abort();
      observer.disconnect();
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      previousRef.current = null;
    };
    const began = last;
    const destination = () => (target ? Math.max(0, target.getBoundingClientRect().top + window.scrollY - 96) : 0);
    const step = (now: number) => {
      frame = 0;
      if (target && !target.isConnected) {
        stop();
        return;
      }
      const wanted = destination();
      // This is an analytic spring. Use real elapsed time when compiling a
      // scene or loading a large table costs more than one frame.
      const dt = Math.max(0.001, (now - last) / 1000);
      last = now;
      // Critically damped towards the measured reading line, even when
      // an image has opened above it during this very frame.
      const gap = y - wanted;
      const decay = Math.exp(-14.8 * dt);
      const motion = speed + 14.8 * gap;
      const settled = reduce || now - began >= 800 || (Math.abs(gap) < 0.62 && Math.abs(speed) < 8);
      y = settled ? wanted : wanted + (gap + motion * dt) * decay;
      speed = settled ? 0 : (speed - 14.8 * motion * dt) * decay;
      window.scrollTo({ top: y, behavior: 'instant' });
      if (!settled) frame = requestAnimationFrame(step);
    };
    const remeasure = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    const observer = new ResizeObserver(remeasure);
    const body = target?.closest('.ar-col, .post-content');
    target?.closest('.ar-reveal')?.classList.add('is-revealed');
    if (body) {
      observer.observe(body);
      body.addEventListener('transitionend', remeasure, { signal: input.signal });
    }
    for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
      window.addEventListener(type, stop, { once: true, passive: true, signal: input.signal });
    }
    previousRef.current = stop;
    timer = window.setTimeout(() => {
      // A throttled tab may not have delivered another animation frame. A
      // user gesture or unmount has already cancelled this timer.
      if (frame && (!target || target.isConnected)) window.scrollTo({ top: destination(), behavior: 'instant' });
      stop();
    }, 3600);
    remeasure();
  }, []);
}
