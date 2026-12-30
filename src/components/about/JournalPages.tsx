// SPDX-License-Identifier: AGPL-3.0-only
import { ChevronLeft, ChevronRight, ChevronsUpDown } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { HomeJourney } from '@/lib/homeJourney';

export function JournalPages({
  entries,
  index,
  turn,
  label,
}: {
  entries: HomeJourney['entries'];
  index: number;
  turn: (index: number) => void;
  label: string;
}) {
  const { t } = useTranslation();
  if (entries.length <= 1) return null;
  const step = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    // The last turn must not drop keyboard focus into the room below it.
    const target =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? entries.length - 1
          : event.key === 'ArrowLeft'
            ? index - 1
            : event.key === 'ArrowRight'
              ? index + 1
              : undefined;
    if (target === undefined) return;
    event.preventDefault();
    if (target >= 0 && target < entries.length) turn(target);
  };
  return (
    <nav className="journal-pages" aria-label={label}>
      <button
        onKeyDown={step}
        aria-disabled={index === 0}
        type="button"
        onClick={() => {
          if (index > 0) turn(index - 1);
        }}
        aria-label={t('worlds.voyage.previousStop')}
      >
        <ChevronLeft size={17} />
      </button>
      <label>
        <span>
          {String(index + 1).padStart(2, '0')} <i>/</i> {String(entries.length).padStart(2, '0')}
        </span>
        <ChevronsUpDown size={13} aria-hidden />
        <select value={index} aria-label={label} onChange={(event) => turn(Number(event.currentTarget.value))}>
          {entries.map(({ year, title, subtitle }, i) => (
            <option key={year + '-' + title + '-' + subtitle} value={i}>
              {year} · {title || subtitle}
            </option>
          ))}
        </select>
      </label>
      <button
        onKeyDown={step}
        aria-disabled={index + 1 === entries.length}
        type="button"
        onClick={() => {
          if (index + 1 < entries.length) turn(index + 1);
        }}
        aria-label={t('worlds.voyage.nextStop')}
      >
        <ChevronRight size={17} />
      </button>
    </nav>
  );
}
