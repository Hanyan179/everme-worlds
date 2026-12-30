import { useRef, useState, type ReactNode } from 'react';
import { ArrowRight, FileUp, ShieldCheck } from 'lucide-react';
import type { SkillProfile, SkillSummary, SkillText } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { readSkillDocument, skillSize, topics } from '@/lib/skillDocument';
import { AdminAdaptiveTabs, AdminSelect } from './AdminFields';
import {
  AdminButton,
  AdminCheckbox,
  AdminDialog,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogFooter,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminInput,
  AdminSwitch,
  AdminTextarea,
} from './AdminGlass';
import { copyGuide, type GuideDraft } from './skillLibraryModel';

type Tab = 'basics' | 'usage' | 'connections';

export function EditorFrame({
  title,
  problem,
  busy,
  canSave = true,
  conflict,
  dirty,
  unavailable,
  save,
  cancel,
  copy,
  children,
}: {
  title: string;
  problem: string;
  busy: boolean;
  canSave?: boolean;
  conflict: boolean;
  dirty: boolean;
  unavailable: boolean;
  save: () => void;
  cancel: () => void;
  copy?: () => void;
  children: ReactNode;
}) {
  const { t } = useAdminT();
  const message = conflict ? 'skill_conflict' : problem;
  return (
    <div className="sl-editor">
      <h2>{title}</h2>
      {children}
      <footer className="sl-editor-foot">
        {message ? (
          <p role="alert">{t('skillLibrary.' + message)}</p>
        ) : (
          <output>{dirty ? (unavailable ? t('skillLibrary.memoryOnly') : t('common.applyDraft')) : null}</output>
        )}
        <div className="sl-actions">
          <AdminButton disabled={busy} onClick={cancel}>
            {t(conflict ? 'skills.discard' : 'skillLibrary.cancel')}
          </AdminButton>
          {copy && conflict ? (
            <AdminButton variant="primary" disabled={busy} onClick={copy}>
              {t('skillLibrary.saveCopy')}
            </AdminButton>
          ) : (
            <AdminButton
              variant="primary"
              disabled={busy || !canSave || !dirty || conflict}
              loading={busy}
              onClick={save}
            >
              {t('common.save')}
            </AdminButton>
          )}
        </div>
      </footer>
    </div>
  );
}

