import { useTranslation } from 'react-i18next';
import { descriptionIn, sectionTitleIn } from '@/lib/siteIdentity';
import { queryOptions, useQuery, type QueryClient } from '@tanstack/react-query';
import type { SiteConfig } from '@everme/api-types';
import { apiUrl } from '@/lib/api';
import { englishSectionTitle, PAGES, type SiteSection } from './siteSections';
import { PRODUCT_BRAND } from '@/lib/productBrand';

// 站台設定（站名、哪幾頁關掉了），後台與 MCP 改的那份（後端 handlers/site_config）。
// root 的 beforeLoad 先抓一次，SSR 時就有、跟著 dehydrate 進頁面，元件裡直接讀不用等。

/** 後端連不上時的退路：所有頁面都開著。寧可多一頁點進去是空的，也不要整個選單消失 */
const FALLBACK: SiteConfig = {
  url: '',
  name: '',
  author: '',
  description: PRODUCT_BRAND.tagline,
  disabled_pages: [],
  email: '',
  github: '',
  default_locale: 'zh-TW',
  locales: ['zh-TW', 'zh-CN', 'en', 'ja', 'ko'],
  theme: 'saturn',
  revision: 0,
  page_titles: {},
  page_descriptions: {},
  launch_pad: { lat: 23.7, lon: 121 },
};

export const siteConfigQueryOptions = queryOptions({
  queryKey: ['site', 'config'],
  queryFn: async (): Promise<SiteConfig> => {
    try {
      const res = await fetch(apiUrl('/api/site/config'), { cache: 'no-store' });
      if (!res.ok) throw new Error(`GET /api/site/config ${res.status}`);
      return (await res.json()) as SiteConfig;
    } catch {
      return FALLBACK;
    }
  },
  // Another tab may have saved a new name or changed a section's visibility.
  staleTime: 5 * 60 * 1000,
  refetchOnWindowFocus: 'always',
});

export function useSiteConfig(): SiteConfig {
  return useQuery(siteConfigQueryOptions).data ?? FALLBACK;
}

/** Public section headings, navigation and summaries read the same saved copy. */
export function useSectionCopy(key: string) {
  const config = useSiteConfig();
  const { i18n, t } = useTranslation();
  const locale = i18n.resolvedLanguage ?? config.default_locale;
  return {
    title: sectionTitleIn(config, key, locale) ?? t(`siteNav.${key}`),
    summary: descriptionIn(config, key, locale),
  };
}

/** 濾掉關掉的頁面（選單、命令面板用） */
export function enabledSections<T extends SiteSection>(sections: T[], config: SiteConfig): T[] {
  return sections
    .filter((section) => !config.disabled_pages.includes(section.key))
    .map((section) => ({ ...section, caps: englishSectionTitle(section.key, config.page_titles) || section.caps }));
}

export function useEnabledSections(sections: SiteSection[]): SiteSection[] {
  return enabledSections(sections, useSiteConfig());
}

/** 無前綴的路徑（`setup`、`about-site`）屬於哪一個分區 */
export function sectionOfPath(basePath: string): SiteSection | undefined {
  return PAGES.find((s) => s.to === `/${basePath}`);
}

/** 路由的 beforeLoad 用：這一頁被關掉了就回 true（呼叫端丟 notFound） */
export async function isPageDisabled(queryClient: QueryClient, basePath: string): Promise<boolean> {
  const section = sectionOfPath(basePath);
  if (!section) return false;
  const config = await queryClient.query(siteConfigQueryOptions);
  return config.disabled_pages.includes(section.key);
}
