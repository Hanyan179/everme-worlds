// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, renderHook } from '@testing-library/react';
import { useArticleJump } from './useArticleJump';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function reader() {
  vi.useFakeTimers();
  let next: FrameRequestCallback | undefined;
  let absolute = 9300;
  let resize: () => void = vi.fn();
  const move = vi.fn(({ top }: ScrollToOptions) => vi.stubGlobal('scrollY', top));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('scrollY', 0);
  vi.stubGlobal('scrollTo', move);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
    next = f;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {
    next = undefined;
  });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
  const article = document.createElement('article');
  article.className = 'post-content';
  const section = document.createElement('section');
  section.getBoundingClientRect = () => new DOMRect(0, absolute - window.scrollY, 350, 440);
  article.append(section);
  document.body.append(article);
  const { result } = renderHook(useArticleJump);
  const start = performance.now();
  result.current(section);
  return {
    frame: (ms: number) => {
      const f = next;
      next = undefined;
      f?.(start + ms);
    },
    grow: () => {
      absolute += 340;
      resize();
    },
    move,
  };
}

it('lands at the reading line after a suspended frame and follows a late image', () => {
  const { frame, grow } = reader();
  frame(16);
  expect(window.scrollY).toBeLessThan(9204);
  frame(1120);
  expect(window.scrollY).toBe(9204);
  grow();
  frame(1240);
  expect(window.scrollY).toBe(9544);
});
it('lets the reader interrupt even when an outstanding frame never runs', () => {
  const { frame, move } = reader();
  frame(18);
  window.dispatchEvent(new WheelEvent('wheel'));
  vi.advanceTimersByTime(4000);
  frame(4010);
  expect(move).toHaveBeenCalledTimes(1);
  expect(window.scrollY).toBeLessThan(9204);
});
it('finishes a jump if the painting queue stalls before the next frame', () => {
  reader();
  vi.advanceTimersByTime(3700);
  expect(window.scrollY).toBe(9204);
});
