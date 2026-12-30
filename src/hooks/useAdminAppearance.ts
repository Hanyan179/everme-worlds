import { useCallback, useEffect, useLayoutEffect, useState } from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export type AdminAppearance = 'light' | 'dark' | 'system';
export type AdminTheme = 'light' | 'dark';

export const ADMIN_APPEARANCE_KEY = 'personal-site-admin-appearance';
export const ADMIN_ACCENT_KEY = 'everme-admin-accent';
export const ADMIN_ACCENTS = ['graphite', 'blue', 'violet', 'teal', 'amber', 'rose'] as const;
export type AdminAccent = (typeof ADMIN_ACCENTS)[number];
export const ADMIN_ACCENT_HEX: Record<AdminTheme, Record<AdminAccent, string>> = {
  light: {
    graphite: '#252a32',
    blue: '#2563eb',
    violet: '#7656d6',
    teal: '#0f766e',
    amber: '#b45309',
    rose: '#be123c',
  },
  dark: {
    graphite: '#d8dde5',
    blue: '#8eacf4',
    violet: '#b8a4ed',
    teal: '#78c7b8',
    amber: '#f3bc78',
    rose: '#f295ad',
  },
};
const ACCENT_EVENT = 'everme-admin-accent-change';
function isAccent(value: unknown): value is AdminAccent {
  return ADMIN_ACCENTS.some((accent) => accent === value);
}
function readAccent(): AdminAccent {
  try {
    const value = localStorage.getItem(ADMIN_ACCENT_KEY);
    return isAccent(value) ? value : 'graphite';
  } catch {
    return 'graphite';
  }
}
const CHANGE_EVENT = 'personal-site-admin-appearance-change';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function isAppearance(value: unknown): value is AdminAppearance {
  return value === 'light' || value === 'dark' || value === 'system';
}

function readAppearance(): AdminAppearance {
  if (typeof window === 'undefined') return 'light';
  try {
    const value = localStorage.getItem(ADMIN_APPEARANCE_KEY);
    return isAppearance(value) ? value : 'light';
  } catch {
    return 'light';
  }
}

function readSystemDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia(DARK_QUERY).matches;
}

/** Browser-local admin preferences; the public site's theme remains independent. */
export function useAdminAppearance() {
  const [accent, setAccent] = useState<AdminAccent>(readAccent);
  const [appearance, setAppearance] = useState<AdminAppearance>(readAppearance);
  const [systemDark, setSystemDark] = useState(readSystemDark);
  const resolvedTheme: AdminTheme = appearance === 'system' ? (systemDark ? 'dark' : 'light') : appearance;

  useEffect(() => {
    const onLocalChange = (event: Event) => {
      const value: unknown = (event as CustomEvent<unknown>).detail;
      if (isAppearance(value)) setAppearance(value);
    };
    const onAccent = (event: Event) => {
      const value: unknown = (event as CustomEvent<unknown>).detail;
      if (isAccent(value)) setAccent(value);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === ADMIN_ACCENT_KEY || event.key === null) setAccent(readAccent());
      if (event.key === ADMIN_APPEARANCE_KEY || event.key === null) setAppearance(readAppearance());
    };
    const media = typeof matchMedia === 'function' ? matchMedia(DARK_QUERY) : null;
    const onSystemChange = () => setSystemDark(media?.matches ?? false);
    window.addEventListener(ACCENT_EVENT, onAccent);
    window.addEventListener(CHANGE_EVENT, onLocalChange);
    window.addEventListener('storage', onStorage);
    media?.addEventListener('change', onSystemChange);
    return () => {
      window.removeEventListener(ACCENT_EVENT, onAccent);
      window.removeEventListener(CHANGE_EVENT, onLocalChange);
      window.removeEventListener('storage', onStorage);
      media?.removeEventListener('change', onSystemChange);
    };
  }, []);

  useIsomorphicLayoutEffect(() => {
    // This attribute only selects admin-scoped CSS. Leaving it in place is safe when
    // another admin consumer unmounts, and does not change the public data-theme.
    document.documentElement.dataset.adminTheme = resolvedTheme;
  }, [resolvedTheme]);

  useIsomorphicLayoutEffect(() => {
    document.documentElement.dataset.adminAccent = accent;
  }, [accent]);
  const updateAccent = useCallback((value: AdminAccent) => {
    setAccent(value);
    try {
      localStorage.setItem(ADMIN_ACCENT_KEY, value);
    } catch {
      /* Apply even if storage is blocked. */
    }
    window.dispatchEvent(new CustomEvent(ACCENT_EVENT, { detail: value }));
  }, []);

  const updateAppearance = useCallback((value: AdminAppearance) => {
    setAppearance(value);
    try {
      localStorage.setItem(ADMIN_APPEARANCE_KEY, value);
    } catch {
      // Storage can be blocked; apply the choice in this page even when it cannot persist.
    }
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: value }));
  }, []);

  return { appearance, resolvedTheme, setAppearance: updateAppearance, accent, setAccent: updateAccent };
}
