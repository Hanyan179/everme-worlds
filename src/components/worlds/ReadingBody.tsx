// SPDX-License-Identifier: AGPL-3.0-only
import { type ReactNode, useLayoutEffect, useRef } from 'react';

// A position is scoped to one view and one reference. Only numbers are retained.
// The paper can grow in several passes as the downloaded text and its images arrive.
export function ReadingBody({
  children,
  label,
  position,
  positions,
  paper = false,
  turn,
}: {
  children: ReactNode;
  label: string;
  position: string;
  positions: Map<string, number>;
  paper?: boolean;
  turn?: (direction: 1 | -1) => void;
}) {
  const boxRef = useRef<HTMLElement>(null);
  const swipeRef = useRef<{ id: number; x: number; y: number; start: number } | null>(null);
  useLayoutEffect(() => {
    const el = boxRef.current;
    const text = el?.firstElementChild;
    if (!el || !text) return;
    let pending = positions.get(position) ?? 0;
    let range = 0;
    const progress = () => {
      el.parentElement?.style.setProperty(
        '--reading-progress',
        String(range ? Math.max(0, Math.min(1, el.scrollTop / range)) : 0),
      );
    };
    const remember = () => {
      // Layout of a temporary placeholder can fire a tiny scroll event.
      // It cannot override the saved position before the body has arrived.
      if (el.scrollHeight <= el.clientHeight) {
        pending = positions.get(position) ?? 0;
      } else if (!pending) positions.set(position, Math.max(0, el.scrollTop));
      progress();
    };
    const insertion =
      pending && typeof MutationObserver !== 'undefined' ? new MutationObserver(() => measure()) : undefined;
    const measure = () => {
      range = Math.max(0, el.scrollHeight - el.clientHeight);
      if (pending && range >= pending - 1) {
        el.scrollTop = pending;
        pending = 0;
        insertion?.disconnect();
      }
      progress();
    };
    const cancel = () => {
      pending = 0;
      insertion?.disconnect();
    };
    insertion?.observe(text, { childList: true, subtree: true });
    const monitor = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    monitor?.observe(text);
    monitor?.observe(el);
    measure();
    el.addEventListener('scroll', remember, { passive: true });
    el.addEventListener('wheel', cancel, { passive: true });
    el.addEventListener('touchstart', cancel, { passive: true });
    el.addEventListener('keydown', cancel);
    return () => {
      monitor?.disconnect();
      insertion?.disconnect();
      el.removeEventListener('scroll', remember);
      el.removeEventListener('wheel', cancel);
      el.removeEventListener('touchstart', cancel);
      el.removeEventListener('keydown', cancel);
    };
  }, [positions, position]);
  return (
    <section
      className={paper ? 'reading-page' : 'note-body'}
      ref={boxRef}
      data-scrollable
      tabIndex={-1}
      aria-label={label}
      onPointerDown={(e) => {
        swipeRef.current = null;
        if (!turn || !e.isPrimary || e.pointerType !== 'touch' || e.clientX < 25 || e.clientX > innerWidth - 25) return;
        if (
          !(e.target instanceof Element) ||
          e.target.closest(
            'a,button,input,textarea,select,img,video,audio,pre,table,canvas,iframe,svg,[role=slider],[contenteditable=true]',
          )
        )
          return;
        swipeRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: e.timeStamp };
      }}
      onPointerCancel={() => {
        swipeRef.current = null;
      }}
      onPointerUp={(e) => {
        const start = swipeRef.current;
        swipeRef.current = null;
        if (
          !turn ||
          !start ||
          e.pointerId !== start.id ||
          e.timeStamp - start.start > 760 ||
          window.getSelection()?.isCollapsed === false
        )
          return;
        const dx = e.clientX - start.x;
        if (Math.abs(dx) > Math.max(56, Math.abs(e.clientY - start.y) * 1.84)) turn(dx < 0 ? 1 : -1);
      }}
    >
      <div className={paper ? 'personal-page' : 'reading-copy'}>{children}</div>
    </section>
  );
}
