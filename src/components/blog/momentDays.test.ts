import { expect, it } from 'vite-plus/test';
import type { Thought } from '@/types/thought';
import { adjoiningTime, course } from '@/lib/evermeEnvironments/pond/motion';
import { momentDays } from './momentDays';

const sample = (id: number, created_at = '2026-11-30 16:00:00'): Thought => ({
  id,
  created_at,
  content: '',
  status: 'published',
  updated_at: null,
  edited: false,
  likes: 0,
  dislikes: 0,
  comment_count: 0,
  verb: null,
  category: null,
  tags: [],
  ref: null,
  ref_type: null,
  ref_url: null,
  ref_json: null,
});

it('keeps one-to-one correspondence across days, page boundaries and a large single day', () => {
  expect(momentDays([]).size).toBe(0);
  const entries = Array.from({ length: 101 }, (_, i) => sample(102 - i));
  const days = momentDays([...entries, sample(1, '2026-11-30 15:59:59')]);
  expect(days.size).toBe(102);
  expect(days.get(1)).toMatchObject({ day: '2026-11-30', ids: [1], start: 101 });
  const schools = Array.from(new Set(days.values())).slice(0, -1);
  expect(schools.every((s) => s.day === '2026-12-01' && s.entries.length >= 3 && s.entries.length <= 4)).toBe(true);
  expect(schools.flatMap((s) => s.ids)).toEqual(entries.map((x) => x.id));
  for (const [id, group] of days) expect(group.start + group.ids.indexOf(id)).toBe(102 - id);
});

it('keeps the selected swimmer at the same point and heading when opening a note or going back', () => {
  for (let count = 1; count <= 4; count++)
    for (let i = 0; i < count; i++) {
      const time = adjoiningTime(5, i, count, 0, 1);
      const a = course(5, i, count, 390, 320);
      const b = course(time, 0, 1, 390, 320);
      expect(a.x).toBeCloseTo(b.x);
      expect(a.y).toBeCloseTo(b.y);
      expect(a.angle).toBeCloseTo(b.angle);
      expect(adjoiningTime(time, 0, 1, i, count)).toBeCloseTo(5);
    }
});

it('keeps the moving links separated and inside narrow water even when four notes share a group', () => {
  for (const [width, height] of [
    [280, 202],
    [342, 216],
    [475, 492],
  ]) {
    for (let count = 1; count <= 4; count++) {
      let clearance = Infinity;
      let separation = Infinity;
      for (let frame = 0; frame < 240; frame++) {
        const points = Array.from({ length: count }, (_, idx) => {
          const item = course(frame / 3, idx, count, width, height);
          const x = item.x - 0.12 * item.length * Math.cos(item.angle);
          const y = item.y - 0.12 * item.length * Math.sin(item.angle);
          clearance = Math.min(clearance, x, y, width - x, height - y);
          return { x, y };
        });
        for (const [i, point] of points.entries()) {
          for (const other of points.slice(i + 1))
            separation = Math.min(separation, Math.hypot(point.x - other.x, point.y - other.y));
        }
      }
      expect(clearance).toBeGreaterThan(22);
      expect(separation).toBeGreaterThan(44);
    }
  }
});
