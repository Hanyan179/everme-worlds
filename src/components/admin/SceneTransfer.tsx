import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { SceneIndex, SceneSpec } from '@everme/api-types';
import { Check, Clipboard, Download, FileJson, FolderOpen, LockKeyhole } from 'lucide-react';
import {
  bindTemplate,
  installedTemplate,
  parseTemplate,
  templateOf,
  unrestricted,
  type SceneTemplate,
} from '../../../packages/mcp-server/src/sceneTemplate';
import { useAdminT } from '@/i18n/admin-i18n';
import { adminCategoriesQueryOptions, adminTagsQueryOptions } from '@/data/adminData';
import { personalSceneQuery } from '@/data/studio';
import { categoryChoices } from '@/lib/categoryTree';
import { sceneNameIn } from '@/lib/evermeWorld';
import { collectionScene, isCollectionPlace } from '@/lib/worlds';
import { lookFor } from '@/scenes/catalog';
import { hasCredential } from '@/lib/skillDocument';
import {
  AdminButton,
  AdminCheckbox,
  AdminDialog,
  AdminDialogContent,
  AdminDialogHeader,
  AdminDialogDescription,
  AdminDialogTitle,
  AdminDialogFooter,
  AdminInput,
  AdminTextarea,
} from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { ContentTagPicker, type TagOption } from './ContentTagPicker';
import { useCreateScene } from './sceneDraft';
import { toast } from './adminToast';
import AdminLoading from './AdminLoading';
import './SceneTransfer.css';

const maxSize = 8192;
interface Close {
  onClose: () => void;
}

function TemplateSummary({ template }: { template: SceneTemplate }) {
  const { t, i18n } = useAdminT();
  if (!isCollectionPlace(template.place)) return <p role="alert">{t('studio.external.notInstalled')}</p>;
  const r = template.rule;
  const label = sceneNameIn(collectionScene(template.place, lookFor(template.place, template.look)), i18n.language);
  const facts = [t(r ? 'studio.auto' : 'studio.manual')];
  if (r) {
    if (r.kind) facts.push(t('resources.' + r.kind));
    if (r.media) facts.push(t('resources.' + r.media));
    if (r.status) facts.push(t('resources.' + r.status));
    if (r.category === 'unassigned') facts.push(t('curation.uncategorized'));
    if (r.category === 'local') facts.push(t('studio.external.localFolder'));
    if (r.untagged) facts.push(t('studio.untagged'));
    if (r.tag_count) facts.push(t('studio.external.tags', { count: r.tag_count }));
    if (r.keyword) facts.push(t('studio.external.keyword'));
    facts.push(t('studio.external.limit', { count: r.limit }));
  }
  return (
    <div className="st-preview">
      <FileJson size={20} aria-hidden />
      <div>
        <strong>{label}</strong>
        <span>{facts.join(' · ')}</span>
      </div>
    </div>
  );
}

function saveLocally(value: string) {
  const url = URL.createObjectURL(new Blob([value + '\n'], { type: 'application/json' }));
  try {
    const link = document.createElement('a');
    link.download = 'everme-scene.json';
    link.href = url;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function ExportScene({ id, onClose }: Close & { id: string }) {
  const { t } = useAdminT();
  const [copied, setCopied] = useState('');
  const record = useQuery(personalSceneQuery(id));
  const available = record.data && !record.isError && !record.isFetching && record.data.scene.id === id;
  let template: SceneTemplate | undefined;
  if (available && isCollectionPlace(record.data.scene.place)) {
    try {
      template = templateOf(record.data.scene);
    } catch {
      // A retired or incompatible style must never turn into a raw scene export.
    }
  }
  const snippet = template ? JSON.stringify(template, null, 2) : '';
  return (
    <AdminDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('studio.external.export')}</AdminDialogTitle>
          <AdminDialogDescription>{t('studio.external.exportNote')}</AdminDialogDescription>
        </AdminDialogHeader>
        {template ? (
          <div className="st-stack">
            <TemplateSummary template={template} />
            <p className="st-safety">
              <LockKeyhole size={15} aria-hidden />
              {t('studio.external.privacy')}
            </p>
            <details className="st-json">
              <summary>{t('studio.external.checkFile')}</summary>
              <pre>{snippet}</pre>
            </details>
          </div>
        ) : record.isFetching ? (
          <AdminLoading />
        ) : (
          <p role="alert">{t('studio.unavailable')}</p>
        )}
        <AdminDialogFooter>
          <AdminButton variant="ghost" onClick={onClose}>
            {t('studio.close')}
          </AdminButton>
          <AdminButton
            disabled={!snippet}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(snippet);
                setCopied(snippet);
              } catch {
                toast.error(t('studio.copyError'));
              }
            }}
          >
            {copied === snippet && !!snippet ? <Check size={15} aria-hidden /> : <Clipboard size={15} aria-hidden />}
            {t(copied === snippet && !!snippet ? 'studio.copied' : 'studio.external.copyTemplate')}
          </AdminButton>
          <AdminButton variant="primary" disabled={!snippet} onClick={() => saveLocally(snippet)}>
            <Download size={15} aria-hidden />
            {t('studio.external.download')}
          </AdminButton>
        </AdminDialogFooter>
      </AdminDialogContent>
    </AdminDialog>
  );
}

