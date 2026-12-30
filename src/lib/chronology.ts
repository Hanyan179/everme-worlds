// SPDX-License-Identifier: AGPL-3.0-only
import { articleCalendarDay } from './serverDate';

export type MemoryKind = 'work' | 'life' | 'thought' | 'writing' | 'music' | 'play' | 'study' | 'review';
export interface DatedMoment {
  key: string;
  kind: MemoryKind;
  date: string;
  title: string;
  text: string;
  href?: string;
  /** A project relation must come from the register, never from a
   * coincidental match in a title. Kept only inside the reader. */
  work?: string;
  reviewRevision?: number;
}
export interface Period {
  date: string;
  rows: DatedMoment[];
  total: number;
}

// Keep partial dates partial. In particular 2026 does not mean Jan 1st.
export function datedAt(raw: string): string {
  const date = raw.trim();
  if (/^\d{4}(?:-\d\d)?(?:-\d\d)?$/.test(date)) {
    const parts = date.split('-').map(Number);
    const [year, month = 1, day = 1] = parts;
    const when = new Date(Date.UTC(year, month - 1, day));
    if (when.getUTCFullYear() === year && when.getUTCMonth() === month - 1 && when.getUTCDate() === day) return date;
    return '';
  }
  return /^\d{4}-\d\d-\d\d[T ]\d\d:/.test(date) && datedAt(date.slice(0, 10)) ? articleCalendarDay(date) : '';
}
export function groupPeriods(rows: readonly DatedMoment[], months: readonly { month: string; count: number }[] = []) {
  const periods = new Map<string, Period>(),
    seen = new Set<string>();
  const get = (date: string) => {
    let entry = periods.get(date);
    if (!entry) {
      entry = { date, rows: [], total: 0 };
      periods.set(date, entry);
    }
    return entry;
  };
  const feeds = new Map<string, number>();
  for (const row of rows) {
    const date = datedAt(row.date);
    if (!date || seen.has(row.key)) continue;
    seen.add(row.key);
    const month = date.slice(0, 7),
      period = get(month);
    period.rows.push({ ...row, date });
    if (row.key.startsWith('postcard/')) feeds.set(month, 1 + (feeds.get(month) ?? 0));
    period.total++;
  }
  for (const { month, count } of months) {
    if (!count || datedAt(month).length !== 7) continue;
    const group = get(month);
    group.total = group.rows.length + Math.max(0, count - (feeds.get(month) ?? 0));
  }
  for (const period of periods.values()) period.rows.sort((a, b) => b.date.localeCompare(a.date));
  return Array.from(periods.values()).sort((a, b) => b.date.localeCompare(a.date));
}

// Identity-free projection shared with the WebGL calendar. No dates,
// fragments, titles, links or item keys are retained by the renderer.
export interface ClockMark {
  index: number;
  angle: number;
  level: number;
  active: boolean;
  weight: number;
  days: number[];
  links: number[];
}
export function monthPositions(periods: readonly Period[], focus: number): ClockMark[] {
  const year = periods[focus]?.date.slice(0, 4);
  const years = Array.from(new Set(periods.map((p) => p.date.slice(0, 4))));
  const levels = new Map(years.map((year, i) => [year, i]));
  const start = Math.max(0, Math.min(years.length - 4, years.indexOf(year) - 1));
  const tracks = new Map<string, number>();
  const points: ClockMark[] = [];
  for (const [i, p] of periods.entries()) {
    const level = (levels.get(p.date.slice(0, 4)) ?? -1) - start;
    if (level < 0 || level >= 4) continue;
    const month = p.date.length === 7 ? Number(p.date.slice(5)) : 0;
    const span = month ? new Date(Date.UTC(Number(p.date.slice(0, 4)), month, 0)).getUTCDate() : 1;
    const links = new Set<number>();
    const stamps = [];
    for (const row of p.rows) {
      if (row.date.length === 10) stamps.push((Number(row.date.slice(8)) - 0.5) / span);
      if (!row.work) continue;
      const previous = tracks.get(row.work);
      if (previous !== undefined && previous !== i) links.add(previous);
      tracks.set(row.work, i);
    }
    points.push({
      level,
      index: i,
      angle: month ? Math.PI * 0.5 - ((month - 1) * Math.PI) / 6 : Math.PI * 0.5 + 0.25,
      active: focus === i,
      weight: p.total,
      days: stamps,
      links: [...links],
    });
  }
  return points;
}
