import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useBlocker } from '@tanstack/react-router';

type Commit<T> = (value: T, isLatest: () => boolean, manual: boolean) => Promise<boolean>;

// One writer per mounted editor. New input replaces the waiting snapshot, never the
// request in progress. A route change joins that same queue before unmounting.
export function useAutoSave<T>(
  value: T | null,
  commit: Commit<T>,
  { delay = 700, includeSearch = false, enabled = true, flushAll = false, hold = false } = {},
) {
  const [state, setState] = useState<'idle' | 'waiting' | 'saving' | 'saved' | 'failed'>('idle');
  // An upload can start before the first keystroke. Navigation must wait
  // for the upload to attach its final reference, even on an empty form.
  const barrierRef = useRef<{ wait: Promise<void>; release: () => void } | null>(null);
  useLayoutEffect(() => {
    if (hold && !barrierRef.current) {
      let resolve!: () => void;
      const promise = new Promise<void>((done) => {
        resolve = done;
      });
      barrierRef.current = { wait: promise, release: resolve };
    } else if (!hold && barrierRef.current) {
      barrierRef.current.release();
      barrierRef.current = null;
    }
  }, [hold]);
  useLayoutEffect(
    () => () => {
      barrierRef.current?.release();
      barrierRef.current = null;
    },
    [],
  );
  const latestRef = useRef(value);
  const writerRef = useRef(commit);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const runningRef = useRef<Promise<boolean> | null>(null);
  const activeRef = useRef(true);
  const allowedRef = useRef(enabled);
  useLayoutEffect(() => {
    writerRef.current = commit;
    allowedRef.current = enabled;
  });
  const flush = useCallback((manual = false): Promise<boolean> => {
    clearTimeout(timerRef.current);
    if (runningRef.current) return runningRef.current;
    const drain = async () => {
      while (activeRef.current && (latestRef.current !== null || barrierRef.current)) {
        if (barrierRef.current) {
          await barrierRef.current.wait;
          continue;
        }
        if (latestRef.current === null) break;
        if (!manual && !allowedRef.current) {
          setState('idle');
          return false;
        }
        const snapshot = latestRef.current;
        const current = () => latestRef.current === snapshot;
        setState('saving');
        let ok = false;
        try {
          ok = await writerRef.current(snapshot, current, manual);
        } catch {
          ok = false;
        }
        if (!ok) {
          setState('failed');
          return false;
        }
        if (current()) latestRef.current = null;
        manual = false;
      }
      setState('saved');
      return true;
    };
    runningRef.current = drain().finally(() => {
      runningRef.current = null;
    });
    return runningRef.current;
  }, []);
  useLayoutEffect(() => {
    latestRef.current = value;
    activeRef.current = true;
    if (value !== null && !runningRef.current) {
      setState(enabled ? 'waiting' : 'idle');
      if (enabled) timerRef.current = setTimeout(() => void flush(), delay);
    } else if (value === null && !runningRef.current) {
      setState((prev) => (prev === 'saved' ? 'saved' : 'idle'));
    }
    return () => {
      clearTimeout(timerRef.current);
      activeRef.current = false;
    };
  }, [value, delay, enabled, flush]);
  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === 'hidden' && allowedRef.current && latestRef.current !== null) void flush();
    };
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [flush]);
  useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (
        !flushAll &&
        current.pathname === next.pathname &&
        (!includeSearch || JSON.stringify(current.search) === JSON.stringify(next.search))
      )
        return false;
      if (!barrierRef.current && !runningRef.current && (latestRef.current === null || !allowedRef.current))
        return false;
      return !(await flush());
    },
    enableBeforeUnload: () =>
      !!barrierRef.current || !!runningRef.current || (allowedRef.current && latestRef.current !== null),
  });
  const discard = useCallback(() => {
    if (runningRef.current) return false;
    clearTimeout(timerRef.current);
    latestRef.current = null;
    setState('idle');
    return true;
  }, []);
  return { state, flush, discard };
}