export function GuideFields({
  draft,
  catalog,
  locked,
  update,
  panel,
  setPanel,
}: {
  draft: GuideDraft;
  catalog: SkillSummary[];
  locked: boolean;
  update: (entry: SkillText) => void;
  panel: Tab;
  setPanel: (s: Tab) => void;
}) {
  const { t } = useAdminT();
  const { skill } = draft,
    p = skill.profile;
  const bytes = skillSize(skill.instructions);
  const change = (fields: Partial<SkillProfile>) => update({ ...skill, profile: { ...p, ...fields } });
  const choices = catalog.filter((row) => draft.create || row.profile.id !== p.id);
  return (
    <>
      <div className="sl-pane-tabs">
        <AdminAdaptiveTabs<Tab>
          label={t('skillLibrary.section')}
          value={panel}
          onChange={setPanel}
          size="sm"
          options={(['basics', 'usage', 'connections'] as const).map((value) => ({
            value,
            label: t('skillLibrary.' + value),
            count: value === 'connections' ? p.related.length : 0,
          }))}
        />
      </div>
      <fieldset className="sl-fields sl-article" disabled={locked} key={panel}>
        {panel === 'basics' ? (
          <>
            <div className="sl-pair">
              <label className="sl-field">
                <span>{t('skillLibrary.name')}</span>
                <AdminInput maxLength={60} value={p.title} onChange={(e) => change({ title: e.target.value })} />
              </label>
              <label className="sl-field">
                <span>{t('skillLibrary.id')}</span>
                <AdminInput
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  maxLength={64}
                  placeholder="project-review"
                  value={p.id}
                  readOnly={!draft.create}
                  onChange={(e) => change({ id: e.target.value })}
                />
              </label>
            </div>
            <div className="sl-pair">
              <AdminSelect
                label={t('skillLibrary.topic')}
                showLabel
                value={p.topic}
                options={topics.map((value) => ({ value, label: t('skillLibrary.topics.' + value) }))}
                onChange={(value) => change({ topic: topics.find((v) => v === value) ?? p.topic })}
                disabled={locked}
              />
              <AdminSelect
                label={t('skillLibrary.audience')}
                showLabel
                value={p.audience}
                options={['owner', 'developer', 'both'].map((value) => ({
                  value,
                  label: t('skillLibrary.roles.' + value),
                }))}
                onChange={(value) => change({ audience: value === 'both' || value === 'developer' ? value : 'owner' })}
                disabled={locked}
              />
            </div>
            <label className="sl-field">
              <span>{t('skillLibrary.description')}</span>
              <AdminTextarea
                rows={2}
                maxLength={1024}
                value={p.description}
                placeholder={t('skillLibrary.when')}
                onChange={(e) => change({ description: e.target.value })}
              />
            </label>
            <label className="sl-field">
              <span>
                {t('skillLibrary.instructions')}
                <small aria-hidden>{t('skills.length', { bytes: bytes.toLocaleString() })}</small>
              </span>
              <AdminTextarea
                rows={8}
                value={skill.instructions}
                aria-label={t('skillLibrary.instructions')}
                aria-invalid={bytes > 24000}
                placeholder={t('skillLibrary.how')}
                onChange={(e) => update({ ...skill, instructions: e.target.value })}
              />
            </label>
          </>
        ) : panel === 'usage' ? (
          <>
            {(['input', 'output', 'example'] as const).map((key) => (
              <label key={key} className="sl-field">
                <span>{t('skillLibrary.' + key)}</span>
                <AdminTextarea
                  rows={key === 'example' ? 5 : 2}
                  maxLength={key === 'example' ? 1200 : 300}
                  value={p[key]}
                  onChange={(e) => change({ [key]: e.target.value })}
                />
              </label>
            ))}
          </>
        ) : (
          <>
            <div className="sl-checks">
              <label>
                <span>{t('skillLibrary.enabled')}</span>
                <AdminSwitch
                  checked={p.enabled}
                  disabled={locked}
                  aria-label={t('skillLibrary.enabled')}
                  onCheckedChange={(enabled) => change({ enabled, assistant: enabled && p.assistant })}
                />
              </label>
              <label>
                <span>
                  {t('skillLibrary.share')}
                  <small>{t(p.assistant ? 'skillLibrary.shareBody' : 'skillLibrary.privateHelp')}</small>
                </span>
                <AdminSwitch
                  checked={p.assistant}
                  disabled={locked || !p.enabled}
                  aria-label={t('skillLibrary.share')}
                  onCheckedChange={(assistant) => change({ assistant })}
                />
              </label>
            </div>
            <div className="sl-field">
              <span>
                {t('skillLibrary.related')}
                <small>{p.related.length} / 8</small>
              </span>
              <div className="sl-relate">
                {choices.map(({ profile: other }) => {
                  const on = p.related.includes(other.id);
                  return (
                    <label key={other.id}>
                      <AdminCheckbox
                        aria-label={other.title}
                        checked={on}
                        disabled={locked || (!on && p.related.length >= 8)}
                        onCheckedChange={(active) =>
                          change({
                            related: active ? [...p.related, other.id] : p.related.filter((id) => id !== other.id),
                          })
                        }
                      />
                      <span>
                        {other.title}
                        <small>{other.id}</small>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </fieldset>
    </>
  );
}

export function ImportSkill({
  catalog,
  onImport,
  close,
}: {
  catalog: SkillSummary[];
  onImport: (s: SkillText) => void;
  close: () => void;
}) {
  const { t } = useAdminT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const result = text.trim() && !problem ? readSkillDocument(text) : null;
  const error = problem || (result && 'error' in result ? result.error : '');
  const preview = result && 'entry' in result ? copyGuide(result.entry, catalog, true) : null;
  async function read(file: File) {
    setText('');
    setProblem('');
    if (file.size > 65536) {
      setProblem('skill_size');
      return;
    }
    if (!/\.md$/i.test(file.name)) {
      setProblem('skill_file');
      return;
    }
    setBusy(true);
    try {
      setText(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
    } catch {
      setProblem('skill_file');
    } finally {
      setBusy(false);
    }
  }
  return (
    <AdminDialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('skillLibrary.importFile')}</AdminDialogTitle>
          <AdminDialogDescription>{t('skillLibrary.importHelp')}</AdminDialogDescription>
        </AdminDialogHeader>
        <div className="sl-import">
          <input
            ref={inputRef}
            hidden
            type="file"
            accept=".md,text/markdown"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void read(file);
            }}
          />
          <AdminButton size="sm" disabled={busy} onClick={() => inputRef.current?.click()}>
            <FileUp size={15} aria-hidden />
            {t('skillLibrary.chooseFile')}
          </AdminButton>
          <AdminTextarea
            rows={6}
            value={text}
            disabled={busy}
            spellCheck={false}
            aria-label="SKILL.md"
            placeholder={'---\nname: project-review\ndescription: …\n---\n\n…'}
            onChange={(e) => {
              setText(e.target.value);
              setProblem('');
            }}
          />
          {error && <p role="alert">{t('skillLibrary.' + error)}</p>}
          {preview && (
            <div className="sl-preview" aria-live="polite">
              <h3>{preview.profile.title}</h3>
              <code>{preview.profile.id}</code>
              <p>{preview.profile.description}</p>
              <small>
                <ShieldCheck size={15} aria-hidden />
                {t(
                  result && 'ignored' in result && result.ignored
                    ? 'skillLibrary.ignored'
                    : 'skillLibrary.importPrivate',
                )}
              </small>
            </div>
          )}
        </div>
        <AdminDialogFooter>
          <AdminButton onClick={close}>{t('skillLibrary.cancel')}</AdminButton>
          <AdminButton
            variant="primary"
            disabled={!preview || busy}
            onClick={() => {
              if (preview) onImport(preview);
            }}
          >
            {t('skillLibrary.continueEdit')}
            <ArrowRight size={16} aria-hidden />
          </AdminButton>
        </AdminDialogFooter>
      </AdminDialogContent>
    </AdminDialog>
  );
}
