import { useRef, useState, type CSSProperties } from 'react';
import { useResizable } from '@astryxdesign/core/Resizable';
const OPEN = 'everme:writing-open';
const WIDTH = 'everme:writing-width';
function stored(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function persist(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Session preference still applies. */
  }
}
const clamp = (n: number) => Math.min(68, Math.max(24, n));
export function useWritingPanes(openOnEntry = false) {
  const formRef = useRef<HTMLFormElement>(null);
  const [open, setOpen] = useState(() => openOnEntry || stored(OPEN) === '1');
  const [initialPercent] = useState(() => {
    const n = Number(stored(WIDTH));
    return n && Number.isFinite(n) ? clamp(n) : 40;
  });
  const region = useResizable({
    containerRef: formRef,
    defaultSize: `${initialPercent}%`,
    minSize: '24%',
    maxSize: '68%',
    onSizeChange: (size) => {
      const basis = formRef.current?.clientWidth;
      if (basis) persist(WIDTH, String(clamp((size / basis) * 100)));
    },
  });
  return {
    open,
    show: (value: boolean) => {
      setOpen(value);
      persist(OPEN, value ? '1' : '0');
    },
    formRef,
    region,
    style: { '--writing-chat-width': `${region.size}px` } as CSSProperties,
  };
}
