import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { LocaleLink } from '@/i18n/locale-link';
import { landscapeHref, type CollectionPlace } from '@/lib/worlds';
import type { LookId } from '@/scenes/catalog';
import './TrialControls.css';

interface Controls {
  place: CollectionPlace;
  count: number;
  initial: number;
  look?: LookId;
  preview: (value: number | undefined) => void;
}
export function TrialControls({ place, count, look, initial, preview }: Controls) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  // React's onChange follows each input event. The native change event fires when the drag is committed.
  const change = useCallback(
    (value: number) => {
      if (value !== initial)
        void navigate({ to: '.', replace: true, resetScroll: false, search: (old) => ({ ...old, sample: value }) });
      preview(undefined);
    },
    [initial, navigate, preview],
  );
  useEffect(() => {
    const slider = rangeRef.current;
    if (!slider) return;
    const commit = () => change(slider.valueAsNumber);
    slider.addEventListener('change', commit);
    return () => slider.removeEventListener('change', commit);
  }, [change]);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('keydown', escape, true);
    };
  }, [open]);

  return (
    <div className="landscape-edition trial-controls" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="trial-trigger"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        {t('worlds.trial.sample')} <strong>{count}</strong>
        <ChevronDown size={14} aria-hidden />
      </button>
      <div className="trial-chooser" id={panelId} hidden={!open}>
        <p>{t('worlds.trial.hint')}</p>
        <div className="trial-presets">
          {[0, 1, 3, 12, 100].map((n) => (
            <button key={n} type="button" aria-pressed={n === count} onClick={() => change(n)}>
              {n}
            </button>
          ))}
        </div>
        <input
          ref={rangeRef}
          style={{ '--trial-position': count + '%' } as CSSProperties}
          type="range"
          min="0"
          max="100"
          step="1"
          value={count}
          aria-label={t('worlds.trial.amount')}
          onChange={(e) => preview(e.currentTarget.valueAsNumber)}
        />
        <LocaleLink to={landscapeHref(place, 'private', look)} replace>
          {t('worlds.trial.leave')}
        </LocaleLink>
      </div>
    </div>
  );
}
