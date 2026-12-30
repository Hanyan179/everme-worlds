import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { StudyJourney } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { studyEditQuery, studyEditUrl } from '@/data/worlds';
import { studyJourneyQuery } from '@/data/pageContent';
import { useConfirm } from '@/hooks/useConfirm';
import { pickText } from '@/lib/i18nText';
import { AdminButton, AdminTabs } from './AdminGlass';
import { I18nInput, LangBar, SaveBar } from './pageEditorKit';
import { usePageDraft, usePageLang, useSectionPreviewing } from './pageDraft';
import AdminLoading from './AdminLoading';
import './PlaceContents.css';

const panels = ['handset', 'passage', 'dedication'] as const;
export default function StudyJourneyEditor() {
  const { t } = useAdminT(),
    qc = useQueryClient();
  const [lang, setLang] = usePageLang(),
    preview = useSectionPreviewing();
  const { confirm, confirmDialog } = useConfirm();
  const page = usePageDraft(studyEditQuery, studyEditUrl, (raw) => raw as StudyJourney, t('profile.saved'));
  const data = page.draft;
  if (page.isPending) return <AdminLoading />;
  if (!data) return <p role="alert">{t('profile.readError')}</p>;
  const tooLong = panels.some((key) =>
    Object.entries(data[key]).some(([locale, value]) => locale !== '_src' && Array.from(value).length > 72),
  );
  return (
    <div className="adm-form pg-editor study-presentation">
      <div className="adm-row">
        <div className="adm-row-main">
          <h2 className="sf-group-h">{t('profile.worlds.room.title')}</h2>
        </div>
        <AdminButton asChild variant="ghost" size="sm">
          <Link to="/admin/pages" search={{ tab: 'about' }} hash="pg-about-chapters">
            {t('pageAbout.chaptersHead')}
          </Link>
        </AdminButton>
        {!page.dirty && (
          <AdminButton asChild size="sm">
            <a target="_blank" rel="noreferrer" href="/about?space=earth">
              {t('profile.worlds.experience')}
            </a>
          </AdminButton>
        )}
      </div>
      <p className="adm-form-note">{t('profile.worlds.room.description')}</p>
      {preview ? (
        <ol className="profile-entries">
          <li>{t('profile.worlds.room.desk')}</li>
          {data.enabled &&
            panels.map((key) => <li key={key}>{pickText(data[key], lang) || t('profile.worlds.room.' + key)}</li>)}
        </ol>
      ) : (
        <>
          <AdminTabs
            value={data.enabled ? 'voyage' : 'stationary'}
            aria-label={t('profile.worlds.room.title')}
            onValueChange={(value) => page.set({ enabled: value === 'voyage' })}
            options={['stationary', 'voyage'].map((value) => ({ value, label: t('profile.worlds.room.' + value) }))}
          />
          {data.enabled && (
            <>
              <LangBar optional lang={lang} onChange={setLang} content={data} />
              <fieldset className="profile-entries" disabled={page.saving}>
                {panels.map((field) => (
                  <label key={field} className="adm-field">
                    <span className="adm-caps">{t('profile.worlds.room.' + field)}</span>
                    <I18nInput
                      label={t('profile.worlds.room.' + field)}
                      value={data[field]}
                      lang={lang}
                      onChange={(v) => page.set({ [field]: v })}
                    />
                  </label>
                ))}
              </fieldset>
              {tooLong && <p role="alert">{t('profile.worlds.room.limit')}</p>}
            </>
          )}
          <SaveBar
            dirty={page.dirty}
            saving={page.saving}
            saveDisabled={tooLong}
            onReset={page.reset}
            onSave={async () => {
              if (
                !(await confirm({
                  title: t('profile.worlds.room.confirm'),
                  description: t('profile.worlds.room.description'),
                  confirmLabel: t('common.save'),
                  cancelLabel: t('profile.worlds.cancel'),
                }))
              )
                return;
              await page.save();
              await qc.invalidateQueries({ queryKey: studyJourneyQuery.queryKey });
            }}
          />
        </>
      )}
      {confirmDialog}
    </div>
  );
}
