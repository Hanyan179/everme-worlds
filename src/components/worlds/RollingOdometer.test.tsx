// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { RollingOdometer } from './RollingOdometer';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('lands on the latest total when responses arrive while the columns are still moving', () => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const view = render(<RollingOdometer value="0" />);
  const displayed = () =>
    Array.from(view.container.querySelectorAll('.spin-digit--settled'), (el) => el.textContent).join('');
  view.rerender(<RollingOdometer value="58" />);
  vi.advanceTimersByTime(96);
  expect(view.container.querySelector('.spin-col--rolling')).not.toBeNull();
  view.rerender(<RollingOdometer value="67" />);
  vi.advanceTimersByTime(2000);
  expect(displayed()).toBe('67');
  expect(view.container.querySelector('.spin-col--rolling')).toBeNull();
  view.rerender(<RollingOdometer value="101" />);
  vi.advanceTimersByTime(80);
  view.rerender(<RollingOdometer value="49" />);
  vi.advanceTimersByTime(2000);
  expect(displayed()).toBe('49');
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  view.rerender(<RollingOdometer value="42" />);
  expect(displayed()).toBe('42');
  expect(vi.getTimerCount()).toBe(0);
});
