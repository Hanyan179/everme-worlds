import type { SkyBridge } from './memorySky';

// Mirrors the reading layout in AboutFall.css, including a tablet held upright.
export const portraitHome = (width: number, height: number) => width < 600 || width * 10 <= height * 11;

/** Positions on the home journey are tied to reading landmarks, independent of the length of the text. */
export interface HomeReadingStop {
  at: number;
  progress: number;
  name: string;
  entry?: number;
}

export interface JournalTurn {
  from: number;
  to: number;
  started: number;
}
export interface HomeJourney {
  pageTurn?: JournalTurn;
  progress: number;
  stop: HomeReadingStop;
  author: string;
  personal: boolean;
  sky?: SkyBridge;
  entries: readonly { year: string; title: string; subtitle: string; body: string }[];
  desk: {
    locale: string;
    bearing?: { current: number };
    deskLight?: { current: number };
    seated?: boolean;
    stand?: () => void;
    aboutLabel: string;
    chronicleLabel: string;
    currentTitle: string;
    currentBody: string;
    gallery?: { label: string; total: number; titles: string[]; print?: HTMLImageElement };
  };
}

export function readHomeScroll(stops: readonly HomeReadingStop[], scroll: number) {
  if (!stops.length) return undefined;
  if (scroll <= stops[0].at) return { progress: stops[0].progress, stop: stops[0] };
  // Late font metrics can move the bottom by one CSS pixel after a fragment has settled.
  // Do not snap the reader back into the garden when the sky was already in view.
  const last = stops[stops.length - 1];
  if (last.name === 'outlook' && scroll >= last.at - 1) return { progress: last.progress, stop: last };
  let nextIndex = stops.findIndex((stop) => stop.at > scroll);
  if (nextIndex < 0) nextIndex = stops.length;
  const before = stops[Math.max(0, nextIndex - 1)];
  const after = stops[Math.min(nextIndex, stops.length - 1)];
  const t = Math.max(0, Math.min(1, (scroll - before.at) / Math.max(1, after.at - before.at)));
  return { progress: before.progress + (after.progress - before.progress) * t, stop: before };
}

/** After a change in viewport width, follow the reader between the same
 * two landmarks. A URL bookmark may be several rooms behind them. */
export function reflowHomeScroll(
  before: readonly HomeReadingStop[],
  after: readonly HomeReadingStop[],
  scroll: number,
) {
  const reading = readHomeScroll(before, scroll);
  if (!reading || scroll <= 0 || scroll > before[before.length - 1].at + 1) return;
  // The workbench can have a second stop at the same camera position
  // when its description is expanded. Keep the offset within that text.
  const match = (i: number) => {
    const here = before[i];
    const same = (stop: HomeReadingStop) => stop.name === here.name && stop.entry === here.entry;
    const matches = after.filter(same);
    return matches.at(i > 0 && same(before[i - 1]) ? -1 : 0);
  };
  const index = before.indexOf(reading.stop);
  const next = before.at(index + 1);
  const start = match(index);
  if (!start || !next) return start?.at;
  const finish = match(index + 1);
  if (!finish) return;
  const fraction = (scroll - reading.stop.at) / Math.max(1, next.at - reading.stop.at);
  return Math.round(start.at + (finish.at - start.at) * fraction);
}

/** A month stays a month. Keep ranges and the author's free-form
 * chapter headings intact, including dates the calendar cannot parse. */
export function journalDate(value: string, locale: string) {
  const match = /^([1-9]\d{3})-(\d\d)(?:-(\d\d))?$/.exec(value);
  if (!match) return value.replace(/^(\d{4})-(\d{4})$/, '$1 – $2');
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match.at(3) ?? 1)];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return value;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: match[3] ? 'numeric' : undefined,
    timeZone: 'UTC',
  }).format(date);
}
