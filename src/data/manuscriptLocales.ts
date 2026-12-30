export type LocalizedField =
  | 'title'
  | 'content'
  | 'summary'
  | 'title_en'
  | 'content_en'
  | 'summary_en'
  | 'title_zh_cn'
  | 'content_zh_cn'
  | 'summary_zh_cn'
  | 'title_zh_tw'
  | 'content_zh_tw'
  | 'summary_zh_tw'
  | 'title_ja'
  | 'content_ja'
  | 'summary_ja'
  | 'title_ko'
  | 'content_ko'
  | 'summary_ko';

export const LOCALE_TABS = [
  { code: 'zh-TW', label: '繁體', column: 'zh_tw' }, // i18n-ignore
  { code: 'en', label: 'English', column: 'en' },
  { code: 'zh-CN', label: '简体', column: 'zh_cn' }, // i18n-ignore
  { code: 'ja', label: '日本語', column: 'ja' }, // i18n-ignore
  { code: 'ko', label: '한국어', column: 'ko' }, // i18n-ignore
];

export function fieldNameFor(
  base: 'title' | 'content' | 'summary',
  activeLocale: string,
  sourceLanguage: string,
): LocalizedField {
  if (activeLocale === sourceLanguage) return base;
  const tab = LOCALE_TABS.find((t) => t.code === activeLocale);
  if (!tab?.column) return base; // fallback：未知 locale 用原文
  return `${base}_${tab.column}` as LocalizedField;
}
