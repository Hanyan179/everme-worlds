// SPDX-License-Identifier: AGPL-3.0-only
import type { ClockMark } from '@/lib/chronology';
import type { CollectionEdition } from '@/lib/worlds';

interface Binding {
  marks: ClockMark[];
  choose: (i: number) => void;
  hit?: (x: number, y: number) => number | undefined;
  project?: (x: number, y: number, opacity: number) => void;
}
let lens: Binding | undefined;
// A place in the journal belongs to this tab and this edition. Never
// store content, an owner reference or a private date in browser history.
const periods = new Map<CollectionEdition, string>();
const bookmarks = new Map<CollectionEdition, { date: string; entry: string }>();
export const periodFor = (edition: CollectionEdition) => periods.get(edition);
export function rememberPeriod(edition: CollectionEdition, date: string) {
  periods.set(edition, date);
  if (bookmarks.get(edition)?.date !== date) bookmarks.delete(edition);
}
export function rememberMoment(edition: CollectionEdition, date: string, entry: string) {
  rememberPeriod(edition, date);
  bookmarks.set(edition, { date, entry });
}
export function momentFor(edition: CollectionEdition, date: string) {
  const mark = bookmarks.get(edition);
  return mark?.date === date ? mark.entry : undefined;
}
// Only a non-sensitive intent travels in the URL. The selected day
// stays in this tab, in the same bookmark as the ring and the replay.
export const reviewKey = (day: string) => 'review/' + day;
export function rememberReview(day: string) {
  rememberMoment('private', day.slice(0, 7), reviewKey(day));
}
export function reviewDay() {
  const pick = bookmarks.get('private');
  if (!pick || !/^review\/\d{4}-\d{2}-\d{2}$/.test(pick.entry)) return;
  const day = pick.entry.slice(7);
  return day.startsWith(pick.date + '-') ? day : undefined;
}
export function clearPrivatePeriod() {
  periods.delete('private');
  bookmarks.delete('private');
}
export function bindClock(marks: ClockMark[], choose: Binding['choose'], project?: Binding['project']) {
  const binding = { marks, choose, project };
  lens = binding;
  return () => {
    if (lens === binding) lens = undefined;
  };
}
export const readClock = () => lens;

// Only a normalized reading position reaches the accretion disc.
let reading: { fraction: number } | undefined;
export function frameRecollection(index: number, total: number) {
  const page = { fraction: total < 2 ? 0.5 : index / (total - 1) };
  reading = page;
  return () => {
    if (reading === page) reading = undefined;
  };
}
export const recollection = () => reading?.fraction;
