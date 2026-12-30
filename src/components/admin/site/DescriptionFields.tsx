import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { AdminSelect, AdminAdaptiveTabs } from '../AdminFields';

import { englishSectionTitle } from '@/data/siteSections';
import { useAdminT } from '@/i18n/admin-i18n';
import { loadLocale } from '@/i18n/start-i18n';
import { type Locale } from '@/lib/locales';
import { sectionTitleIn } from '@/lib/siteIdentity';
import { builtinDescription, builtinSectionTitle } from '@/seo/pageSeo';
import { localeLabel } from '../pageLabels';
import { PAGE_TABS } from '../pageTabs';
import { AdminInput, AdminTextarea, AdminButton } from '../AdminGlass';
import { DESCRIBABLE, type Draft } from './siteDraft';

// 介紹文字：各頁在搜尋結果裡的描述，和「關於」選單開頭那一句。站長沒寫的格子用前台字串檔裡的通用句子，
// 那句通用句子就是框裡的提示字，看得到「不寫的話長這樣」。一次編一個語系。

interface Props {
  draft: Draft;
  patch: (p: Partial<Draft>) => void;
  /** 站上有開的語系，第一個是預設語系 */
  locales: readonly string[];
}

export default function DescriptionFields({ draft, patch, locales }: Props) {
  const { t } = useAdminT();
  const [selectedLang, setSelectedLang] = useState<string | null>(null);
  const lang = selectedLang && locales.includes(selectedLang) ? selectedLang : (locales[0] ?? 'zh-TW');
  // 提示字要那個語系的前台字串：切到哪個語系就先載哪個
  const [loaded, setLoaded] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void loadLocale(lang as Locale).then(() => alive && setLoaded(lang));
    return () => {
      alive = false;
    };
  }, [lang]);

  const set = (field: 'page_titles' | 'page_descriptions', page: string, text: string, locale = lang) =>
    patch({
      [field]: {
        ...draft[field],
        [page]: { ...draft[field][page], [locale]: text },
      },
    });

  const pages = DESCRIBABLE;
  const hash = useLocation({ select: (location) => location.hash });
  const navigate = useNavigate();
  const active = pages.find((key) => hash === 'sfs-copy-' + key) ?? pages[0];
  const filled = (l: string) =>
    pages.filter((k) => draft.page_descriptions[k]?.[l]?.trim() || draft.page_titles[k]?.[l]?.trim()).length;

  return (
    <>
      {/* 跟「頁面」的語系同一種小格子；旁邊的數字是這個語系寫了幾格 */}
      <div className="sfs-desc-options">
        <AdminSelect
          label={t('site.settings.section')}
          value={active}
          options={pages.map((value) => ({ value, label: t('site.descriptions.' + value) }))}
          onChange={(value) =>
            void navigate({ hash: 'sfs-copy-' + value, replace: true, resetScroll: false, hashScrollIntoView: false })
          }
        />
        <fieldset className="sfs-desc-langs">
          <legend className="sr-only">{t('pages.whichLocale')}</legend>
          <AdminAdaptiveTabs
            label={t('pages.whichLocale')}
            size="sm"
            value={lang}
            onChange={setSelectedLang}
            options={locales.map((l) => {
              const count = filled(l);
              return {
                value: l,
                label: localeLabel(l),
                lang: l,
                count,
                countText: t('site.descriptions.filled', { count }),
              };
            })}
          />
        </fieldset>
      </div>
      <div className="sfs-desc">
        {pages
          .filter((key) => key === active)
          .map((page) => {
            const editor = page === 'chronicle' ? 'about' : PAGE_TABS.find((tab) => tab.section === page)?.key;
            return (
              <fieldset key={page} id={`sfs-copy-${page}`} className="sfs-copy" data-page-key={page}>
                <legend>{t(`site.descriptions.${page}`)}</legend>
                {page !== 'aboutLead' && (
                  <label className="adm-field">
                    <span className="adm-caps">{t('site.settings.displayName')}</span>
                    <AdminInput
                      lang={lang}
                      maxLength={60}
                      value={draft.page_titles[page]?.[lang] ?? ''}
                      placeholder={loaded === lang ? builtinSectionTitle(page, lang as Locale) : ''}
                      onChange={(e) => set('page_titles', page, e.target.value)}
                    />
                  </label>
                )}
                {page !== 'aboutLead' && lang !== 'en' && (
                  <label className="adm-field">
                    <span className="adm-caps">{t('site.settings.englishName')}</span>
                    <AdminInput
                      lang="en"
                      maxLength={60}
                      value={sectionTitleIn(draft, page, 'en') ?? ''}
                      placeholder={englishSectionTitle(page)}
                      onChange={(e) => set('page_titles', page, e.target.value, 'en')}
                    />
                  </label>
                )}
                <label className="adm-field sfs-desc-row">
                  <span className="adm-caps">{t('site.settings.summary')}</span>
                  <AdminTextarea
                    rows={2}
                    lang={lang}
                    maxLength={300}
                    value={draft.page_descriptions[page]?.[lang] ?? ''}
                    placeholder={loaded === lang ? builtinDescription(page, lang as Locale) : ''}
                    onChange={(e) => set('page_descriptions', page, e.target.value)}
                  />
                </label>
                {editor && (
                  <div>
                    <AdminButton asChild size="sm">
                      <Link
                        to="/admin/pages"
                        search={{ tab: editor }}
                        hash={page === 'chronicle' ? 'pg-about-chapters' : undefined}
                      >
                        {t('site.settings.editEntries', { name: t(`site.descriptions.${page}`) })}
                      </Link>
                    </AdminButton>
                  </div>
                )}
              </fieldset>
            );
          })}
      </div>
    </>
  );
}
