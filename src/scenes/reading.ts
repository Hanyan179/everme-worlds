// SPDX-License-Identifier: AGPL-3.0-only
/** Balance the final two groups instead of leaving a last singleton, without changing editorial order. */
export function readingGroups(total: number, limit: number) {
  if (total < 1) return [];
  const count = Math.ceil(total / Math.max(1, Math.floor(limit)));
  const base = Math.floor(total / count),
    more = total % count;
  return Array.from({ length: count }, (_, i) => {
    const start = i * base + Math.min(i, more);
    return { start, end: start + base + Number(i < more) };
  });
}

// A whale carries a contiguous selection in the editor's order. These
// boundaries must not change when the phone turns or a reader changes page.
export function whaleGroups(total: number) {
  return readingGroups(total, Math.ceil(total / 2));
}

// Smaller bells carry the records surrounding the foreground page. They
// share no records with that page. A long catalogue stays bounded in 3D.
export function driftingEntries(total: number, start: number, count: number, section?: { start: number; end: number }) {
  const first = section?.start ?? 0;
  const span = (section?.end ?? total) - first;
  if (count <= 0 || span <= count) return [];
  const reach = Math.min(12, span - count);
  return Array.from({ length: reach }, (_, offset) => first + ((start - first + count + offset) % span));
}
