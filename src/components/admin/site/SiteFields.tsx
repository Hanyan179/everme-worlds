import { useState, type ReactNode } from 'react';

import { useAdminT } from '@/i18n/admin-i18n';
import { AdminInput, AdminButton, AdminCheckbox, AdminSwitch } from '../AdminGlass';
import { AdminAdaptiveTabs } from '../AdminFields';
import { SUPPORTED_LOCALES } from '@/lib/locales';
import { LAT_LIMIT, TOGGLE_GROUPS, siteProblems, type Draft } from './siteDraft';
import './SiteFields.css';

// 初次設定與日常管理共用語言、身分與欄目欄位。
// 只管欄位本身；標題、說明、存檔由用的那一邊決定。

type Patch = (p: Partial<Draft>) => void;

export function SiteField({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  // 錯誤放在 label 外面：放裡面的話，欄位的名字（讀屏念的那個）會跟著錯誤訊息一起變
  return (
    <div className="sf-field">
      {/* oxlint-disable-next-line jsx-a11y/label-has-associated-control -- 欄位就包在 label 裡 */}
      <label>
        <span className="sf-label">
          {label}
          {hint && <em> · {hint}</em>}
        </span>
        {children}
      </label>
      {error && (
        <span className="sf-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** 預設語系（單選）與其他開放的語系（核取） */
export function LocaleFields({ draft, patch }: { draft: Draft; patch: Patch }) {
  const { t } = useAdminT();
  const others = SUPPORTED_LOCALES.filter((l) => l !== draft.default_locale);
  return (
    <>
      <div className="sf-locales-default">
        <p className="sf-label">{t('site.lang.defaultLabel')}</p>
        <div className="sf-tabs-wrap">
          <AdminAdaptiveTabs
            label={t('site.lang.defaultLabel')}
            size="md"
            value={draft.default_locale}
            onChange={(l) => patch({ default_locale: l, locales: Array.from(new Set([l, ...draft.locales])) })}
            options={SUPPORTED_LOCALES.map((l) => ({
              value: l,
              label: t(`layout.languageName.${l}`),
              lang: l,
            }))}
          />
        </div>
      </div>
      <fieldset className="sf-locales-more">
        <legend className="sf-label">{t('site.lang.othersLabel')}</legend>
        <div className="sf-checks">
          {others.map((l) => (
            <label key={l} className="sf-check" lang={l} data-checked={draft.locales.includes(l) || undefined}>
              <AdminCheckbox
                size="md"
                aria-label={t('layout.languageName.' + l)}
                checked={draft.locales.includes(l)}
                onCheckedChange={(checked) =>
                  patch({ locales: checked ? [...draft.locales, l] : draft.locales.filter((x) => x !== l) })
                }
              />
              <span>{t(`layout.languageName.${l}`)}</span>
              <code>/{l.toLowerCase()}/</code>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** 站名、作者、網址（唯讀）、介紹、信箱、GitHub。`touched` 之前不顯示錯誤（還沒按過下一步或儲存） */
export function IdentityFields({
  draft,
  patch,
  url,
  touched,
}: {
  draft: Draft;
  patch: Patch;
  url: string;
  touched: boolean;
}) {
  const { t } = useAdminT();
  const problems = touched ? siteProblems(draft) : [];
  const problem = (field: string) => {
    const p = problems.find((x) => x.field === field);
    return p ? t(`site.identity.errors.${p.key}`, { max: 'max' in p ? p.max : undefined }) : undefined;
  };
  return (
    <>
      <SiteField label={t('site.identity.name')} error={problem('name')}>
        <AdminInput value={draft.name} onChange={(e) => patch({ name: e.target.value })} />
      </SiteField>
      <div className="sf-row2">
        <SiteField label={t('site.identity.author')} hint={t('site.identity.authorHint')} error={problem('author')}>
          <AdminInput value={draft.author} onChange={(e) => patch({ author: e.target.value })} />
        </SiteField>
        <SiteField label={t('site.identity.url')}>
          <AdminInput value={url} readOnly />
        </SiteField>
      </div>
      <SiteField label={t('site.identity.description')} error={problem('description')}>
        <AdminInput value={draft.description} onChange={(e) => patch({ description: e.target.value })} />
      </SiteField>
      <div className="sf-row2">
        <SiteField label={t('site.identity.email')} hint={t('site.identity.optional')} error={problem('email')}>
          <AdminInput
            type="email"
            value={draft.email}
            placeholder="hello@example.com"
            onChange={(e) => patch({ email: e.target.value })}
          />
        </SiteField>
        <SiteField label={t('site.identity.github')} hint={t('site.identity.optional')} error={problem('github')}>
          <AdminInput value={draft.github} onChange={(e) => patch({ github: e.target.value })} />
        </SiteField>
      </div>
    </>
  );
}

/** 小數點後一位（約 10 公里）：後端也是存到這裡，大概的城市就好 */
const roundPad = (v: number) => Math.round(v * 10) / 10;

/**
 * 發射台：站長在哪裡。航行日誌的火箭從這裡升空（地面畫這附近的海岸線），收藏頁地球上的琥珀點也在這裡。
 * 填大概的城市就好；「用目前的位置」問瀏覽器要位置，一樣只留一位小數
 */
export function MapCoordinatesField({ draft, patch, touched }: { draft: Draft; patch: Patch; touched: boolean }) {
  const { t } = useAdminT();
  const [locating, setLocating] = useState(false);
  const [locateFailed, setLocateFailed] = useState(false);
  const error =
    touched && siteProblems(draft).some((p) => p.field === 'launch_pad')
      ? t('site.identity.errors.launchPad', { max: LAT_LIMIT })
      : undefined;
  const pad = draft.launch_pad;
  const set = (next: Partial<Draft['launch_pad']>) => patch({ launch_pad: { ...pad, ...next } });
  const locate = () => {
    setLocating(true);
    setLocateFailed(false);
    if (!('geolocation' in navigator)) {
      setLocating(false);
      setLocateFailed(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        set({ lat: roundPad(p.coords.latitude), lon: roundPad(p.coords.longitude) });
      },
      () => {
        setLocating(false);
        setLocateFailed(true);
      },
      { maximumAge: 600_000, timeout: 10_000 },
    );
  };
  // 兩個欄位加一顆按鈕：不能整個包在 SiteField 的 label 裡（label 不能包 label，按鈕也會被當成點欄位）
  return (
    <fieldset className="sf-field sf-pad">
      <legend className="sf-label">
        {t('site.identity.launchPad')}
        <em> · {t('site.identity.launchPadHint')}</em>
      </legend>
      <div className="sf-pad-row">
        <label className="sf-pad-axis">
          <span>{t('site.identity.lat')}</span>
          <AdminInput
            type="number"
            step="0.1"
            min={-LAT_LIMIT}
            max={LAT_LIMIT}
            value={Number.isFinite(pad.lat) ? pad.lat : ''}
            onChange={(e) => set({ lat: e.target.valueAsNumber })}
          />
        </label>
        <label className="sf-pad-axis">
          <span>{t('site.identity.lon')}</span>
          <AdminInput
            type="number"
            step="0.1"
            min={-180}
            max={180}
            value={Number.isFinite(pad.lon) ? pad.lon : ''}
            onChange={(e) => set({ lon: e.target.valueAsNumber })}
          />
        </label>
        <AdminButton size="md" loading={locating} disabled={locating} onClick={locate} className="sf-pad-locate">
          {locating ? t('site.identity.locating') : t('site.identity.locate')}
        </AdminButton>
      </div>
      {locateFailed && <span className="sf-hint">{t('site.identity.locateFailed')}</span>}
      {error && (
        <span className="sf-error" role="alert">
          {error}
        </span>
      )}
    </fieldset>
  );
}

/** Each label spans the row. Only the control receives switch styling. */
export function PageToggles({
  draft,
  patch,
  onHot,
}: {
  draft: Draft;
  patch: Patch;
  onHot?: (key: string | null) => void;
}) {
  const { t } = useAdminT();
  return (
    <>
      {TOGGLE_GROUPS.map((group) => (
        <div key={group.key} className="sf-group" onMouseLeave={() => onHot?.(null)}>
          <h3 className="sf-group-h">{t(`site.pages.${group.key}`)}</h3>
          {group.items.map(({ key }) => {
            const enabled = !draft.disabled_pages.includes(key);
            const id = `sf-page-${key}`;
            return (
              <label key={key} htmlFor={id} className="sf-toggle" onPointerEnter={() => onHot?.(key)}>
                <span className="sf-toggle-copy">
                  <span className="sf-toggle-name" id={`${id}-label`}>
                    {draft.page_titles[key]?.[draft.default_locale]?.trim() || t(`site.descriptions.${key}`)}
                  </span>
                  <span className="sf-toggle-desc" id={`${id}-desc`}>
                    {draft.page_descriptions[key]?.[draft.default_locale]?.trim() || t(`site.pages.desc.${key}`)}
                  </span>
                </span>
                <AdminSwitch
                  id={id}
                  checked={enabled}
                  aria-labelledby={`${id}-label`}
                  aria-describedby={`${id}-desc`}
                  onFocus={() => onHot?.(key)}
                  onBlur={() => onHot?.(null)}
                  onCheckedChange={(checked) =>
                    patch({
                      disabled_pages: checked
                        ? draft.disabled_pages.filter((item) => item !== key)
                        : [...draft.disabled_pages, key],
                    })
                  }
                />
              </label>
            );
          })}
        </div>
      ))}
    </>
  );
}
