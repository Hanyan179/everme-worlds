import StudyJourneyEditor from './StudyJourneyEditor';
import SectionPreviewFrame from './SectionPreviewFrame';
import { useSectionPreviewing } from './pageDraft';
import type { AboutContent } from '@everme/api-types';
import { useState } from 'react';
import { Link, useRouterState } from '@tanstack/react-router';

import { aboutContentQueryOptions, normalizeAbout } from '@/data/pageContent';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminInput, AdminTextarea, AdminButton } from './AdminGlass';
import AdminLoading from './AdminLoading';
import { SectionHead } from './AdminPage';
import { useAdminSectionAnchor } from './useAdminSectionAnchor';
import { move, replaceAt, usePageDraft, usePageLang } from './pageDraft';
import { I18nInput, LangBar, RowActions, SaveBar } from './pageEditorKit';

// 内容与公开页共用同一份记录；关键词、日期和题记跨语言共用。
/** 技能那一欄：用逗號、頓號或換行隔開 */
const splitItems = (s: string) =>
  s
    .split(/[,，、\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

function KeywordsInput({
  items,
  onChange,
  placeholder,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
}) {
  // Keep the separator while typing; reset, reorder and reload display the actual draft.
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <AdminInput
      value={typing ?? items.join(', ')}
      placeholder={placeholder}
      onChange={(e) => {
        setTyping(e.target.value);
        onChange(splitItems(e.target.value));
      }}
      onBlur={() => setTyping(null)}
    />
  );
}

export default function AboutEditor() {
  const study = useRouterState({ select: (s) => s.location.hash === 'study' });
  return study ? <StudyJourneyEditor /> : <ProfileEditor />;
}
function ProfileEditor() {
  const previewing = useSectionPreviewing();
  const { t } = useAdminT();
  const [lang, setLang] = usePageLang();
  const page = usePageDraft(
    aboutContentQueryOptions,
    '/api/admin/pages/profile',
    (raw) => normalizeAbout(raw as AboutContent),
    t('pageAbout.saved'),
  );
  const { draft, set } = page;
  useAdminSectionAnchor(!page.isPending && !!draft);
  if (page.isPending || !draft) return <AdminLoading />;

  if (previewing) return <SectionPreviewFrame value={{ section: 'about', about: draft }} />;
  return (
    <div className="adm-form pg-editor">
      <LangBar lang={lang} onChange={setLang} content={page.draft} />
      <div className="place-curation-tools">
        <AdminButton asChild size="sm">
          <Link to="/admin/pages" search={{ tab: 'about' }} hash="study">
            {t('profile.worlds.room.title')}
          </Link>
        </AdminButton>
        <AdminButton asChild size="sm">
          <Link to="/admin/site" hash="sfs-identity">
            {t('pageAbout.introSettings')}
          </Link>
        </AdminButton>
      </div>

      <SectionHead
        id="pg-about-chapters"
        action={
          <AdminButton asChild size="sm">
            <Link to="/admin/site" hash="sfs-copy-chronicle">
              {t('pages.editSectionCopy')}
            </Link>
          </AdminButton>
        }
      >
        {t('pageAbout.chaptersHead')}
      </SectionHead>
      <p className="adm-meta">{t('pageAbout.chaptersHint')}</p>
      {draft.chapters.map((c, i) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key
        <div key={i} className="pg-row pg-row-chapter">
          <label className="adm-field pg-year">
            <span className="adm-caps">{t('pageAbout.year')}</span>
            <AdminInput
              value={c.year}
              onChange={(e) => set({ chapters: replaceAt(draft.chapters, i, { year: e.target.value }) })}
              placeholder={t('pageAbout.yearExample')}
            />
          </label>
          <div className="adm-field">
            <span className="adm-caps">{t('pageAbout.title')}</span>
            <I18nInput
              lang={lang}
              label={t('pageAbout.title')}
              value={c.title}
              onChange={(title) => set({ chapters: replaceAt(draft.chapters, i, { title }) })}
            />
          </div>
          <div className="adm-field">
            <span className="adm-caps">{t('pageAbout.subtitle')}</span>
            <I18nInput
              lang={lang}
              label={t('pageAbout.subtitle')}
              value={c.subtitle}
              onChange={(subtitle) => set({ chapters: replaceAt(draft.chapters, i, { subtitle }) })}
            />
          </div>
          <div className="adm-field pg-wide">
            <span className="adm-caps">{t('pageAbout.line')}</span>
            <I18nInput
              lang={lang}
              label={t('pageAbout.line')}
              multiline
              value={c.line}
              onChange={(line) => set({ chapters: replaceAt(draft.chapters, i, { line }) })}
            />
          </div>
          <RowActions
            index={i}
            length={draft.chapters.length}
            name={t('pageAbout.chapterN', { n: i + 1 })}
            onMove={(by) => set({ chapters: move(draft.chapters, i, by) })}
            onRemove={() => set({ chapters: draft.chapters.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <AdminButton
        className="pg-add"
        onClick={() => set({ chapters: [...draft.chapters, { year: '', title: {}, subtitle: {}, line: {} }] })}
      >
        {t('pageAbout.addYear')}
      </AdminButton>

      <SectionHead id="pg-about-skills">{t('pageAbout.skillsHead')}</SectionHead>
      {draft.skills.map((g, i) => (
        // eslint-disable-next-line @eslint-react/no-array-index-key
        <div key={i} className="pg-row">
          <div className="adm-field">
            <span className="adm-caps">{t('pageAbout.group')}</span>
            <I18nInput
              lang={lang}
              label={t('pageAbout.group')}
              value={g.label}
              onChange={(label) => set({ skills: replaceAt(draft.skills, i, { label }) })}
            />
          </div>
          <label className="adm-field pg-wide">
            <span className="adm-caps">{t('pageAbout.items')}</span>
            <KeywordsInput
              items={g.items}
              onChange={(items) => set({ skills: replaceAt(draft.skills, i, { items }) })}
              placeholder={t('pageAbout.itemsExample')}
            />
          </label>
          <RowActions
            index={i}
            length={draft.skills.length}
            name={t('pageAbout.groupN', { n: i + 1 })}
            onMove={(by) => set({ skills: move(draft.skills, i, by) })}
            onRemove={() => set({ skills: draft.skills.filter((_, k) => k !== i) })}
          />
        </div>
      ))}
      <AdminButton className="pg-add" onClick={() => set({ skills: [...draft.skills, { label: {}, items: [] }] })}>
        {t('pageAbout.addGroup')}
      </AdminButton>

      <SectionHead id="pg-about-quote">{t('pageAbout.quoteHead')}</SectionHead>
      <div className="pg-row">
        <label className="adm-field pg-wide">
          <span className="adm-caps">{t('pageAbout.quote')}</span>
          <AdminTextarea
            rows={2}
            value={draft.quote?.text ?? ''}
            onChange={(e) => set({ quote: { text: e.target.value, cite: draft.quote?.cite ?? '' } })}
          />
        </label>
        <label className="adm-field">
          <span className="adm-caps">{t('pageAbout.cite')}</span>
          <AdminInput
            value={draft.quote?.cite ?? ''}
            onChange={(e) => set({ quote: { text: draft.quote?.text ?? '', cite: e.target.value } })}
          />
        </label>
      </div>

      <SaveBar dirty={page.dirty} saving={page.saving} onReset={page.reset} onSave={() => void page.save()} />
    </div>
  );
}
