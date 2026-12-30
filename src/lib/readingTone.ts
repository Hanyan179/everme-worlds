import { useSyncExternalStore } from 'react';
import { setStudyTone } from '@/store/evermeStage';

export type ReadingTone = 'warm' | 'ink';

const STORAGE_KEY = 'everme_folio_tone';
let cachedTone: ReadingTone = 'ink';
let hydrated = false;
const listeners = new Set<() => void>();

function readInitialTone(): ReadingTone {
  if (typeof window === 'undefined') return 'ink';
  if (!hydrated) {
    hydrated = true;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'warm' || saved === 'ink') {
        cachedTone = saved;
      }
    } catch {
      /* storage unavailable */
    }
    setStudyTone(cachedTone);
  }
  return cachedTone;
}

export function getReadingTone(): ReadingTone {
  return readInitialTone();
}

export function setReadingTone(next: ReadingTone) {
  readInitialTone();
  if (cachedTone === next) return;
  cachedTone = next;
  setStudyTone(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* storage unavailable */
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useReadingTone(): readonly [ReadingTone, (next: ReadingTone) => void] {
  const tone = useSyncExternalStore(subscribe, getReadingTone, () => 'ink' as ReadingTone);
  return [tone, setReadingTone] as const;
}
