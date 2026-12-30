import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FileUp,
  ListFilter,
  PenLine,
  Plus,
  ScrollText,
  SearchX,
} from 'lucide-react';
import type { SkillCatalog } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { useAdminT } from '@/i18n/admin-i18n';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useConfirm } from '@/hooks/useConfirm';
import { removeSkill, skillCatalogQuery, skillDetailQuery, SkillError, writeSkill } from '@/data/skillLibrary';
import { emptyGuide, skillProblem, topics } from '@/lib/skillDocument';
import {
  AdminBadge,
  AdminButton,
  AdminDropdownMenu,
  AdminDropdownMenuContent,
  AdminDropdownMenuItem,
  AdminDropdownMenuTrigger,
  AdminRowButton,
  AdminSearchInput,
} from './AdminGlass';
import { AdminAdaptiveTabs, AdminSelect } from './AdminFields';
import { PageHead } from './AdminPage';
import AdminLoading from './AdminLoading';
import { useTabDraft } from './useTabDraft';
import { toast } from './adminToast';
import UnsavedGuard from './UnsavedGuard';
import {
  safeGuide,
  type GuideDraft,
  asStyle,
  copyGuide,
  match,
  type AudienceFilter,
  type LibraryFilter,
  type LibraryItem,
} from './skillLibraryModel';
import { SkillReading, SkillMark } from './SkillReading';
import { EditorFrame, GuideFields, ImportSkill } from './SkillEditor';
import { useWritingStyles } from './useWritingStyles';
import { WritingSkillFields } from './WritingSkillsSettings';
import './SkillLibrary.css';
import './WritingSkillsSettings.css';

export default function SkillLibrary({ selectedId }: { selectedId?: string }) {
  const { user, isOwner, loading } = useAuth();
  const { t } = useAdminT();
  if (loading) return <AdminLoading page />;
  if (!isOwner || !user)
    return (
      <div className="adm-page">
        <p role="alert">{t('skillLibrary.ownerOnly')}</p>
      </div>
    );
  return <Catalog key={user.id} owner={user.id} selectedId={selectedId} />;
}

const roles = ['everyone', 'owner', 'developer', 'assistant'] as const;
const sources = ['all', 'builtins', 'custom', 'styles'] as const;
const problems = new Set([
  'skill_duplicate',
  'skill_id',
  'skill_invalid',
  'skill_relation',
  'skill_sensitive',
  'skill_limit',
  'skill_in_use',
  'skill_conflict',
  'skill_missing',
]);
const errorKey = (e: unknown) => (e instanceof SkillError && problems.has(e.code) ? e.code : 'skill_save');
const initial = {
  query: '',
  audience: 'everyone' as AudienceFilter,
  filter: 'all' as LibraryFilter,
  topic: '',
  status: '',
};

function Entries({
  items,
  current,
  select,
  disabled,
}: {
  items: LibraryItem[];
  current?: string;
  select: (id: string) => void;
  disabled: boolean;
}) {
  const { t } = useAdminT();
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-current="true"]');
    const host = listRef.current;
    if (host && el) {
      const box = host.getBoundingClientRect(),
        row = el.getBoundingClientRect();
      if (row.top < box.top || row.bottom > box.bottom)
        host.scrollTop += row.top - box.top - (box.height - row.height) / 2;
    }
  }, [current]);
  function move(e: KeyboardEvent<HTMLButtonElement>, pos: number) {
    const target =
      e.key === 'ArrowDown'
        ? pos + 1
        : e.key === 'ArrowUp'
          ? pos - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : -1;
    if (target < 0 || target >= items.length) return;
    e.preventDefault();
    listRef.current?.querySelectorAll('button')[target]?.focus();
  }
  return (
    <div className="sl-entries" ref={listRef}>
      {items.map((item, index) => {
        const p = item.profile,
          active = current === p.id;
        return (
          <AdminRowButton
            key={p.id}
            className="sl-entry"
            disabled={disabled}
            aria-current={active ? 'true' : undefined}
            onClick={() => select(p.id)}
            onKeyDown={(e) => move(e, index)}
          >
            <SkillMark item={item} />
            <span className="sl-label">
              <span>
                {item.style ? '@' : ''}
                {p.title}
              </span>
              <small>{item.style ? t('skillLibrary.styles') : p.id}</small>
            </span>
            {!p.enabled ? (
              <AdminBadge size="sm" tone="muted">
                {t('skills.off')}
              </AdminBadge>
            ) : active ? (
              <ChevronRight size={16} aria-hidden />
            ) : null}
          </AdminRowButton>
        );
      })}
    </div>
  );
}

