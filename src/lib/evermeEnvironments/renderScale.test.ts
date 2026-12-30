// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vite-plus/test';
import { renderScale } from './renderScale';

describe('scenery resolution', () => {
  it('limits the cost of both a large display and a small high-density phone', () => {
    const big = renderScale(3840, 2160, 2, false);
    expect(3840 * 2160 * big.ratio ** 2).toBeLessThanOrEqual(3550001);
    expect(big.resize(1440, 900, 2)).toBeGreaterThan(1);
    const small = renderScale(390, 844, 3, true);
    expect(small.ratio).toBeLessThan(1.5);
    expect(small.resize(844, 390, 3)).toBe(small.ratio);
    expect(small.resize(1280, 720, 1)).toBeLessThanOrEqual(1);
  });
  it('tolerates a single long task, steps down under load and recovers cautiously', () => {
    const view = renderScale(1440, 900, 2, false);
    const full = view.ratio;
    let now = 0;
    const run = (ms: number, n: number) => {
      for (let i = 0; i < n; i++) {
        now += ms;
        view.sample(ms, now);
      }
      return view.ratio;
    };
    run(16.7, 130);
    run(186, 1);
    expect(run(16.7, 120)).toBe(full);
    const lower = run(33.3, 135);
    expect(lower).toBeLessThan(full);
    view.resume();
    expect(run(1000, 1)).toBe(lower);
    expect(run(16.7, 185)).toBe(lower);
    expect(run(16.7, 440)).toBeGreaterThan(lower);
  });
});
