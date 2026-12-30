import type { SiteConfig } from '@everme/api-types';
import { PAGES } from '@/data/siteSections';

// 站台設定的草稿：初次設定的精靈（admin/init）與後台的站台設定頁（SiteSettings）共用。
// 站台設定只提交可編輯的分區，初始化與還原舊草稿時保留原有欄位。

export interface Draft {
  expected_revision: number;
  page_titles: SiteConfig['page_titles'];
  default_locale: string;
  locales: string[];
  name: string;
  author: string;
  description: string;
  email: string;
  github: string;
  disabled_pages: string[];
  /** 舊版的預設主題。保留舊草稿，不隨站台設定提交。 */
  theme: string;
  /** 介紹文字：哪一頁 → 語系 → 字（站台設定頁的「介紹文字」那段） */
  page_descriptions: Record<string, Record<string, string>>;
  /** 發射台：站長在哪裡（航行日誌的火箭從這裡升空、收藏頁地球上的琥珀點） */
  launch_pad: { lat: number; lon: number };
}

/** 沒設發射台時是台灣（後端 handlers/ground.rs 的 DEFAULT_PAD） */
const DEFAULT_PAD = { lat: 23.7, lon: 121 };
/** 緯度能填到哪（後端的 LAT_LIMIT） */
export const LAT_LIMIT = 70;

/** 介紹文字的格子，照前台的位置排：首頁、「關於」選單開頭那一句、各頁 */
export const DESCRIBABLE = [
  'home',
  'aboutLead',
  'notes',
  'moments',
  'about',
  'chronicle',
  'works',
  'setup',
  'messages',
  'photos',
  'friends',
] as const;

/** Group by content type independently of how a public theme arranges its navigation. */
const toggleSections = (keys: string[]) => PAGES.filter((p) => p.toggleable && keys.includes(p.key));
export const TOGGLE_GROUPS = [
  { key: 'groupContent', items: toggleSections(['moments', 'photos']) },
  { key: 'groupProfile', items: toggleSections(['works', 'setup']) },
  { key: 'groupSite', items: toggleSections(['messages', 'friends']) },
] as const;

/** 現在的站台設定 → 草稿。作者跟站名一樣代表沒另外設（後端回應會把空的作者填成站名） */
export function draftOf(config: SiteConfig, defaultLocale = config.default_locale): Draft {
  return {
    expected_revision: config.revision,
    page_titles: config.page_titles,
    default_locale: defaultLocale,
    locales: Array.from(new Set([defaultLocale, ...config.locales])),
    name: config.name,
    author: config.author === config.name ? '' : config.author,
    description: config.description,
    email: config.email,
    github: config.github,
    disabled_pages: config.disabled_pages,
    theme: config.theme,
    page_descriptions: config.page_descriptions,
    launch_pad: {
      lat: config.launch_pad.lat ?? DEFAULT_PAD.lat,
      lon: config.launch_pad.lon ?? DEFAULT_PAD.lon,
    },
  };
}

/** 站台設定的欄位上限，跟後端 handlers/site_config.rs 一致 */
const LIMITS = { name: 60, description: 300, email: 120, github: 39 } as const;

export type SiteProblem =
  | { field: 'name'; key: 'nameRequired' | 'nameTooLong'; max?: number }
  | { field: 'author'; key: 'authorTooLong'; max: number }
  | { field: 'description'; key: 'descriptionTooLong'; max: number }
  | { field: 'email'; key: 'email' }
  | { field: 'github'; key: 'github' }
  | { field: 'launch_pad'; key: 'launchPad'; max: number };

/** Follow site_config::apply. Selection order is not persisted and empty translations use the built-in copy. */
export function siteFieldChanged(field: keyof Draft, draft: Draft, base: Draft): boolean {
  if (draft[field] === base[field]) return false;
  if (field === 'locales' || field === 'disabled_pages') {
    const saved = new Set(base[field]);
    const selected = new Set(draft[field]);
    return saved.size !== selected.size || [...selected].some((value) => !saved.has(value));
  }
  if (field === 'page_titles' || field === 'page_descriptions') {
    const saved = base[field];
    const edited = draft[field];
    for (const page of new Set([...Object.keys(saved), ...Object.keys(edited)])) {
      const locales = new Set([...Object.keys(saved[page] ?? {}), ...Object.keys(edited[page] ?? {})]);
      for (const locale of locales) {
        if ((saved[page]?.[locale] ?? '') !== (edited[page]?.[locale] ?? '')) return true;
      }
    }
    return false;
  }
  return true;
}

/** 站台身分擋得住的錯，規則照後端的 `apply`（那邊一樣會擋，這裡只是早一點說） */
export function siteProblems(d: Draft): SiteProblem[] {
  const out: SiteProblem[] = [];
  const len = (s: string) => Array.from(s.trim()).length;
  if (!d.name.trim()) out.push({ field: 'name', key: 'nameRequired' });
  else if (len(d.name) > LIMITS.name) out.push({ field: 'name', key: 'nameTooLong', max: LIMITS.name });
  if (len(d.author) > LIMITS.name) out.push({ field: 'author', key: 'authorTooLong', max: LIMITS.name });
  if (len(d.description) > LIMITS.description)
    out.push({ field: 'description', key: 'descriptionTooLong', max: LIMITS.description });
  const email = d.email.trim();
  if (email && (!email.includes('@') || len(email) > LIMITS.email)) out.push({ field: 'email', key: 'email' });
  const github = d.github
    .trim()
    .replace(/^https:\/\/github\.com\//, '')
    .replace(/^@/, '')
    .replace(/\/$/, '');
  if (github && (!/^[A-Za-z0-9-]+$/.test(github) || github.length > LIMITS.github))
    out.push({ field: 'github', key: 'github' });
  const { lat, lon } = d.launch_pad;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > LAT_LIMIT || Math.abs(lon) > 180)
    out.push({ field: 'launch_pad', key: 'launchPad', max: LAT_LIMIT });
  return out;
}
