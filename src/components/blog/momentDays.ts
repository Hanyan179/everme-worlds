import { articleCalendarDay } from '@/lib/serverDate';
import { readingGroups } from '@/scenes/reading';
import type { Thought } from '@/types/thought';

export interface School {
  day: string;
  entries: readonly Thought[];
  ids: readonly number[];
  start: number;
}

/** Same calendar as the publication index. Preserve the order of posts that share a timestamp. */
export function momentDays(thoughts: readonly Thought[]) {
  const byId = new Map<number, School>();
  const days = new Map<string, Thought[]>();
  let offset = 0;
  for (const thought of thoughts) {
    const day = articleCalendarDay(thought.created_at);
    const rows = days.get(day);
    if (rows) rows.push(thought);
    else days.set(day, [thought]);
  }
  for (const [day, rows] of days) {
    for (const { start, end } of readingGroups(rows.length, 4)) {
      const entries = rows.slice(start, end);
      const school = { day, entries, ids: entries.map((item) => item.id), start: offset + start };
      for (const entry of entries) byId.set(entry.id, school);
    }
    offset += rows.length;
  }
  return byId;
}
