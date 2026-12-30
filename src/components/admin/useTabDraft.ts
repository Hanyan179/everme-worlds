import { useLayoutEffect, useState } from 'react';
import { useAuth } from '@/contexts/auth';
import { draftKey } from '@/lib/adminDraftStorage';

// Pages with public effects keep their uncommitted version in this tab. Restore
// the original revision with the fields, never attach a new server revision.
export function useTabDraft<T>(key: string, initial: T, allowStorage?: (value: T) => boolean) {
  const { user } = useAuth();
  const storageKey = user ? draftKey(String(user.id), key) : null;
  const [value, setValue] = useState<T>(() => {
    try {
      if (storageKey) {
        const raw = sessionStorage.getItem(storageKey);
        if (raw) return JSON.parse(raw) as T;
      }
    } catch {
      /* Invalid or inaccessible storage is handled below. */
    }
    return initial;
  });
  const [failed, setFailed] = useState(false);
  // Keep the last safe revision if the current input is sensitive.
  const blocked = !!allowStorage && !allowStorage(value);
  useLayoutEffect(() => {
    if (!storageKey || blocked) return;
    try {
      if (value === null || (typeof value === 'object' && Object.keys(value).length === 0))
        sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify(value));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [storageKey, value, blocked]);
  return [value, setValue, blocked || failed || !storageKey] as const;
}
