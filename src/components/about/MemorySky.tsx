import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { journalDate, type HomeJourney } from '@/lib/homeJourney';
import { skyFrame, skyLayout, type SkyBridge } from '@/lib/memorySky';
import './MemorySky.css';

const frame = () => skyFrame(document.documentElement.clientWidth, innerHeight);
function resized(listener: () => void) {
  window.addEventListener('resize', listener);
  return () => window.removeEventListener('resize', listener);
}

export function MemorySky({
  entries,
  bridge,
  onRead,
  label,
  returnIndex,
}: {
  entries: HomeJourney['entries'];
  bridge: SkyBridge;
  onRead: (index: number) => void;
  label: string;
  returnIndex: number;
}) {
  const { t, i18n } = useTranslation();
  const [cursor, setCursor] = useState(0);
  const current = useSyncExternalStore(resized, frame, () => 'wide' as const);
  const { groups, page, marks, start, end } = useMemo(
    () => skyLayout(entries.length, cursor, current),
    [entries.length, cursor, current],
  );
  const buttonsRef = useRef(new Map<number, HTMLButtonElement>());
  const chartRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    bridge.marks = marks;
    bridge.total = entries.length;
    bridge.hot = -1;
    bridge.move = (index, x, y) => {
      const el = buttonsRef.current.get(index);
      if (el) el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) translate(-50%,-50%)';
    };
    return () => {
      bridge.marks = [];
      bridge.hot = -1;
      bridge.move = undefined;
    };
  }, [bridge, marks, entries.length]);
  const choose = (i: number) => setCursor(groups.at((i + groups.length) % groups.length)?.start ?? 0);
  const change = (by: number) => {
    const node = chartRef.current;
    const focus = node?.querySelector<HTMLButtonElement>('.memory-star:focus');
    choose(page + by);
    if (focus)
      requestAnimationFrame(() =>
        node?.querySelector<HTMLButtonElement>('.memory-star')?.focus({ preventScroll: true }),
      );
  };
  if (!entries.length) return null;
  return (
    <nav
      ref={chartRef}
      className="memory-sky"
      aria-label={label}
      data-layout={current}
      data-pair={entries.length <= 2 || undefined}
    >
      {marks.map(({ index, x, y }, slot) => {
        const above = (marks[slot - 1]?.y ?? 1) > y && (marks[slot + 1]?.y ?? 1) > y && marks.length > 1;
        const entry = entries[index];
        const title = entry.title || entry.subtitle;
        const date = entries.length <= 2 ? journalDate(entry.year, i18n.resolvedLanguage ?? 'zh-CN') : entry.year;
        return (
          <button
            key={index}
            type="button"
            className="memory-star"
            data-star-index={index}
            data-above={above || undefined}
            aria-label={date + ' ' + title}
            data-returned={returnIndex === index || undefined}
            style={{ left: x * 100 + '%', top: y * 100 + '%' }}
            ref={(el) => {
              if (el) buttonsRef.current.set(index, el);
              else buttonsRef.current.delete(index);
            }}
            onMouseEnter={() => {
              bridge.hot = index;
            }}
            onMouseLeave={() => {
              bridge.hot = -1;
            }}
            onFocus={() => {
              bridge.hot = index;
            }}
            onBlur={() => {
              bridge.hot = -1;
            }}
            onKeyDown={(e) => {
              if (e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey) return;
              if (groups.length > 1 && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
                e.preventDefault();
                change(e.key === 'ArrowRight' ? 1 : -1);
              }
            }}
            onClick={() => {
              setCursor(index);
              onRead(index);
            }}
          >
            <i aria-hidden />
            <span>{date}</span>
            {title && (
              <small aria-hidden data-edge={x < 0.3 ? 'left' : x > 0.76 ? 'right' : 'center'}>
                {title}
              </small>
            )}
          </button>
        );
      })}
      {groups.length > 1 && (
        <div className="memory-range">
          <button type="button" aria-label={t('worlds.studio.previousGroup')} onClick={() => change(-1)}>
            <ChevronLeft size={16} />
          </button>
          <span aria-live="polite">
            {start + 1}–{end} / {entries.length}
          </span>
          {groups.length > 4 && (
            <input
              type="range"
              aria-label={label}
              aria-valuetext={start + 1 + '–' + end + ' / ' + entries.length}
              min={1}
              max={groups.length}
              value={page + 1}
              onChange={(e) => choose(Number(e.currentTarget.value) - 1)}
            />
          )}
          <button type="button" aria-label={t('worlds.studio.nextGroup')} onClick={() => change(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
      )}
    </nav>
  );
}
