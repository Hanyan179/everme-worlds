import { useTabDraft } from '@/components/admin/useTabDraft';
import { useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { Globe, ChevronRight } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from '../adminToast';
import type { SiteConfig } from '@everme/api-types';

import {
  AdminBadge,
  AdminRowButton,
  AdminAlertDialog,
  AdminAlertDialogAction,
  AdminAlertDialogCancel,
  AdminAlertDialogContent,
  AdminAlertDialogDescription,
  AdminAlertDialogFooter,
  AdminAlertDialogHeader,
  AdminAlertDialogTitle,
} from '../AdminGlass';
import { AdminAdaptiveTabs } from '../AdminFields';
import { siteConfigQueryOptions } from '@/data/siteConfig';
import { at, useAdminT } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import { jsonAuthHeaders } from '@/lib/authToken';
import { setLocaleConfig } from '@/lib/locales';
import AdminLoading from '../AdminLoading';
import { PageHead, SectionHead } from '../AdminPage';
import { SaveBar } from '../pageEditorKit';
import UnsavedGuard from '../UnsavedGuard';
import DescriptionFields from './DescriptionFields';
import { IdentityFields, LocaleFields, PageToggles } from './SiteFields';
import { draftOf, siteFieldChanged, siteProblems, TOGGLE_GROUPS, type Draft } from './siteDraft';
import './SiteSettings.css';

// Sections share one revision and one save operation. Preserve existing fragment links.
const sections = [
  ['identity', ['name', 'author', 'description', 'email', 'github']],
  ['locales', ['default_locale', 'locales']],
  ['pages', ['disabled_pages']],
  ['descriptions', ['page_titles', 'page_descriptions']],
] as const satisfies readonly (readonly [string, readonly (keyof Draft)[]])[];
type Area = (typeof sections)[number][0];
const optionalPages = TOGGLE_GROUPS.flatMap((group) => group.items);
function changedSections(draft: Draft, base: Draft) {
  return sections.filter(([, fields]) => fields.some((field) => siteFieldChanged(field, draft, base)));
}

export default function SiteSettings() {
  const { t } = useAdminT();
  const queryClient = useQueryClient();
  const { data: config, isPending } = useQuery(siteConfigQueryOptions);
  const [edited, setEdited, draftUnavailable] = useTabDraft<Draft | null>('site', null);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const hash = useLocation({ select: (location) => location.hash });
  const navigate = useNavigate();
  const area = hash.startsWith('sfs-copy-')
    ? 'descriptions'
    : (sections.find(([key]) => hash === 'sfs-' + key)?.[0] ?? 'identity');
  const show = (key: Area) =>
    void navigate({ hash: 'sfs-' + key, replace: true, resetScroll: false, hashScrollIntoView: false });

  if (isPending) return <AdminLoading page />;
  if (!config?.name)
    return (
      <p className="adm-form-note" role="alert">
        {t('common.offline')}
      </p>
    );
  const base = draftOf(config);
  const draft = edited ?? base;
  const pending = changedSections(draft, base);
  const dirty = pending.length > 0;
  // A restored tab may still contain edits from the retired appearance
  // panel. Keep them in this tab, outside the visible sections and PUT.
  const hasLegacyEdits =
    edited &&
    (edited.theme !== base.theme ||
      edited.launch_pad.lat !== base.launch_pad.lat ||
      edited.launch_pad.lon !== base.launch_pad.lon);
  const keepLegacy = (next: Draft) =>
    hasLegacyEdits ? { ...next, theme: draft.theme, launch_pad: draft.launch_pad } : null;
  const patch = (p: Partial<Draft>) =>
    setEdited((previous) => {
      const next = { ...(previous ?? base), ...p };
      return changedSections(next, base).length ? next : keepLegacy(base);
    });
  const host = config.url.replace(/^https?:\/\//, '');

  const save = async () => {
    if (!Number.isSafeInteger(draft.expected_revision) || draft.expected_revision !== base.expected_revision) {
      toast.error(t('errors.site_conflict'));
      return;
    }
    setSaving(true);
    try {
      // Submit only listed sections. In particular, never resend a retired or unknown field from tab storage.
      const changes = Object.fromEntries(pending.flatMap(([, fields]) => fields.map((key) => [key, draft[key]])));
      const res = await fetch('/api/admin/site/config', {
        method: 'PUT',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ ...changes, expected_revision: draft.expected_revision }),
      });
      const body = (await res.json().catch(() => ({}))) as SiteConfig & { error?: string };
      if (res.status === 409) {
        toast.error(t('errors.site_conflict'));
        await queryClient.invalidateQueries({ queryKey: siteConfigQueryOptions.queryKey });
        return;
      }
      if (!res.ok) {
        toast.error(apiErrorText(body, at, 'errors', t('common.saveFailed', { status: res.status })));
        return;
      }
      queryClient.setQueryData(siteConfigQueryOptions.queryKey, body);
      // 語系列（後台編輯器的語系分頁、譯名欄）讀的是這一份，存好就跟上
      setLocaleConfig(body.default_locale, body.locales);
      setEdited(keepLegacy(draftOf(body)));
      setTouched(false);
      toast.success(t('site.settings.saved'));
    } catch {
      toast.error(t('common.offline'));
    } finally {
      setSaving(false);
    }
  };

  const trySave = () => {
    setTouched(true);
    const problem = siteProblems({ ...draft, launch_pad: base.launch_pad }).at(0);
    if (problem) {
      show('identity');
      requestAnimationFrame(() =>
        document.querySelector<HTMLInputElement>('.sfs-section:not([hidden]) .sf-field:has(.sf-error) input')?.focus(),
      );
      toast.error(t('site.settings.invalid'));
      return;
    }
    if (draft.default_locale !== config.default_locale) setConfirming(true);
    else void save();
  };

  const langName = (l: string) => t(`layout.languageName.${l}`);

  return (
    <div className="adm-page sfs">
      <PageHead
        title={t('site.settings.title')}
        latin={t('site.settings.latin')}
        actions={
          <div className="sfs-section-tabs" inert={saving}>
            <AdminAdaptiveTabs<Area>
              value={area}
              onChange={show}
              label={t('site.settings.area')}
              disabled={saving}
              options={sections.map(([key]) => ({ value: key, label: t('site.settings.' + key + 'Head') }))}
            />
          </div>
        }
      />
      <div className="sfs-grid">
        <div className="adm-sheet sfs-body" inert={saving}>
          <section className="sfs-section" hidden={area !== 'identity'} aria-labelledby="sfs-identity">
            <SectionHead id="sfs-identity">{t('site.settings.identityHead')}</SectionHead>
            <IdentityFields draft={draft} patch={patch} url={config.url} touched={touched} />
          </section>

          <section className="sfs-section" hidden={area !== 'locales'} aria-labelledby="sfs-locales">
            <SectionHead id="sfs-locales">{t('site.settings.localesHead')}</SectionHead>
            <LocaleFields draft={draft} patch={patch} />
          </section>

          <section className="sfs-section" hidden={area !== 'pages'} aria-labelledby="sfs-pages">
            <SectionHead id="sfs-pages">{t('site.settings.pagesHead')}</SectionHead>
            <div className="sfs-pages">
              <PageToggles draft={draft} patch={patch} />
            </div>
          </section>

          <section className="sfs-section" hidden={area !== 'descriptions'} aria-labelledby="sfs-descriptions">
            <SectionHead id="sfs-descriptions">{t('site.settings.descriptionsHead')}</SectionHead>
            <DescriptionFields
              draft={draft}
              patch={patch}
              locales={[draft.default_locale, ...draft.locales.filter((l) => l !== draft.default_locale)]}
            />
          </section>
        </div>
        <aside className="adm-sheet sfs-overview" aria-label={t('site.settings.overview')}>
          <h2>
            {t('site.settings.overview')}
            {dirty && (
              <AdminBadge tone="warning" size="sm">
                {t('site.settings.draft')}
              </AdminBadge>
            )}
          </h2>
          <div className="sfs-host">
            <Globe size={20} aria-hidden />
            <div>
              <strong>{draft.name.trim() || '—'}</strong>
              <span>{host}</span>
            </div>
          </div>
          <dl>
            <div>
              <dt>{t('site.lang.defaultLabel')}</dt>
              <dd>{langName(draft.default_locale)}</dd>
            </div>
            <div>
              <dt>{t('site.settings.openLocales')}</dt>
              <dd>{draft.locales.length}</dd>
            </div>
            <div>
              <dt>{t('site.settings.enabled')}</dt>
              <dd>
                {optionalPages.filter((p) => !draft.disabled_pages.includes(p.key)).length} / {optionalPages.length}
              </dd>
            </div>
          </dl>
          {pending.length > 0 && (
            <div className="sfs-changes">
              <h3>{t('site.settings.changes')}</h3>
              {pending.map(([key]) => (
                <AdminRowButton key={key} type="button" disabled={saving} onClick={() => show(key)}>
                  {t('site.settings.' + key + 'Head')}
                  <ChevronRight size={14} aria-hidden />
                </AdminRowButton>
              ))}
            </div>
          )}
          {hasLegacyEdits && <span className="adm-form-note">{t('site.settings.legacy')}</span>}
        </aside>
      </div>
      <SaveBar
        cleanLabel={t('site.settings.clean')}
        pendingLabel={
          pending.length > 1
            ? t('site.settings.pending', { count: pending.length })
            : draftUnavailable
              ? undefined
              : t('common.applyDraft')
        }
        dirty={dirty}
        saving={saving}
        onReset={() => {
          setEdited(keepLegacy(base));
          setTouched(false);
        }}
        onSave={trySave}
      />
      <UnsavedGuard dirty={dirty && draftUnavailable} />

      <AdminAlertDialog open={confirming} onOpenChange={setConfirming}>
        <AdminAlertDialogContent>
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>{t('site.settings.confirmTitle')}</AdminAlertDialogTitle>
            <AdminAlertDialogDescription>
              {t('site.settings.confirmDesc', {
                from: langName(config.default_locale),
                to: langName(draft.default_locale),
                host,
                fromPrefix: config.default_locale.toLowerCase(),
                toPrefix: draft.default_locale.toLowerCase(),
              })}
            </AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel>{t('site.settings.cancel')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction action={save}>{t('site.settings.confirmOk')}</AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
    </div>
  );
}
