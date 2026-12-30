import type { DayCounts, ContentReport } from '@everme/api-types';
import type { ActivityKind } from '@/data/adminReports';
import { parseDbTime } from './adminFormat';
import { adminLang } from '@/i18n/admin-i18n';

export const contentKeys = ['documents', 'thoughts'] as const;
export const interactionKeys = ['comments', 'reactions'] as const;
export const metrics = [...contentKeys, ...interactionKeys] as const;
export type Metric = (typeof metrics)[number];
export const activityKinds = {
  documents: 'document',
  thoughts: 'thought',
  comments: 'comment',
  reactions: 'reaction',
} as const satisfies Record<Metric, ActivityKind>;
export const rangeOptions = [7, 30, 90] as const;
export function number(value: number) {
  return value.toLocaleString(adminLang());
}
export function total(rows: DayCounts[], key: Metric) {
  return rows.reduce((sum, point) => sum + point[key], 0);
}

// Treat report days as calendar keys. The server has already applied UTC+8.
export function weekday(day: string) {
  return (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7;
}
export function shortDay(day: string) {
  return day.slice(5).replace('-', '/');
}

export function keyboardDay(key: string, from: number, last: number, columnStep = 1, rowStep = 0) {
  switch (key) {
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'ArrowLeft':
      return Math.max(0, from - columnStep);
    case 'ArrowRight':
      return Math.min(last, from + columnStep);
    case 'ArrowUp':
      return rowStep ? Math.max(0, from - rowStep) : undefined;
    case 'ArrowDown':
      return rowStep ? Math.min(last, from + rowStep) : undefined;
    default:
      return undefined;
  }
}

export function compactNumber(value: number) {
  return value < 1000000
    ? number(value)
    : new Intl.NumberFormat(adminLang(), { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

const dayClock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export function reportStamp(value: string | Date) {
  const date = typeof value === 'string' ? parseDbTime(value) : value;
  return Number.isFinite(date.getTime()) ? dayClock.format(date) : '';
}

// Both halves end at the same server cutoff. For a 7-day view, e.g., the
// prior week is immediately before this week, not 90 days ago.
export function reportWindow(data: Pick<ContentReport, 'series' | 'previous'>, days: number) {
  const combined = [...data.previous, ...data.series];
  return { series: combined.slice(-days), previous: combined.slice(-2 * days, -days) };
}
export function dailyTotal(row: DayCounts, keys: readonly Metric[]) {
  return keys.reduce((sum, key) => sum + row[key], 0);
}
export function countAxis(peak: number) {
  if (peak <= 4) return Array.from({ length: Math.max(1, peak) + 1 }, (_, i) => i);
  const base = 10 ** Math.floor(Math.log10(peak / 4));
  const step =
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((v) => v * base).find((v) => Number.isInteger(v) && v * 4 >= peak) ??
    base * 10;
  return Array.from({ length: Math.ceil(peak / step) + 1 }, (_, i) => i * step);
}