export function ImportScene({ catalog, onClose }: Close & { catalog: SceneIndex }) {
  const { t } = useAdminT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [template, setTemplate] = useState<SceneTemplate>();
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  async function readFile(f: File) {
    setReading(true);
    try {
      if (f.size > maxSize || !f.name.toLowerCase().endsWith('.json')) throw Error();
      review(await f.text());
    } catch {
      setError(t('studio.external.invalidFile'));
    } finally {
      setReading(false);
    }
  }
  function review(data: string) {
    setTemplate(undefined);
    try {
      if (data.length > maxSize || new TextEncoder().encode(data).length > maxSize) throw Error();
      const value = parseTemplate(JSON.parse(data));
      if (
        !installedTemplate(value, catalog) ||
        !isCollectionPlace(value.place) ||
        (value.look && !lookFor(value.place, value.look))
      ) {
        setError(t('studio.external.notInstalled'));
        return;
      }
      setText('');
      setError('');
      setTemplate(value);
    } catch {
      setError(t('studio.external.invalidFile'));
    }
  }
  return (
    <AdminDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('studio.external.import')}</AdminDialogTitle>
          <AdminDialogDescription>{t('studio.external.importNote')}</AdminDialogDescription>
        </AdminDialogHeader>
        {template ? (
          <Bindings template={template} back={() => setTemplate(undefined)} onClose={onClose} />
        ) : (
          <>
            <div className="st-stack">
              <input
                type="file"
                hidden
                accept=".json,application/json"
                ref={fileRef}
                aria-label={t('studio.external.chooseFile')}
                onChange={(e) => {
                  const f = e.currentTarget.files?.[0];
                  e.currentTarget.value = '';
                  if (f) void readFile(f);
                }}
              />
              <AdminButton loading={reading} onClick={() => fileRef.current?.click()}>
                <FolderOpen size={16} aria-hidden />
                {t('studio.external.chooseFile')}
              </AdminButton>
              <label className="adm-field">
                <span className="adm-caps">{t('studio.external.paste')}</span>
                <AdminTextarea
                  rows={6}
                  value={text}
                  placeholder="everme.scene.v1"
                  disabled={reading}
                  onChange={(e) => {
                    const s = e.target.value;
                    setText(s.length > maxSize ? '' : s);
                    setError(s.length > maxSize ? t('studio.external.invalidFile') : '');
                  }}
                />
              </label>
              {error && (
                <p className="st-error" role="alert">
                  {error}
                </p>
              )}
            </div>
            <AdminDialogFooter>
              <AdminButton variant="ghost" onClick={onClose}>
                {t('taxonomy.cancel')}
              </AdminButton>
              <AdminButton variant="primary" disabled={!text.trim() || reading} onClick={() => review(text)}>
                {t('studio.external.checkTemplate')}
              </AdminButton>
            </AdminDialogFooter>
          </>
        )}
      </AdminDialogContent>
    </AdminDialog>
  );
}
function Bindings({ template, back, onClose }: Close & { template: SceneTemplate; back: () => void }) {
  const { t } = useAdminT();
  const compose = useCreateScene();
  const r = template.rule;
  const cats = useQuery({ ...adminCategoriesQueryOptions, enabled: r?.category === 'local', staleTime: 0 });
  const labels = useQuery({ ...adminTagsQueryOptions, enabled: !!r?.tag_count, staleTime: 0 });
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('');
  const [tags, setTags] = useState<TagOption[]>([]);
  const [term, setTerm] = useState('');
  const [all, setAll] = useState(false);
  const needAll = r !== null && unrestricted(r);
  const sensitive = [name, term].some(hasCredential);
  const missing =
    (r?.category === 'local' && !cats.data?.some((c) => String(c.id) === folder)) ||
    (!!r?.tag_count &&
      (tags.length !== r.tag_count ||
        tags.some((tag) => !labels.data?.some((local) => String(local.id) === tag.value)))) ||
    (r?.keyword === true && !term.trim()) ||
    (needAll && !all);
  const ready = !!name.trim() && !sensitive && !missing;
  function open() {
    if (!ready) return;
    let seed: Partial<SceneSpec>;
    try {
      seed = bindTemplate(
        template,
        r
          ? {
              ...(folder ? { category_id: Number(folder) } : {}),
              tag_ids: tags.map((tag) => Number(tag.value)),
              ...(r.keyword ? { q: term } : {}),
              allow_all: all,
            }
          : { keys: [] },
      );
    } catch {
      toast.error(t('studio.external.invalidFile'));
      return;
    }
    onClose();
    compose({ ...seed, name: name.trim() });
  }
  return (
    <>
      <div className="st-stack">
        <TemplateSummary template={template} />
        <label className="adm-field">
          <span className="adm-caps">{t('studio.name')}</span>
          <AdminInput value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        {r?.category === 'local' && (
          <AdminSelect
            showLabel
            label={t('studio.external.localFolder')}
            options={categoryChoices(cats.data ?? [])}
            value={folder}
            placeholder={t('studio.pickCategory')}
            onChange={setFolder}
          />
        )}
        {!!r?.tag_count && (
          <ContentTagPicker
            label={t('studio.external.tags', { count: r.tag_count })}
            options={(labels.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))}
            selected={tags}
            onChange={(next) => {
              if (next.length <= r.tag_count) setTags(next);
              else toast.info(t('studio.external.tags', { count: r.tag_count }));
            }}
          />
        )}
        {r?.keyword && (
          <label className="adm-field">
            <span className="adm-caps">{t('studio.external.keyword')}</span>
            <AdminInput value={term} maxLength={200} onChange={(e) => setTerm(e.target.value)} />
          </label>
        )}
        {needAll && (
          <label className="st-safety">
            <AdminCheckbox aria-label={t('studio.external.allConfirm')} checked={all} onCheckedChange={setAll} />
            {t('studio.external.allConfirm')}
          </label>
        )}
        {!r && <p className="adm-form-note">{t('studio.external.pickOwn')}</p>}
        {sensitive && (
          <p className="st-error" role="alert">
            {t('skillLibrary.skill_sensitive')}
          </p>
        )}
        {((r?.category === 'local' && cats.isError) || (!!r?.tag_count && labels.isError)) && (
          <p role="alert">{t('profile.readError')}</p>
        )}
        {((r?.category === 'local' && cats.data?.length === 0) ||
          (!!r?.tag_count && labels.data && labels.data.length < r.tag_count)) && (
          <p className="adm-form-note">
            {t('studio.external.missingLabels')}{' '}
            <a href="/admin/categories" target="_blank" rel="noreferrer">
              {t('console.taxonomy')}
            </a>
          </p>
        )}
      </div>
      <AdminDialogFooter>
        <AdminButton variant="ghost" onClick={back}>
          {t('studio.external.reselect')}
        </AdminButton>
        <AdminButton variant="primary" disabled={!ready} onClick={open}>
          {t('studio.external.toEditor')}
        </AdminButton>
      </AdminDialogFooter>
    </>
  );
}
