// SPDX-License-Identifier: AGPL-3.0-only
import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { MonthWindow } from '@/lib/sceneActivities';
import { articleCalendarDay } from '@/lib/serverDate';
import { thoughtLine } from '@/lib/thoughtRef';
import { openingLines } from '@/lib/landscapeCollection';
import { LocaleLink } from '@/i18n/locale-link';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Keep the selected calendar day when the reader returns from its source.
const datesRead = new Map<string, number>();

export function MonthTicket({ month }: { month: MonthWindow }) {
  const { t } = useTranslation();
  const stops = month.days.flatMap((n, i) => (n ? [i] : []));
  const [selected, setSelected] = useState(() => datesRead.get(month.month));
  const cursor = selected === undefined ? 0 : Math.max(0, stops.indexOf(selected));
  const setDay = (next: number) => {
    const day = stops.at(Math.max(0, Math.min(stops.length - 1, next)));
    if (day === undefined || day === stops[cursor]) return;
    datesRead.set(month.month, day);
    setSelected(day);
  };
  // Keep the horizontal position proportional to calendar days. Blank days
  // lead to the nearest record. Keyboard steps move between real dates.
  const scrub = (number: number) => {
    let best = 0;
    for (const [i, day] of stops.entries()) {
      if (Math.abs(day - number) < Math.abs(stops[best] - number)) best = i;
    }
    setDay(best);
  };
  const step = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.metaKey || e.altKey || e.ctrlKey) return;
    const positions: Record<string, number> = {
      Home: 0,
      End: stops.length - 1,
      ArrowUp: cursor + 1,
      ArrowRight: cursor + 1,
      ArrowDown: cursor - 1,
      ArrowLeft: cursor - 1,
      PageUp: cursor + 3,
      PageDown: cursor - 3,
    };
    if (!Object.hasOwn(positions, e.key)) return;
    e.preventDefault();
    setDay(positions[e.key]);
  };
  const focus = stops[cursor] ?? -1;
  const peak = Math.max(1, ...month.days);
  const dates = month.days.map((count, i) => ({ date: month.month + '-' + (i + 1), count }));
  if (focus < 0) return null;
  const picked = month.rows.filter((row) => Number(articleCalendarDay(row.created_at).slice(8)) === focus + 1);
  const current = t('worlds.voyage.daily', { day: focus + 1, amount: picked.length });
  return (
    <section className="train-pass">
      <div className="train-dates">
        {dates.map(({ date, count: n }, i) => (
          <i
            key={date}
            aria-hidden
            data-day={n > 0 || undefined}
            data-lit={focus === i || undefined}
            style={{ height: (n ? Math.round(9 + 33 * Math.sqrt(n / peak)) : 3) + 'px', animationDelay: i * 14 + 'ms' }}
          />
        ))}
        {stops.length > 1 && (
          <input
            className="train-scrub"
            type="range"
            min={1}
            max={month.days.length}
            value={focus + 1}
            aria-label={t('worlds.voyage.chooseDay')}
            aria-valuetext={current}
            onKeyDown={step}
            onChange={(e) => scrub(e.currentTarget.valueAsNumber - 1)}
          />
        )}
      </div>
      <div className="train-span">
        <span>01</span>
        <small>{t(stops.length > 1 ? 'worlds.voyage.scrubDay' : 'worlds.voyage.trainDate')}</small>
        <span>{month.days.length}</span>
      </div>
      <div className="train-day">
        {stops.length > 1 && (
          <button type="button" aria-label={t('worlds.previous')} disabled={!cursor} onClick={() => setDay(cursor - 1)}>
            <ChevronLeft size={16} />
          </button>
        )}
        <span aria-live="polite">{current}</span>
        {stops.length > 1 && (
          <button
            type="button"
            aria-label={t('worlds.next')}
            disabled={cursor >= stops.length - 1}
            onClick={() => setDay(cursor + 1)}
          >
            <ChevronRight size={16} />
          </button>
        )}
      </div>
      {picked.length > 0 && (
        <nav className="train-pieces">
          {picked.map((row) => (
            <LocaleLink
              key={row.id}
              state={{ fromScenery: true }}
              to={'/thinking/' + row.id + '?via=coast&fromLook=look-sea-rail'}
            >
              <span>{openingLines(thoughtLine(row)) || t('siteNav.moments')}</span>
              <ChevronRight size={15} />
            </LocaleLink>
          ))}
        </nav>
      )}
    </section>
  );
}
