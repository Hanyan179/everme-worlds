// The outline stays beside the text. On smaller screens it becomes a sheet.
import { ArrowUp, List, Waves, Maximize2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { readMinutesOfElements } from '@/lib/readTime';
import { pulseStudyLamp, setStudyBookCornerPeek, setStudyScroll, triggerStudySeaRipple } from '@/store/evermeStage';
import './OrbitToc.css';

export interface TocHeading {
  id: string;
  text: string;
  level: number;
}

interface MeridianBeat {
  key: string;
  num: string;
  label: string;
  frac: number;
  el: HTMLElement;
}

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));

function extractAutoBeats(content: HTMLElement, contentTop: number, span: number): MeridianBeat[] {
  const candidates = Array.from(
    content.querySelectorAll<HTMLElement>('.blog-image-wrapper, figure, .mdx-prompt, pre, blockquote'),
  );
  const raw =
    candidates.length >= 2
      ? candidates
      : (Array.from(content.children).filter((el) => el.textContent.trim().length > 24) as HTMLElement[]);

  const picked: { el: HTMLElement; top: number }[] = [];
  for (const el of raw) {
    const top = el.getBoundingClientRect().top + window.scrollY;
    if (picked.length > 0 && Math.abs(top - picked[picked.length - 1].top) < 220) continue;
    picked.push({ el, top });
  }

  let sampled = picked;
  if (picked.length > 5) {
    sampled = Array.from({ length: 5 }, (_, i) => picked[Math.round((i * (picked.length - 1)) / 4)]);
  }

  return sampled.map(({ el, top }, idx) => {
    const frac = clamp((top - contentTop - 120) / Math.max(1, span));
    const isMedia =
      el.matches('.blog-image-wrapper, figure') || Boolean(el.querySelector('img')) || el.tagName === 'IMG';
    const rawText = (el.getAttribute('aria-label') ?? el.textContent).trim().replace(/\s+/g, ' ');
    const snippet = rawText.length > 14 ? `${rawText.slice(0, 14)}…` : rawText;
    const label = snippet || (isMedia ? '画卷' : '片段');
    return {
      key: `beat-${idx}`,
      num: String(idx + 1).padStart(2, '0'),
      label,
      frac,
      el,
    };
  });
}