function Retry({ message, retry }: { message: string; retry: () => void }) {
  const { t } = useAdminT();
  return (
    <div className="sl-retry">
      <p role="alert">{message}</p>
      <AdminButton size="sm" onClick={retry}>
        {t('common.retryAuto')}
      </AdminButton>
    </div>
  );
}

function Catalog({ owner, selectedId }: { owner: string; selectedId?: string }) {
  const { t } = useAdminT(),
    navigate = useNavigate(),
    cache = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const catalogOptions = skillCatalogQuery(owner);
  const catalog = useQuery(catalogOptions);
  const styles = useWritingStyles(true);
  const [criteria, setCriteria] = useState(initial);
  const mobile = useMediaQuery('(max-width:640px)');
  const [expanded, setExpanded] = useState(false);
  const [draft, stage, unavailable] = useTabDraft<GuideDraft | null>('skill-library', null, safeGuide);
  const [styleMode, setStyleMode] = useState(styles.dirty && !draft);
  const [panel, setPanel] = useState<'basics' | 'usage' | 'connections'>('basics');
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState(false);
  const [importing, setImporting] = useState(false);
  const busy = pending || styles.busy;
  const editing = !!draft || styleMode;
  const locked = busy || editing;
  const { query, audience, filter: source, topic, status } = criteria;
  const narrowed = !!(query || topic || status || source !== 'all' || audience !== 'everyone');
  const guides = catalog.data?.items ?? [];
  const all: LibraryItem[] = [...guides, ...(styles.query.data?.skills.map(asStyle) ?? [])];
  const visible = all.filter((s) => match(s, query, audience, source, topic, status));
  const active = visible.find((s) => s.profile.id === selectedId) ?? visible.at(0);
  const id = active?.profile.id;
  const revision = catalog.data?.revision ?? 0;
  const detail = useQuery({
    ...skillDetailQuery(owner, id ?? '', revision),
    enabled: !!active && !active.style && !editing && !!catalog.data && (!mobile || !!selectedId),
  });
  const mismatch = !!detail.data && revision !== detail.data.revision;
  const { refetch } = catalog;
  useEffect(() => {
    if (mismatch || (detail.error instanceof SkillError && detail.error.status === 404)) void refetch();
  }, [mismatch, detail.error, refetch]);
  const conflict =
    !!draft && (problem === 'skill_conflict' || (!!catalog.data && draft.expected_revision !== revision));
  const current = styles.current;
  const dirty = draft
    ? draft.create ||
      !detail.data ||
      conflict ||
      detail.data.instructions !== draft.skill.instructions ||
      JSON.stringify(detail.data.summary.profile) !== JSON.stringify(draft.skill.profile)
    : styles.dirty;
  const noEntry = !!selectedId && !narrowed && !all.some((item) => item.profile.id === selectedId);
  const listPresent = !selectedId && !editing;
  function change(changes: Partial<typeof initial>) {
    setCriteria((prev) => ({ ...prev, ...changes }));
  }
  function go(key?: string, replace = false) {
    void navigate({ to: '/admin/skills', search: { id: key }, replace, resetScroll: false });
  }
  function jump(key: string) {
    if (!visible.some((item) => item.profile.id === key)) setCriteria(initial);
    go(key);
  }
  function begin(skill = emptyGuide(), create = true) {
    if (!catalog.data || catalog.isError || busy) return;
    const base = create ? revision : detail.data?.revision;
    if (base == null || base !== revision) {
      toast.error(t('skillLibrary.skill_conflict'));
      return;
    }
    stage({ expected_revision: base, skill, create });
    setProblem('');
    setPanel('basics');
    setImporting(false);
  }
  function startStyle(key?: string, body?: string) {
    if (styles.start(key, body === undefined ? undefined : { name: '', instructions: body })) setStyleMode(true);
  }
  function apply(next: SkillCatalog) {
    cache.setQueryData(catalogOptions.queryKey, next);
    setProblem('');
    stage(null);
  }
  async function save() {
    if (!draft || busy || conflict) return;
    const { skill, create, expected_revision } = draft,
      p = skill.profile;
    const duplicate = guides.some((s) =>
      s.profile.id === p.id ? create : s.profile.title.toLowerCase() === p.title.trim().toLowerCase(),
    );
    const code = skillProblem(skill) ?? (duplicate ? 'skill_duplicate' : null);
    if (code) {
      setProblem(code);
      setPanel(code === 'skill_relation' ? 'connections' : 'basics');
      return;
    }
    // Sharing is decided at commit. An imported draft cannot grant access,
    // and a cancelled confirmation leaves all other edits intact.
    if (p.enabled && p.assistant && (create || !guides.find((g) => g.profile.id === p.id)?.profile.assistant)) {
      if (
        !(await confirm({
          title: t('skillLibrary.shareTitle'),
          description: t('skillLibrary.shareBody'),
          confirmLabel: t('skillLibrary.share'),
          cancelLabel: t('skillLibrary.cancel'),
        }))
      )
        return;
    }
    setPending(true);
    try {
      await cache.cancelQueries({ queryKey: catalogOptions.queryKey });
      const next = await writeSkill({ skill, expected_revision }, create);
      apply(next);
      setCriteria(initial);
      go(p.id, true);
      toast.success(t('skillLibrary.saved'));
    } catch (e) {
      const reason = errorKey(e);
      setProblem(reason);
      if (reason === 'skill_conflict' || reason === 'skill_missing') await catalog.refetch();
    } finally {
      setPending(false);
    }
  }
  async function saveAsCopy() {
    if (!draft || busy) return;
    setPending(true);
    const latest = await catalog.refetch();
    setPending(false);
    if (!latest.isSuccess) {
      toast.error(t('skillLibrary.loadError'));
      return;
    }
    const copy = copyGuide(draft.skill, latest.data.items);
    copy.profile.related = copy.profile.related.filter((id) => latest.data.items.some((s) => s.profile.id === id));
    stage({ skill: copy, create: true, expected_revision: latest.data.revision });
    setProblem('');
    setPanel('basics');
  }
  async function cancel() {
    if (busy) return;
    if (
      dirty &&
      !(await confirm({
        title: t('skillLibrary.discardTitle'),
        description: t('skillLibrary.discardBody'),
        confirmLabel: t('skills.discard'),
        cancelLabel: t('skillLibrary.backEdit'),
        danger: true,
      }))
    )
      return;
    if (styleMode && !(await styles.restore())) return;
    setProblem('');
    stage(null);
    setStyleMode(false);
  }
  async function saveStyle() {
    const key = current?.id;
    if (key && (await styles.commit())) {
      setStyleMode(false);
      setCriteria(initial);
      go('style:' + key, true);
    }
  }
  async function remove() {
    if (!active || active.builtin || locked || styles.dirty || !id) return;
    if (
      !(await confirm({
        title: t('skillLibrary.deleteTitle', { title: active.profile.title }),
        description: t('skillLibrary.deleteBody'),
        confirmLabel: t('common.delete'),
        cancelLabel: t('skillLibrary.cancel'),
        danger: true,
      }))
    )
      return;
    if (active.style) {
      if (await styles.commit(active.style.id)) go(undefined, true);
      else toast.error(t('skills.saveError'));
      return;
    }
    setPending(true);
    try {
      await cache.cancelQueries({ queryKey: catalogOptions.queryKey });
      apply(await removeSkill(id, revision));
      go(undefined, true);
      toast.success(t('skillLibrary.deleted'));
    } catch (e) {
      const code = errorKey(e);
      toast.error(t('skillLibrary.' + code));
      if (code === 'skill_conflict' || code === 'skill_missing') await catalog.refetch();
    } finally {
      setPending(false);
    }
  }

  if (!draft && !styles.dirty && !styleMode && !catalog.data) {
    if (catalog.isPending) return <AdminLoading page />;
    return (
      <div className="adm-page">
        <PageHead title={t('nav.writingSkills')} latin="" />
        <Retry message={t('skillLibrary.loadError')} retry={() => void catalog.refetch()} />
      </div>
    );
  }
  const cannotCreate = locked || !catalog.data || catalog.isError || styles.dirty;
  const styleFailure = styles.query.isError;
  const count = t('skillLibrary.results', { visible: visible.length, total: all.length });
  const parts = (
    <div className="sl-audience">
      <AdminSelect
        label={t('skillLibrary.filterAudience')}
        disabled={locked}
        value={audience}
        options={roles.map((value) => ({ value, label: t('skillLibrary.roles.' + value) }))}
        onChange={(value) => change({ audience: roles.find((v) => v === value) ?? 'everyone' })}
      />
    </div>
  );
  return (
    <div className="adm-page sl-library">
      <UnsavedGuard dirty={busy || (!!draft && unavailable) || (styles.dirty && styles.unavailable)} />
      <PageHead
        title={t('nav.writingSkills')}
        latin=""
        meta={t('skillLibrary.subtitle')}
        actions={
          <>
            {parts}
            <AdminButton
              size={mobile ? 'sm' : 'md'}
              iconOnly={mobile}
              aria-label={t('skillLibrary.import')}
              title={t('skillLibrary.import')}
              disabled={cannotCreate}
              onClick={() => setImporting(true)}
            >
              <FileUp size={16} aria-hidden />
              {!mobile && t('skillLibrary.import')}
            </AdminButton>
            <AdminDropdownMenu>
              <AdminDropdownMenuTrigger asChild>
                <AdminButton size={mobile ? 'sm' : 'md'} variant="primary" disabled={cannotCreate}>
                  <Plus size={17} aria-hidden />
                  {t('skillLibrary.new')}
                  <ChevronDown size={14} aria-hidden />
                </AdminButton>
              </AdminDropdownMenuTrigger>
              <AdminDropdownMenuContent align="end">
                <AdminDropdownMenuItem onSelect={() => begin()}>
                  <ScrollText size={16} aria-hidden />
                  {t('skillLibrary.newGuide')}
                </AdminDropdownMenuItem>
                <AdminDropdownMenuItem disabled={styleFailure || !styles.query.data} onSelect={() => startStyle()}>
                  <PenLine size={16} aria-hidden />
                  {t('skills.add')}
                </AdminDropdownMenuItem>
              </AdminDropdownMenuContent>
            </AdminDropdownMenu>
          </>
        }
      />
      {catalog.isError && <Retry message={t('skillLibrary.loadError')} retry={() => void catalog.refetch()} />}
      {styleFailure && <Retry message={t('skills.loadError')} retry={() => void styles.query.refetch()} />}
      {styles.dirty && !editing && (
        <div className="sl-retry">
          <AdminButton onClick={() => setStyleMode(true)}>{t('skillLibrary.resumeStyle')}</AdminButton>
        </div>
      )}
      <div className="sl-work" data-view={listPresent ? 'list' : editing ? 'edit' : 'read'}>
        <section className="adm-sheet sl-index" aria-label={t('skillLibrary.list')}>
          <div className="sl-filters">
            <div className="sl-search">
              <AdminSearchInput
                fullWidth
                label={t('skillLibrary.search')}
                disabled={locked}
                value={query}
                placeholder={t('skillLibrary.search')}
                onValueChange={(v) => change({ query: v })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') change({ query: '' });
                  if (e.key === 'Enter' && active) jump(active.profile.id);
                }}
              />
              <AdminButton
                iconOnly
                title={t('skillLibrary.filters')}
                aria-label={t('skillLibrary.filters')}
                disabled={locked}
                aria-expanded={expanded}
                variant={topic || status ? 'primary' : 'secondary'}
                onClick={() => setExpanded(!expanded)}
              >
                <ListFilter size={17} aria-hidden />
              </AdminButton>
            </div>
            {expanded && (
              <div className="sl-extra">
                <AdminSelect
                  size="sm"
                  label={t('skillLibrary.topic')}
                  options={[
                    { value: '', label: t('skillLibrary.allTopics') },
                    ...topics.map((value) => ({ value, label: t('skillLibrary.topics.' + value) })),
                  ]}
                  value={topic}
                  onChange={(v) => change({ topic: v })}
                  disabled={locked}
                />
                <AdminSelect
                  size="sm"
                  label={t('skillLibrary.status')}
                  options={[
                    { value: '', label: t('skillLibrary.allStatus') },
                    ...['enabled', 'disabled'].map((value) => ({ value, label: t('skillLibrary.' + value) })),
                  ]}
                  value={status}
                  onChange={(v) => change({ status: v })}
                  disabled={locked}
                />
              </div>
            )}
            <div className="sl-list-choices">
              {parts}
              <AdminAdaptiveTabs
                size="sm"
                value={source}
                options={sources.map((value) => ({
                  value,
                  label: t(value === 'all' && mobile ? 'skillLibrary.allSources' : 'skillLibrary.' + value),
                }))}
                label={t('skillLibrary.source')}
                onChange={(v) => change({ filter: v })}
                disabled={locked}
              />
            </div>
          </div>
          {!visible.length && (!catalog.data || styles.query.isPending) ? (
            <AdminLoading />
          ) : visible.length ? (
            <Entries
              items={visible}
              current={draft?.create || noEntry ? undefined : id}
              select={jump}
              disabled={locked}
            />
          ) : (
            <div className="sl-empty">
              <SearchX size={25} />
              <span>{t('skillLibrary.noResults')}</span>
            </div>
          )}
          <footer>
            <output>{count}</output>
            {narrowed ? (
              <AdminButton size="sm" variant="ghost" disabled={locked} onClick={() => setCriteria(initial)}>
                {t('skillLibrary.reset')}
              </AdminButton>
            ) : (
              <span>{t('skillLibrary.builtinCount', { count: guides.filter((s) => s.builtin).length })}</span>
            )}
          </footer>
        </section>
        <section className="adm-sheet sl-reading" aria-label={t('skillLibrary.detail')}>
          {!editing && (
            <div className="sl-back">
              <AdminButton variant="ghost" size="sm" onClick={() => go()}>
                <ArrowLeft size={16} aria-hidden />
                {t('skillLibrary.list')}
              </AdminButton>
            </div>
          )}
          {draft ? (
            <EditorFrame
              title={t(draft.create ? 'skillLibrary.newGuide' : 'skillLibrary.editGuide')}
              problem={!safeGuide(draft) ? 'skill_sensitive' : problem}
              busy={busy}
              canSave={!!catalog.data && !catalog.isError && safeGuide(draft)}
              dirty={dirty}
              conflict={conflict}
              unavailable={unavailable}
              save={() => void save()}
              cancel={() => void cancel()}
              copy={() => void saveAsCopy()}
            >
              <GuideFields
                draft={draft}
                catalog={guides}
                panel={panel}
                setPanel={setPanel}
                locked={busy || conflict}
                update={(skill) => {
                  if (!busy && !conflict) {
                    stage({ ...draft, skill });
                    setProblem('');
                  }
                }}
              />
            </EditorFrame>
          ) : styleMode ? (
            <EditorFrame
              title={t('skillLibrary.editStyle')}
              problem={styles.problem}
              busy={busy}
              canSave={!!styles.query.data && !styleFailure && styles.problem !== 'skill_sensitive'}
              dirty={styles.dirty}
              conflict={styles.conflict}
              unavailable={styles.unavailable}
              save={() => void saveStyle()}
              cancel={() => void cancel()}
            >
              <fieldset className="sl-fields sl-article" disabled={busy}>
                <WritingSkillFields editor={styles} />
              </fieldset>
            </EditorFrame>
          ) : !catalog.data || (styles.query.isPending && selectedId?.startsWith('style:')) ? (
            <AdminLoading />
          ) : noEntry ? (
            <div className="sl-empty">
              <span>{t('skillLibrary.skill_missing')}</span>
              <AdminButton onClick={() => go()}>{t('skillLibrary.list')}</AdminButton>
            </div>
          ) : !active ? (
            <div className="sl-empty">
              <SearchX size={25} />
              <span>{t('skillLibrary.noResults')}</span>
              <AdminButton
                onClick={() => {
                  setCriteria(initial);
                  go();
                }}
              >
                {t('skillLibrary.reset')}
              </AdminButton>
            </div>
          ) : !active.style && (detail.isError || mismatch) ? (
            <Retry
              message={t('skillLibrary.loadError')}
              retry={() => void Promise.all([catalog.refetch(), detail.refetch()])}
            />
          ) : !active.style && !detail.data ? (
            <AdminLoading />
          ) : (
            <SkillReading
              key={id}
              item={active}
              items={all}
              detail={detail.data}
              open={jump}
              locked={locked || styles.dirty || catalog.isError}
              edit={() => {
                if (active.style) startStyle(active.style.id);
                else if (detail.data) begin({ profile: active.profile, instructions: detail.data.instructions }, false);
              }}
              clone={(skill) => begin(copyGuide(skill, guides))}
              createStyle={(body) => startStyle(undefined, body)}
              remove={() => void remove()}
            />
          )}
        </section>
      </div>
      {confirmDialog}
      {importing && (
        <ImportSkill catalog={guides} close={() => setImporting(false)} onImport={(guide) => begin(guide)} />
      )}
    </div>
  );
}
