// SPDX-License-Identifier: AGPL-3.0-only
// The wind carries the gull most of the time. Share the short, irregular
// corrections with the sound stage so a pass has only one audible rhythm.
export function strokeAngle(t: number, offset = 0) {
  return t * (14.98 + 0.243 * Math.sin(offset)) + 0.71 * offset + 0.534 * Math.sin(0.843 * t + offset);
}
export function strokePower(t: number, offset = 0) {
  const gust = Math.cos(1.394 * t + 0.741 * offset + 0.53 * Math.sin(0.513 * t + offset));
  const u = Math.min(1, Math.max(0, (gust - 0.486) / 0.446));
  return u * u * (3 - 2 * u);
}
