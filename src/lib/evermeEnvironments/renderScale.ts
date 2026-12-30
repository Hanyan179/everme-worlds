// SPDX-License-Identifier: AGPL-3.0-only

// CSS coordinates, camera aspect and hit areas remain unchanged. The GPU
// pays for the depth and colour samples of both views on a crossing.
export function renderScale(w: number, h: number, dpr: number, compact: boolean) {
  const ceiling = (x: number, y: number, d: number) =>
    Math.min(
      d || 1,
      compact ? 1.18 : 1.5,
      Math.sqrt((compact ? 1750000 : 3550000) / Math.max(1, x * y)),
      4096 / Math.max(x, y, 1),
    );
  let limit = ceiling(w, h, dpr);
  let level = 0;
  let elapsed = 0,
    slow = 0,
    fast = 0,
    frames = 0;
  let cooldown = 900;
  let good = 0;
  let lastIncrease = -Infinity,
    penalty = 0;
  const fractions = [1, 0.86, 0.72, 0.605];
  const scale = () => Math.min(limit, Math.max(Math.min(1, limit) * 0.71, limit * fractions[level]));
  function reset(hold: number) {
    elapsed = 0;
    frames = 0;
    fast = 0;
    slow = 0;
    cooldown = hold;
  }
  return {
    get ratio() {
      return scale();
    },
    resize(width: number, height: number, pixelRatio: number) {
      const next = ceiling(width, height, pixelRatio);
      if (next !== limit) {
        const old = scale();
        limit = next;
        if (next < old) level = 0;
        good = 0;
      }
      reset(920);
      return scale();
    },
    resume() {
      good = 0;
      reset(900);
    },
    // Ignore isolated shader compilation, a hidden tab, and the first
    // frames after a resize. Recover more slowly than we step down.
    sample(ms: number, now: number) {
      if (ms < 1 || ms > 1500) {
        reset(240);
        return;
      }
      if (cooldown > 0) {
        cooldown -= ms;
        return;
      }
      elapsed += ms;
      frames++;
      if (ms > 23.5) slow++;
      if (ms < 19) fast++;
      if (elapsed < 1120 || frames < 10) return;
      const struggling = slow / frames > 0.43 || elapsed / frames > 28;
      const stable = fast / frames > 0.91 && elapsed / frames < 18.7;
      good = stable ? good + elapsed : 0;
      const prior = scale();
      if (struggling && level < fractions.length - 1) {
        level++;
        if (now - lastIncrease < 5200) penalty = Math.min(36000, penalty + 12000);
      } else if (level > 0 && good > 7800 + penalty) {
        level--;
        lastIncrease = now;
        good = 0;
      }
      const next = scale();
      reset(next === prior ? 0 : 1210);
      if (next !== prior) return next;
    },
  };
}
