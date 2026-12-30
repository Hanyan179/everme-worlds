// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, GalleryHorizontalEnd, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { journalDate, type HomeJourney } from '@/lib/homeJourney';
import { openChronicle } from '@/lib/chronicleCoast';
import { trackDeskObject } from '@/store/arrivalLens';
import './ChronicleFolio.css';

// The order and dates are the author's. A distance along the viaduct is
// a page number, never an inferred age or a gap filled by invented dates.
export function ChronicleFolio({
  entries,
  current,
  turn,
}: {
  entries: HomeJourney['entries'];
  current: number;
  turn: (index: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const miniatureRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (miniatureRef.current) return trackDeskObject('foldout', miniatureRef.current);
  }, []);
  const [abridged, setAbridged] = useState(false);
  useEffect(() => {
    const story = openerRef.current?.closest('[data-journal]')?.querySelector('.ev-about-step-body');
    if (!story) return;
    const check = () =>
      setAbridged(Array.from(story.children).some((line) => line.scrollHeight > line.clientHeight + 2));
    const size = new ResizeObserver(check);
    size.observe(story);
    return () => size.disconnect();
  }, [entries, current]);
  const artRef = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const directorRef = useRef<ReturnType<typeof openChronicle> | undefined>(undefined);
  const lightRef = useRef(0);
  const recordRef = useRef<HTMLElement>(null);
  const heldRef = useRef<number | null>(null);
  const last = Math.max(entries.length - 1, 0);
  const index = Math.max(0, Math.min(last, Math.round(cursor)));
  const active = entries.at(index);
  const position = last ? Math.min(last, cursor) / last : 0.37;
  useEffect(() => {
    lightRef.current = position;
    directorRef.current?.refresh();
  }, [position]);
  useEffect(() => {
    const canvas = artRef.current;
    if (!canvas || !open) return;
    directorRef.current = openChronicle(canvas, () => lightRef.current);
    return () => {
      directorRef.current?.dispose();
      directorRef.current = undefined;
      canvas.width = canvas.height = 1;
    };
  }, [open]);
  useEffect(() => {
    if (recordRef.current) recordRef.current.scrollTop = 0;
  }, [index]);
  function change(to: number) {
    setCursor(Math.max(0, Math.min(last, to)));
  }
  function keyboard(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.target instanceof HTMLSelectElement) return;
    if (event.key === 'ArrowRight') change(index + 1);
    else if (event.key === 'ArrowLeft') change(index - 1);
    else if (event.key === 'Home') change(0);
    else if (event.key === 'End') change(last);
    else return;
    event.preventDefault();
  }
  if (!active) return null;
  const label = t(last ? 'worlds.voyage.chronicle' : 'worlds.voyage.keepsake');
  const unfold = (button: HTMLButtonElement) => {
    const page = miniatureRef.current;
    const paper = page && !page.hidden && page.offsetWidth ? page : button;
    const box = paper.getBoundingClientRect();
    const panel = dialogRef.current;
    if (!panel) return;
    panel.style.setProperty('--paper-x', (box.left + box.width / 2 - innerWidth / 2).toFixed(1) + 'px');
    panel.style.setProperty('--paper-y', (box.top + box.height / 2 - innerHeight / 2).toFixed(1) + 'px');
    setCursor(current);
    setOpen(true);
    panel.showModal();
  };
  const page = (n: number) => String(n + 1).padStart(2, '0');
  return (
    <>
      <button
        type="button"
        ref={miniatureRef}
        hidden
        className="paper-miniature"
        aria-haspopup="dialog"
        aria-label={label}
        onClick={(event) => unfold(event.currentTarget)}
      >
        <span>{label}</span>
      </button>
      <button
        type="button"
        ref={openerRef}
        className="unfold-time"
        aria-haspopup="dialog"
        onClick={(event) => unfold(event.currentTarget)}
      >
        <GalleryHorizontalEnd size={16} aria-hidden />
        {abridged ? t('worlds.voyage.readPage') : label}
      </button>
      <dialog
        ref={dialogRef}
        aria-label={label}
        className="folio"
        onClose={(event) => {
          // Keep the moving paper in the fold until the dialog leaves the
          // top layer. A quick reopening still owns the same canvas.
          const sheet = event.currentTarget;
          const exit = typeof sheet.getAnimations === 'function' ? sheet.getAnimations() : [];
          if (!exit.length) setOpen(false);
          else
            void Promise.allSettled(exit.map((a) => a.finished)).then(() => {
              if (sheet.isConnected && !sheet.open) setOpen(false);
            });
        }}
        onKeyDown={keyboard}
        onPointerDown={(event) => {
          if (event.target !== event.currentTarget) return;
          const b = event.currentTarget.getBoundingClientRect();
          if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom)
            dialogRef.current?.close();
        }}
      >
        <div className="folio-paper">
          <canvas
            className="folio-view"
            data-travel={!!last}
            ref={artRef}
            aria-hidden
            onPointerDown={(event) => {
              if (!event.isPrimary || event.button !== 0 || !last) return;
              const b = event.currentTarget.getBoundingClientRect();
              heldRef.current = (event.clientX - b.left) / b.width - position * 0.65;
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              if (heldRef.current === null || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const b = event.currentTarget.getBoundingClientRect();
              change((last * ((event.clientX - b.left) / b.width - heldRef.current)) / 0.65);
            }}
            onLostPointerCapture={() => {
              heldRef.current = null;
              change(index);
            }}
          />
          <button
            type="button"
            className="fold-close"
            aria-label={t('worlds.walk.close')}
            onClick={() => dialogRef.current?.close()}
          >
            <X size={19} aria-hidden />
          </button>
          <div className="folio-contents">
            <div className="fold-dates">
              <span>{journalDate(active.year, i18n.resolvedLanguage ?? 'zh-CN')}</span>
              {last > 0 && (
                <label>
                  <span>
                    {page(index)} / {page(last)}
                    <ChevronRight aria-hidden size={13} />
                  </span>
                  <select value={index} aria-label={label} onChange={(event) => change(Number(event.target.value))}>
                    {entries.map((row, i) => (
                      <option value={i} key={row.year + '-' + row.title + '-' + row.subtitle}>
                        {row.year}　{row.title || row.subtitle}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            {last > 0 && (
              <div className="folio-ruler">
                <input
                  type="range"
                  aria-label={label}
                  aria-valuetext={active.year + ' ' + active.title}
                  min={0}
                  max={last}
                  step="any"
                  value={Math.min(cursor, last)}
                  onChange={(event) => change(event.target.valueAsNumber)}
                  onPointerUp={() => change(index)}
                  onBlur={() => change(index)}
                />
                <div aria-hidden>
                  <span>{entries[0].year}</span>
                  {last > 4 && <span>{entries[Math.floor(last / 2)].year}</span>}
                  <span>{entries[last].year}</span>
                </div>
              </div>
            )}
            <section
              aria-live="polite"
              className="folio-record"
              ref={recordRef}
              // Give keyboard readers the same scrollable paper as touch readers.
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
              aria-label={active.title || active.year}
            >
              <article key={index}>
                {active.title && <h2>{active.title}</h2>}
                {active.subtitle && <small>{active.subtitle}</small>}
                {active.body && <p>{active.body}</p>}
              </article>
            </section>
            <footer>
              {last > 0 && (
                <nav aria-label={label}>
                  <button
                    type="button"
                    disabled={!index}
                    onClick={() => change(index - 1)}
                    aria-label={t('worlds.voyage.previousStop')}
                  >
                    <ChevronLeft size={17} aria-hidden />
                  </button>
                  <button
                    type="button"
                    disabled={index === last}
                    onClick={() => change(index + 1)}
                    aria-label={t('worlds.voyage.nextStop')}
                  >
                    <ChevronRight size={17} aria-hidden />
                  </button>
                </nav>
              )}
              <button
                type="button"
                className="fold-read"
                onClick={() => {
                  turn(index);
                  dialogRef.current?.close();
                }}
              >
                <BookOpen size={16} aria-hidden />
                {t('worlds.voyage.toPage')}
              </button>
            </footer>
          </div>
        </div>
      </dialog>
    </>
  );
}
