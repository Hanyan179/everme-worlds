import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { LocaleLink } from '@/i18n/locale-link';
import { mountPond } from '@/lib/evermeEnvironments/pond/motion';
import { thoughtLine } from '@/lib/thoughtRef';
import type { Thought } from '@/types/thought';
import { momentDays } from './momentDays';

interface Props {
  thoughts: readonly Thought[];
  total: number;
  list?: RefObject<HTMLDivElement | null>;
}

const none: readonly number[] = [];

/** Follow the reading line, without rerendering the whole list as the pointer passes a note. */
function useReadingLine(list: Props['list'], thoughts: Props['thoughts']) {
  const [position, setPosition] = useState<number>();
  useEffect(() => {
    const root = list?.current;
    if (!root) return;
    const entries = root.querySelectorAll<HTMLElement>('li[data-moment]');
    if (!entries.length) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      // Rows stay in publication order, so ten thousand notes still take at most fourteen probes.
      const line =
        window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2 ? innerHeight : innerHeight * 0.39;
      const stream = root.querySelector<HTMLElement>('.mo-list');
      if (stream) {
        const bounds = stream.getBoundingClientRect();
        const progress = Math.max(0.025, Math.min(1, (line - bounds.top) / Math.max(1, bounds.height)));
        stream.style.setProperty('--stream-p', progress.toFixed(3));
      }
      let low = 0,
        high = entries.length;
      while (low + 1 < high) {
        const mid = Math.floor((low + high) / 2);
        if (entries[mid].getBoundingClientRect().top <= line) low = mid;
        else high = mid;
      }
      setPosition(Number(entries[low].dataset.moment));
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const seek = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest<HTMLElement>('li[data-moment]');
      if (row) setPosition(Number(row.dataset.moment));
    };
    const observer = new ResizeObserver(queue);
    observer.observe(root);
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    root.addEventListener('focusin', seek);
    root.addEventListener('mousemove', seek);
    queue();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
      root.removeEventListener('focusin', seek);
      root.removeEventListener('mousemove', seek);
      observer.disconnect();
    };
  }, [list, thoughts]);
  return position;
}

export function MomentPool({ thoughts, total, list }: Props) {
  const { t } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const runtimeRef = useRef<ReturnType<typeof mountPond>>(undefined);
  const [pointed, setPointed] = useState<number>();
  const schools = useMemo(() => momentDays(thoughts), [thoughts]);
  const reading = useReadingLine(list, thoughts);
  const first = thoughts.at(0)?.id;
  const current = reading !== undefined && schools.has(reading) ? reading : first;
  const group = current === undefined ? undefined : schools.get(current);
  const selected =
    group?.entries.find((entry) => entry.id === pointed) ?? group?.entries.find((entry) => entry.id === current);
  const id = selected?.id;
  const month = Number(group?.day.slice(5, 7)) || 0;
  const ordinal = group && id !== undefined ? group.start + group.ids.indexOf(id) + 1 : 0;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const runtime = mountPond(canvas);
    runtimeRef.current = runtime;
    if (runtime) canvas.parentElement?.setAttribute('data-live', '');
    return () => {
      runtime?.dispose();
      runtimeRef.current = undefined;
      canvas.parentElement?.removeAttribute('data-live');
    };
  }, []);
  useLayoutEffect(() => {
    runtimeRef.current?.update(group?.ids ?? none, id, month);
    if (id === undefined) return;
    const item = list?.current?.querySelector<HTMLElement>(`li[data-moment="${id}"]`);
    if (item) item.dataset.lit = '';
    return () => item?.removeAttribute('data-lit');
  }, [group, id, month, list]);

  return (
    <aside className="mo-pool" aria-label={t('thinking.pond')} data-count={group?.entries.length ?? 0}>
      <div className="mo-water">
        <canvas ref={canvasRef} aria-hidden />
        {list &&
          group?.entries.map((item) => (
            <LocaleLink
              key={item.id}
              to={`/thinking/${item.id}`}
              state={{ fromMoments: true }}
              preload={false}
              className="mo-swimmer"
              data-koi={item.id}
              aria-label={thoughtLine(item).slice(0, 82) || t('thinking.noteType')}
              onMouseEnter={() => setPointed(item.id)}
              onMouseLeave={() => setPointed(undefined)}
              onFocus={() => setPointed(item.id)}
              onBlur={() => setPointed(undefined)}
            />
          ))}
      </div>
      {selected && group && (
        <div className="mo-reflection">
          <div className="mo-day">
            <time dateTime={group.day}>{group.day.replaceAll('-', '.')}</time>
            <span aria-hidden />
            {list && (
              <span>
                {String(ordinal).padStart(2, '0')} / {String(total).padStart(2, '0')}
              </span>
            )}
          </div>
          {list && (
            <LocaleLink
              key={selected.id}
              to={`/thinking/${selected.id}`}
              state={{ fromMoments: true }}
              className="mo-current"
            >
              <span>{thoughtLine(selected) || t('thinking.noteType')}</span>
              <ArrowUpRight size={15} aria-hidden />
            </LocaleLink>
          )}
        </div>
      )}
    </aside>
  );
}
