import { describe, expect, it } from 'vite-plus/test';
import { countAxis, keyboardDay, reportWindow, weekday } from './reportMetrics';

const rows = Array.from({ length: 180 }, (_, i) => ({
  day: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10),
  documents: i,
  thoughts: 0,
  comments: 0,
  reactions: 0,
}));
const report = { previous: rows.slice(0, 90), series: rows.slice(90) };

describe('Content report calendar', () => {
  it.each([7, 30, 90])('compares adjacent %i day ranges ending on the server day', (days) => {
    const { series, previous } = reportWindow(report, days);
    expect(series).toEqual(rows.slice(180 - days));
    expect(previous).toEqual(rows.slice(180 - days * 2, 180 - days));
  });
  it('keeps leap days and moves by day or week in each orientation', () => {
    expect(weekday('2024-02-29')).toBe(3);
    expect(weekday('2024-03-03')).toBe(6);
    expect(keyboardDay('ArrowDown', 1, 29, 1, 7)).toBe(8);
    expect(keyboardDay('ArrowLeft', 88, 89, 7, 1)).toBe(81);
    expect(keyboardDay('End', 3, 29)).toBe(29);
    expect(keyboardDay('ArrowLeft', 0, 29)).toBe(0);
    expect(keyboardDay('Enter', 2, 29)).toBeUndefined();
  });
  it('keeps count axes integral and covers a one-day import spike', () => {
    for (const peak of [0, 1, 2, 4, 5, 17, 125, 7928, 9999999]) {
      const marks = countAxis(peak);
      expect(marks[0]).toBe(0);
      expect(marks.at(-1)).toBeGreaterThanOrEqual(peak);
      expect(marks.length).toBeLessThanOrEqual(5);
      expect(marks.every((v, i) => Number.isInteger(v) && (!i || v > marks[i - 1]))).toBe(true);
    }
  });
});
