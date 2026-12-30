import { useAutoSave } from './useAutoSave';
import { createContext, use, useRef, useState } from 'react';
import { useQuery, useQueryClient, type QueryKey, type UseQueryOptions } from '@tanstack/react-query';
import { toast } from './adminToast';

import { at } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import { jsonAuthHeaders } from '@/lib/authToken';
import { publicationRequest, type Confirm, resourceError } from '@/data/resources';
import { defaultLocale } from '@/lib/locales';

// 後台「頁面」各分頁共用的邏輯：草稿與儲存、列表的挪動。畫面零件在 pageEditorKit.tsx

export type I18n = Record<string, string>;

/**
 * 「頁面」幾個分頁共用的狀態，放在 PagesManager：切分頁時編輯器整個換掉，
 * 改到一半的草稿（以 API 路徑為鍵）與正在編的語系要留下來，切回來還在
 */
export interface PagesShared {
  draftUnavailable?: boolean;
  preview?: boolean;
  drafts: Readonly<Record<string, unknown>>;
  setDraft: (url: string, draft: unknown) => void;
  lang: string;
  setLang: (lang: string) => void;
}

export const PagesContext = createContext<PagesShared | null>(null);

export function useSectionPreviewing(): boolean {
  return use(PagesContext)?.preview === true;
}

/** 正在編的語系：在 PagesManager 底下跟著分頁走，單獨掛的編輯器（元件測試）自己記 */
export function usePageLang(): [string, (lang: string) => void] {
  const shared = use(PagesContext);
  const [own, setOwn] = useState<string>(defaultLocale);
  return shared ? [shared.lang, shared.setLang] : [own, setOwn];
}

/** 列表裡第 i 筆往上或往下挪一格 */
export function move<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Move one row to an absolute position in the complete order, including rows outside the current filter. */
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= list.length || to < 0 || to >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** 列表裡換掉第 i 筆的幾個欄位 */
export function replaceAt<T>(list: T[], i: number, patch: Partial<T>): T[] {
  return list.map((x, k) => (k === i ? { ...x, ...patch } : x));
}

/**
 * 一頁的草稿：改過才有草稿，沒改過就是伺服器上的那份；存好或按「還原」就丟掉草稿。
 * 存是整份 PUT（後端整份覆蓋），存好的那份直接寫回查詢快取，前台開著的分頁也跟上
 */
export function usePageDraft<T, K extends QueryKey>(
  options: UseQueryOptions<T, Error, T, K> & { queryKey: K },
  url: string,
  normalize: (raw: unknown) => T,
  savedMessage: string,
  /** 送出前再整理一次（例如作品頁順便更新最後量到的數字）；失敗就照原樣存 */
  prepare?: (draft: T) => Promise<T>,
  serialize: (draft: T) => unknown = (draft) => draft,
  ready: (draft: T, saved: T) => boolean = () => true,
) {
  const queryClient = useQueryClient();
  const { data, isPending } = useQuery(options);
  const shared = use(PagesContext);
  const [own, setOwn] = useState<T | null>(null);
  const edited = shared ? ((shared.drafts[url] as T | undefined) ?? null) : own;
  const setEdited = (next: T | null) => (shared ? shared.setDraft(url, next) : setOwn(next));
  const [saving, setSaving] = useState(false);
  const draft = edited ?? data;
  const dirty = edited !== null && JSON.stringify(edited) !== JSON.stringify(data);

  const personal = url.endsWith('/draft') || url.endsWith('/facts');
  const revisionRef = useRef<number | null>(null);
  const write = async (draft: T, current: () => boolean, manual: boolean, confirmPublication?: Confirm) => {
    if (manual) setSaving(true);
    try {
      const body0 = prepare ? await prepare(draft).catch(() => draft) : draft;
      const res = confirmPublication
        ? await publicationRequest(
            url,
            'PUT',
            { ...(serialize(body0) as object), confirmed_resources: [] },
            confirmPublication,
          )
        : await fetch(url, {
            method: 'PUT',
            headers: jsonAuthHeaders(),
            body: JSON.stringify(
              personal && revisionRef.current !== null
                ? { ...(serialize(body0) as object), revision: revisionRef.current }
                : serialize(body0),
            ),
          });
      if (!res) return false;
      if (confirmPublication && res.status === 409) {
        toast.error(await resourceError(res));
        return false;
      }
      const body: unknown = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 409) await queryClient.invalidateQueries({ queryKey: options.queryKey });
        toast.error(apiErrorText(body, at, 'errors', at('common.saveFailed', { status: res.status })));
        return false;
      }
      queryClient.setQueryData<T>(options.queryKey, normalize(body));
      if (current()) {
        revisionRef.current = null;
        setEdited(null);
      } else if (personal) {
        const saved = body as { revision?: number; config?: { revision: number } };
        revisionRef.current = saved.config?.revision ?? saved.revision ?? null;
      }
      if (manual) toast.success(savedMessage);
      if (personal) {
        for (const queryKey of [
          ['admin', 'world-atlas'],
          ['admin', 'resources'],
          ['admin', 'world-links', 'private'],
          ...(url.endsWith('/facts')
            ? [
                ['admin', 'project-register'],
                ['admin', 'pages', 'places'],
              ]
            : [['admin', 'pages', 'world-links', 'private']]),
        ]) {
          void queryClient.invalidateQueries({ queryKey });
        }
      }
      return true;
    } catch {
      toast.error(at('common.offline'));
      return false;
    } finally {
      if (manual) setSaving(false);
    }
  };

  const autosave = useAutoSave(personal && edited !== null && data && ready(edited, data) ? edited : null, write, {
    flushAll: true,
    delay: 900,
  });
  const save = async (confirmPublication?: Confirm) => {
    if (personal) await autosave.flush(true);
    else if (draft) await write(draft, () => true, true, confirmPublication);
  };
  return {
    draft,
    saved: data,
    isPending,
    dirty,
    saving,
    saveState: personal ? autosave.state : null,
    /** 改一部分：草稿從目前看到的那份開始；改回跟伺服器一樣就丟掉草稿（分頁上「還沒存」的記號跟著消失） */
    set: (patch: Partial<T>) => {
      if (!draft) return;
      const next = { ...draft, ...patch };
      setEdited(autosave.state !== 'saving' && JSON.stringify(next) === JSON.stringify(data) ? null : next);
    },
    save,
    reset: () => {
      if (!personal || autosave.discard()) {
        revisionRef.current = null;
        setEdited(null);
      }
    },
  };
}
