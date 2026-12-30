// SPDX-License-Identifier: AGPL-3.0-only
import type { ThoughtMonth, ThoughtOut } from '@everme/api-types';
import { articleCalendarDay } from './serverDate';
import { openingLines } from './landscapeCollection';
import { thoughtCard, thoughtLine } from './thoughtRef';

/** A feed has no separate title. A standalone address is a poor
 * invitation to a story. Keep the published row unchanged for reading. */
export function activityHeading(note: ThoughtOut, date: string, contact: string) {
  const text = note.content
    .trim()
    .replace(/^(?:https?:\/\/|x\.com\/)\S+\s*/gm, '')
    .trim();
  const first = openingLines(text || thoughtLine(note));
  const email = /^(?:mailto:)?[^\s@]+@[^\s@]+\.[^\s@]+$/i.test(first);
  const title = email ? contact + ' · ' + date : first || date;
  return { title, summary: text || title, label: date };
}

// A category, a tag or a name in the body is not evidence that the author
// read a book, played a game, followed someone, or listened to a recording.
export function activityRooms(rows: readonly ThoughtOut[]) {
  const notes: ThoughtOut[] = [],
    published: ThoughtOut[] = [],
    listening: ThoughtOut[] = [],
    pages: ThoughtOut[] = [],
    leisure: ThoughtOut[] = [];
  const unique = new Map<number, ThoughtOut>();
  for (const row of rows) {
    if (unique.has(row.id)) continue;
    unique.set(row.id, row);
    const attached = thoughtCard(row);
    if (row.verb === 'listened' || attached?.kind === 'track' || attached?.kind === 'playlist') listening.push(row);
    else if (row.verb === 'read' || attached?.kind === 'book') pages.push(row);
    else if (row.verb === 'played' || row.verb === 'watched' || attached?.type === 'media') leisure.push(row);
    else if (row.verb === 'shared' || attached?.type === 'link') published.push(row);
    else notes.push(row);
  }
  // The ink page follows one fresh, independent line, then any reading the
  // author has identified. It never repeats that line in the meadow.
  const first = notes.shift();
  if (first) pages.unshift(first);
  return { notes, published, listening, pages, leisure, all: Array.from(unique.values()) };
}

export interface MonthWindow {
  month: string;
  count: number;
  days: number[];
  rows: ThoughtOut[];
}

/** Windows are a monthly view over the journal, not new records. The source
 * supplies both month and count. Only complete months receive a day chart. */
export function monthWindows(months: readonly ThoughtMonth[], rows: readonly ThoughtOut[]): MonthWindow[] {
  const groups = new Map<string, MonthWindow>();
  for (const row of rows) {
    const date = articleCalendarDay(row.created_at);
    const month = date.slice(0, 7);
    if (!/^\d{4}-(0[1-9]|1[012])$/.test(month)) continue;
    let bucket = groups.get(month);
    if (!bucket) {
      const days = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
      bucket = { month, count: 0, days: Array<number>(days).fill(0), rows: [] };
      groups.set(month, bucket);
    }
    const day = Number(date.slice(8, 10));
    if (day >= 1 && day <= bucket.days.length && Number.isInteger(day)) {
      bucket.rows.push(row);
      bucket.days[day - 1]++;
      bucket.count++;
    }
  }
  return months.flatMap(({ month, count }) => {
    const group = groups.get(month);
    if (!group || !count) return [];
    return [{ ...group, count, days: group.count === count ? group.days : [] }];
  });
}
