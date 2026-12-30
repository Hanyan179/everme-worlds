// SPDX-License-Identifier: AGPL-3.0-only
import { expect, it } from 'vite-plus/test';
import { groupPeriods, monthPositions, datedAt, type DatedMoment } from './chronology';
import {
  rememberPeriod,
  rememberMoment,
  momentFor,
  clearPrivatePeriod,
  periodFor,
  rememberReview,
  reviewDay,
} from '@/store/timeLens';

const row = (key: string, date: string, work?: string): DatedMoment => ({
  key,
  date,
  kind: work ? 'work' : 'thought',
  title: 'Source title',
  text: 'Source body',
  work,
});

it('keeps precision, ignores absent or impossible dates and follows the publication calendar', () => {
  expect(datedAt('2024-02-29')).toBe('2024-02-29');
  expect(datedAt('2024-02-29 16:00:00')).toBe('2024-03-01');
  expect(datedAt('2021')).toBe('2021');
  expect(datedAt('2021-02')).toBe('2021-02');
  for (const bad of ['', '2023-02-29', '2023-02-29T17:05:00Z', '2023-22', 'NOW', '2014-2019'])
    expect(datedAt(bad)).toBe('');
  const rows = groupPeriods([row('b', '2021-02'), row('a', '2021')]);
  expect(monthPositions(rows, 1).map((p) => [p.days, p.active])).toEqual([
    [[], false],
    [[], true],
  ]);
});

it('counts an overlapping month feed once and never draws events for unloaded rows', () => {
  const item = row('postcard/7', '2024-12-29');
  const groups = groupPeriods(
    [item, row('postcard/2', '2024-12-31'), item, row('work/7', '2024-12', 'A')],
    [
      { month: '2024-12', count: 145 },
      { month: '2024-06', count: 1 },
    ],
  );
  expect(groups.map((g) => [g.total, g.rows.length])).toEqual([
    [146, 3],
    [1, 0],
  ]);
  const marks = monthPositions(groups, 0);
  expect(marks[0].days).toHaveLength(2);
  expect(marks[1].days).toEqual([]);
  expect(JSON.stringify(marks)).not.toMatch(/Source|2024|postcard/);
});

it('follows an identified work through the visible years, separating coincident titles', () => {
  const entries = [
    row('A/1', '2026-07', 'A'),
    row('A/2', '2025-04', 'A'),
    row('B/1', '2025-03', 'B'),
    row('A/3', '2025-02', 'A'),
    row('A/4', '2021', 'A'),
  ];
  const marks = monthPositions(groupPeriods(entries), 1);
  expect(marks.map((m) => m.links)).toEqual([[], [0], [], [1], [3]]);
  const many = groupPeriods(Array.from({ length: 25 }, (_, i) => row('src' + i, String(1999 + i))));
  const last = monthPositions(many, 24);
  expect(last.filter((m) => m.active).map((m) => m.index)).toEqual([24]);
  expect(last).toHaveLength(4);
});

it('does not carry a private selection to the guest view or a different month', () => {
  rememberMoment('private', '2025-05', 'A');
  rememberPeriod('public', '2025-05');
  expect(momentFor('public', '2025-05')).toBeUndefined();
  expect(momentFor('private', '2025-05')).toBe('A');
  rememberPeriod('private', '2025-03');
  expect(momentFor('private', '2025-05')).toBeUndefined();
  clearPrivatePeriod();
  expect(periodFor('private')).toBeUndefined();
});

it('keeps the selected day in this session and out of the public calendar', () => {
  rememberReview('2025-08-12');
  rememberPeriod('public', '2025-08');
  expect(reviewDay()).toBe('2025-08-12');
  expect(momentFor('public', '2025-08')).toBeUndefined();
  rememberPeriod('private', '2025-09');
  expect(reviewDay()).toBeUndefined();
  rememberReview('2025-08-19');
  clearPrivatePeriod();
  expect(reviewDay()).toBeUndefined();
});
