import { describe, expect, it } from 'vite-plus/test';
import { createEarthSpin } from './earthSpin';

const start = () => createEarthSpin({ yaw: 0, pitch: 0 });

describe('manual globe navigation', () => {
  it('stays attached to a resting finger and stops on a hold or cancelled gesture', () => {
    for (const release of [170, undefined]) {
      const spin = start();
      spin.grab(0);
      spin.drag(0.5, -0.2, 24);
      for (let i = 0; i < 8; i++) spin.step(1 / 60, false, true, false);
      expect(spin.yaw).toBe(0.5);
      spin.release(release);
      spin.step(1 / 60, false, false, false);
      expect(spin.yaw).toBe(0.5);
      expect(spin.pitch).toBe(-0.2);
    }
  });
  it('gives the same throw the same distance at 30, 60, and 120 frames per second', () => {
    const after = (frequency: number) => {
      const spin = start();
      spin.grab(0);
      spin.drag(0.17, 0.04, 36);
      spin.release(38);
      for (let i = 0; i < frequency; i++) spin.step(1 / frequency, false, false, false);
      return spin.yaw;
    };
    expect(after(30)).toBeGreaterThan(0.17);
    expect(after(30)).toBeCloseTo(after(120), 8);
    expect(after(60)).toBeCloseTo(after(120), 8);
  });
  it('travels the short way around and immediately settles when reduced motion is used', () => {
    const spin = createEarthSpin({ yaw: Math.PI - 0.1, pitch: 0 });
    spin.focus({ yaw: -Math.PI + 0.1, pitch: 0.35 });
    spin.step(1 / 60, false, false, false);
    expect(spin.yaw).toBeGreaterThan(Math.PI - 0.1);
    spin.step(1 / 60, false, false, true);
    expect(spin.yaw).toBeCloseTo(Math.PI + 0.1);
    expect(spin.pitch).toBeCloseTo(0.35);
    spin.grab(60);
    spin.drag(0.4, 4, 85);
    spin.release(88);
    spin.step(1 / 60, false, true, true);
    spin.step(1 / 60, true, true, true);
    expect(spin.yaw).toBeCloseTo(Math.PI + 0.5);
    expect(spin.pitch).toBeLessThan(Math.PI / 2);
  });
});