export default function OrbitToc({
  postId,
  jumpTo,
  headings,
  contentRef,
  footer,
  pingRef,
  totalMinutes,
  skyPeek = false,
  scenery = false,
  onToggleSkyPeek,
}: {
  postId: number;
  jumpTo: (target: HTMLElement | null) => void;
  headings: TocHeading[];
  contentRef: React.RefObject<HTMLElement | null>;
  totalMinutes: number;
  footer?: React.ReactNode;
  pingRef?: React.RefObject<((id: string | null) => void) | null>;
  skyPeek?: boolean;
  scenery?: boolean;
  onToggleSkyPeek?: () => void;
}) {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const gripProgressRef = useRef<HTMLElement>(null);
  const closeSheetRef = useRef<HTMLButtonElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<(HTMLLIElement | null)[]>([]);
  const beatsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const pctRef = useRef<HTMLElement>(null);
  const leftRef = useRef<HTMLSpanElement>(null);
  const gripRef = useRef<HTMLButtonElement>(null);
  const rangeRef = useRef({ start: 0, end: 1 });
  const beatSigRef = useRef('');
  const [sheet, setSheet] = useState(false);
  const [beats, setBeats] = useState<MeridianBeat[]>([]);

  // 摘要里点击/悬停章节名时高亮对应书签项，并轻触台灯光影
  useEffect(() => {
    if (!pingRef) return;
    pingRef.current = (id) => {
      const idx = id ? headings.findIndex((h) => h.id === id) : -1;
      rootRef.current?.classList.toggle('is-pinging', idx >= 0);
      itemsRef.current.forEach((li, k) => li?.classList.toggle('is-ping', k === idx));
      if (idx >= 0) pulseStudyLamp(0.18);
    };
    return () => {
      pingRef.current = null;
    };
  }, [pingRef, headings]);

  // 入场星标绘制与清理残留状态
  useEffect(() => {
    const root = rootRef.current;
    root?.closest('.ar-page')?.classList.remove('is-leaving');
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.classList.add('is-entering');
    const timer = window.setTimeout(() => root.classList.remove('is-entering'), 720);
    return () => {
      window.clearTimeout(timer);
      root.classList.remove('is-entering');
    };
  }, [postId]);

  useEffect(() => {
    const content = contentRef.current;
    const root = rootRef.current;
    if (!content || !root) return;

    const els = headings.map((h) => document.getElementById(h.id));
    let start = 0;
    let end = 1;
    let marks: number[] = [];
    let currentIndex = -1;
    let activeBeatFracs: number[] = [];

    const docTop = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
    const setText = (el: HTMLElement | null, s: string) => {
      if (el && el.textContent !== s) el.textContent = s;
    };

    const measure = () => {
      const top = docTop(content);
      start = Math.max(0, top - 120);
      end = Math.max(start + 1, top + content.offsetHeight - window.innerHeight * 0.65);
      rangeRef.current = { start, end };
      marks = els.map((el) => (el ? docTop(el) - 130 : start));

      const sectionStarts = els.map((el) => el ?? null);
      if (sectionStarts.some(Boolean)) {
        const children = Array.from(content.children);
        headings.forEach((_, idx) => {
          const li = itemsRef.current[idx];
          const minEl = li?.querySelector<HTMLElement>('.orbit-toc-min');
          if (!minEl) return;
          const curEl = sectionStarts[idx];
          const nextEl = sectionStarts[idx + 1] ?? null;
          if (!curEl) {
            setText(minEl, '');
            return;
          }
          const from = children.indexOf(curEl);
          const to = nextEl ? children.indexOf(nextEl) : children.length;
          if (from < 0) {
            setText(minEl, '');
            return;
          }
          const mins = readMinutesOfElements(children.slice(from, to > from ? to : children.length));
          setText(minEl, mins > 0 ? `${mins}m` : '');
        });
        if (beatSigRef.current !== '') {
          beatSigRef.current = '';
          activeBeatFracs = [];
          setBeats([]);
        }
      } else {
        const nextBeats = extractAutoBeats(content, top, Math.max(1, end - start));
        activeBeatFracs = nextBeats.map((b) => b.frac);
        const sig = nextBeats.map((b) => `${b.key}:${b.frac.toFixed(2)}`).join('|');
        if (sig !== beatSigRef.current) {
          beatSigRef.current = sig;
          setBeats(nextBeats);
        }
      }

      updateProgress();
    };

    const updateProgress = () => {
      const y = window.scrollY;
      const p = clamp((y - start) / Math.max(1, end - start));

      setStudyScroll(p);
      const pStr = p.toFixed(4);
      railRef.current?.style.setProperty('--toc-p', pStr);
      const arPage = root.closest('.ar-page') as HTMLElement | null;
      arPage?.style.setProperty('--read-p', pStr);

      const percent = String(Math.round(p * 100)) + '%';
      setText(pctRef.current, percent);
      setText(gripProgressRef.current, percent);
      setText(
        leftRef.current,
        p >= 0.99
          ? t('blog.readDone')
          : t('blog.minutesLeft', { count: Math.max(1, Math.ceil(totalMinutes * (1 - p))) }),
      );

      let active = -1;
      for (let i = 0; i < marks.length; i++) {
        if (y >= marks[i]) active = i;
        else break;
      }
      if (active !== currentIndex) {
        currentIndex = active;
        itemsRef.current.forEach((li, i) => {
          li?.classList.toggle('is-past', active >= 0 && i < active);
          li?.classList.toggle('is-on', i === active);
          const button = li?.querySelector('button');
          if (i === active) button?.setAttribute('aria-current', 'location');
          else button?.removeAttribute('aria-current');
        });
        const current = itemsRef.current[active];
        const nav = railRef.current;
        if (
          current &&
          nav &&
          nav.clientHeight > 0 &&
          nav.scrollHeight > nav.clientHeight &&
          !nav.matches(':hover,:focus-within')
        ) {
          const top = current.offsetTop - nav.scrollTop;
          if (top < 0 || top + current.offsetHeight > nav.clientHeight) {
            nav.scrollTop = Math.max(0, current.offsetTop - nav.clientHeight * 0.34);
          }
        }
      }
      if (activeBeatFracs.length > 0) {
        let activeBeat = -1;
        for (let i = 0; i < activeBeatFracs.length; i++) {
          if (p + 0.03 >= activeBeatFracs[i]) activeBeat = i;
          else break;
        }
        beatsRef.current.forEach((btn, i) => {
          btn?.classList.toggle('is-past', activeBeat >= 0 && i < activeBeat);
          btn?.classList.toggle('is-on', i === activeBeat);
        });
      }
    };

    let ticking = false;
    let scrollIdleTimer = 0;
    const onScroll = () => {
      root.classList.add('is-scrolling');
      window.clearTimeout(scrollIdleTimer);
      scrollIdleTimer = window.setTimeout(() => root.classList.remove('is-scrolling'), 720);
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        updateProgress();
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(content);
    const col = content.closest('.ar-col');
    if (col) ro.observe(col);
    measure();

    return () => {
      setStudyScroll(0);
      window.clearTimeout(scrollIdleTimer);
      root.classList.remove('is-scrolling');
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      ro.disconnect();
    };
  }, [headings, contentRef, t, totalMinutes]);

  const goBeat = (target: HTMLElement) => {
    pulseStudyLamp(0.26);
    triggerStudySeaRipple(0.6);
    jumpTo(target);
    setSheet(false);
  };
  const go = (id: string) => {
    const target = document.getElementById(id);
    if (target) goBeat(target);
  };

  const handleNavPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || sheet) return;
    const nav = railRef.current;
    if (!nav) return;
    const rect = nav.getBoundingClientRect();
    const nearRail = e.clientX - rect.left <= 24;
    const onButton = Boolean((e.target as HTMLElement | null)?.closest('button'));
    if (onButton || !nearRail) return;

    const scrubTo = (clientY: number) => {
      const frac = clamp((clientY - rect.top) / Math.max(1, rect.height));
      const { start, end } = rangeRef.current;
      window.scrollTo({ top: start + frac * Math.max(1, end - start), behavior: 'instant' });
    };

    scrubTo(e.clientY);
    const onMove = (ev: PointerEvent) => scrubTo(ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      pulseStudyLamp(0.2);
      triggerStudySeaRipple(0.5);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('pointercancel', onUp, { passive: true });
  };

  useEffect(() => {
    if (!sheet) return;
    const root = rootRef.current;
    const grip = gripRef.current;
    const match = window.matchMedia('(max-width:1023px)');
    const close = () => setSheet(false);
    const focus = window.requestAnimationFrame(() => closeSheetRef.current?.focus({ preventScroll: true }));
    const onDown = (e: PointerEvent) => {
      if (!root?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!root?.querySelector('.ac-font-list')) close();
        return;
      }
      if (e.key !== 'Tab') return;
      const choices = Array.from(
        root?.querySelectorAll<HTMLButtonElement>('.orbit-toc-panel button:not(:disabled)') ?? [],
      ).filter((button) => button.getClientRects().length > 0);
      const first = choices.at(0),
        last = choices.at(-1);
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus({ preventScroll: true });
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus({ preventScroll: true });
      }
    };
    match.addEventListener('change', close);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(focus);
      match.removeEventListener('change', close);
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      if (grip?.isConnected && !grip.closest('[inert]')) grip.focus({ preventScroll: true });
    };
  }, [sheet]);

  return (
    <div className={`orbit-toc${sheet ? ' is-sheet' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="orbit-toc-grip"
        ref={gripRef}
        aria-label={t('blog.toc')}
        aria-expanded={sheet}
        aria-controls={panelId}
        onClick={() => setSheet((v) => !v)}
      >
        <List size={16} aria-hidden />
        <span>{t('blog.toc')}</span>
        <b ref={gripProgressRef}>0%</b>
      </button>

      {sheet && <div aria-hidden="true" className="toc-shade" onPointerDown={() => setSheet(false)} />}
      <aside
        className="orbit-toc-panel"
        id={panelId}
        aria-label={t('blog.toc')}
        role={sheet ? 'dialog' : undefined}
        aria-modal={sheet || undefined}
      >
        <div className="orbit-toc-hd">
          <span>{t('blog.toc')}</span>
          <b ref={pctRef}>0%</b>
          <span ref={leftRef} />
          <button
            ref={closeSheetRef}
            type="button"
            className="toc-end"
            aria-label={t('worlds.voyage.close')}
            onClick={() => setSheet(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav
          className={`orbit-toc-nav${headings.length === 0 ? ' is-beats' : ''}`}
          ref={railRef}
          aria-label={t('blog.toc')}
          onPointerDown={handleNavPointerDown}
        >
          <span className="orbit-toc-rail" aria-hidden="true" title={t('worlds.voyage.scrub')}>
            <span className="orbit-toc-tip" />
          </span>
          {headings.length > 0 ? (
            <ol className="orbit-toc-list">
              {headings.map((h, i) => (
                <li
                  key={h.id}
                  className={h.level >= 3 ? 'is-deep' : undefined}
                  ref={(el) => {
                    itemsRef.current[i] = el;
                  }}
                >
                  <button
                    type="button"
                    data-heading-id={h.id}
                    onClick={() => go(h.id)}
                    onPointerEnter={() => setStudyBookCornerPeek(0.75)}
                    onPointerLeave={() => setStudyBookCornerPeek(0)}
                    title={h.text}
                  >
                    <span className="orbit-toc-t">{h.text}</span>
                    <span className="orbit-toc-min" />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            beats.length > 0 && (
              <ol className="orbit-toc-beads">
                {beats.map((b, i) => (
                  <li key={b.key} style={{ '--bead-p': b.frac.toFixed(4) } as React.CSSProperties}>
                    <button
                      type="button"
                      ref={(el) => {
                        beatsRef.current[i] = el;
                      }}
                      onClick={() => goBeat(b.el)}
                      onPointerEnter={() => setStudyBookCornerPeek(0.75)}
                      onPointerLeave={() => setStudyBookCornerPeek(0)}
                      title={b.label}
                    >
                      <span className="orbit-toc-bead-mark" aria-hidden="true" />
                      <span className="orbit-toc-bead-num">{b.num}</span>
                      <span className="orbit-toc-bead-label">{b.label}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )
          )}
        </nav>

        <div className="orbit-toc-ft">
          <button
            type="button"
            onClick={() => {
              pulseStudyLamp(0.2);
              triggerStudySeaRipple(0.45);
              jumpTo(null);
              setSheet(false);
            }}
          >
            <ArrowUp size={14} aria-hidden />
            {t('blog.backToArticleTop')}
          </button>
          <button
            type="button"
            className={skyPeek ? 'is-active' : undefined}
            aria-pressed={onToggleSkyPeek ? skyPeek : undefined}
            onClick={() => {
              if (onToggleSkyPeek) {
                onToggleSkyPeek();
              } else {
                pulseStudyLamp(0.22);
                window.scrollTo({
                  top: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
                  behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
                });
              }
              setSheet(false);
            }}
          >
            {scenery ? <Maximize2 size={15} aria-hidden /> : <Waves size={15} aria-hidden />}
            {t(scenery ? 'worlds.walk.hide' : 'blog.hudPeekSea')}
          </button>
          {footer}
        </div>
      </aside>
    </div>
  );
}
