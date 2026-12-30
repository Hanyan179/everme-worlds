import { useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  ChevronRight,
  Ellipsis,
  ListFilter,
  PanelsTopLeft,
  Plus,
  Shapes,
  Trash2,
} from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useLocation } from '@tanstack/react-router';
import type { ProjectRegister, ProductKind } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { PROJECT_REGISTER_URL, projectRegisterQuery, productForm, type ProductForm } from '@/data/projectRegister';
import { productsQuery } from '@/data/profilePages';
import { useConfirm } from '@/hooks/useConfirm';
import { useAdminT } from '@/i18n/admin-i18n';
import { ContentTagPicker, TagFilterField, type TagFilter } from './ContentTagPicker';
import { adminTagsQueryOptions } from '@/data/adminData';
import {
  AdminBadge,
  AdminButton,
  AdminRowButton,
  AdminInput,
  AdminSearchInput,
  AdminTabs,
  AdminDropdownMenu,
  AdminDropdownMenuContent,
  AdminDropdownMenuTrigger,
  AdminDropdownMenuItem,
} from './AdminGlass';
import { AdminAdaptiveTabs } from './AdminFields';
import { move, replaceAt, usePageDraft, useSectionPreviewing } from './pageDraft';
import { SaveBar } from './pageEditorKit';
import AdminLoading from './AdminLoading';
import AdminLoadError from './AdminLoadError';
import ProductDisplayFields from './ProductDisplayFields';
import ProductDocumentsFields, { emptyProductDocs } from './ProductDocumentsFields';
import SectionPreviewFrame from './SectionPreviewFrame';
import './ProjectRegister.css';

type Panel = 'basic' | 'docs' | 'links';
type Filter = 'all' | 'visible' | 'hidden';
const initialFilter: TagFilter = { tags: [], tag_mode: 'all' };
const marks = { enterprise: Building2, personal: BriefcaseBusiness, interactive: Shapes };
function Mark({ kind }: { kind: ProductKind }) {
  const Icon = marks[kind];
  return (
    <span className="project-mark" data-kind={kind}>
      <Icon size={18} aria-hidden />
    </span>
  );
}

export default function ProjectRegisterEditor() {
  const { t } = useAdminT(),
    qc = useQueryClient(),
    { isOwner } = useAuth();
  const { confirm, confirmDialog } = useConfirm();
  const preview = useSectionPreviewing();
  const navigate = useNavigate();
  const hash = useLocation({ select: (s) => s.hash });
  const active = /^project-([a-z0-9_-]+)$/i.exec(hash)?.[1];
  const [term, setTerm] = useState('');
  const [filter, setFilter] = useState<TagFilter>(initialFilter);
  const [state, setState] = useState<Filter>('all');
  const [tagOpen, setTagOpen] = useState(false);
  const [showList, setShowList] = useState(false);
  const [panel, setPanel] = useState<Panel>('basic');
  const [importing, setImporting] = useState(false);
  const rosterRef = useRef<HTMLUListElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const focusNewRef = useRef(false);
  const switchingRef = useRef(false);
  const detailRef = useRef<HTMLDivElement>(null);
  const returnRef = useRef<string | undefined>(undefined);
  const tags = useQuery({ ...adminTagsQueryOptions, enabled: isOwner });
  const options = (tags.data ?? []).map((tag) => ({ label: tag.name, value: String(tag.id) }));
  const page = usePageDraft(
    { ...projectRegisterQuery, enabled: isOwner },
    PROJECT_REGISTER_URL,
    (raw) => productForm(raw as ProjectRegister),
    t('projects.saved'),
  );
  const projects = page.draft?.projects ?? [];
  const query = term.toLocaleLowerCase().trim();
  const matches = projects
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => {
      const contains = (name: string) => options.some((o) => o.label === name && p.tag_ids?.includes(Number(o.value)));
      return (
        (!query || p.name.toLocaleLowerCase().includes(query)) &&
        (state === 'all' || (state === 'visible') === !!p.showcase?.published) &&
        (!filter.tags.length || (filter.tag_mode === 'all' ? filter.tags.every(contains) : filter.tags.some(contains)))
      );
    });
  const current = matches.find(({ p }) => p.id === active) ?? matches.at(0);
  const chosen = current?.p.id;
  const rank = current?.i;
  const busy = page.saving || importing;
  const filtered = Boolean(query || filter.tags.length || state !== 'all');
  const single = projects.length < 2 && !filtered && !showList;
  const visible = matches.filter(({ p }) => p.showcase?.published).length;
  const select = (id?: string) => {
    switchingRef.current = showList;
    setShowList(false);
    if (id !== chosen) setPanel('basic');
    void navigate({
      to: '/admin/pages',
      search: { tab: 'products' },
      hash: id ? 'project-' + id : '',
      replace: true,
      resetScroll: false,
      hashScrollIntoView: false,
    });
  };
  const clear = () => {
    setState('all');
    setFilter(initialFilter);
    setTerm('');
  };
  const add = () => {
    const id = crypto.randomUUID();
    clear();
    setPanel('basic');
    setTagOpen(false);
    focusNewRef.current = true;
    page.set({ projects: [...projects, { id, name: '', showcase: null, tag_ids: [] }] });
    select(id);
  };
  useLayoutEffect(() => {
    const area = rosterRef.current;
    const row = area?.querySelector<HTMLElement>('[aria-current="true"]');
    if (row && area) {
      const box = area.getBoundingClientRect(),
        top = row.getBoundingClientRect();
      if (top.top < box.top) area.scrollTop += top.top - box.top;
      if (top.bottom > box.bottom) area.scrollTop += top.bottom - box.bottom;
    }
    if (switchingRef.current) {
      const target = showList ? row : detailRef.current?.querySelector<HTMLElement>('.project-switch button');
      target?.focus({ preventScroll: true });
      if (!showList && detailRef.current && detailRef.current.getBoundingClientRect().top < 56)
        detailRef.current.scrollIntoView({ block: 'start', behavior: 'instant' });
      switchingRef.current = false;
    }
    if (focusNewRef.current && chosen) {
      editorRef.current?.querySelector<HTMLInputElement>('[data-project-name]')?.focus({ preventScroll: true });
      focusNewRef.current = false;
    }
  }, [chosen, rank, showList, preview]);
  if (!isOwner) return <p role="alert">{t('projects.ownerOnly')}</p>;
  if (page.isPending) return <AdminLoading />;
  if (!page.draft)
    return (
      <AdminLoadError
        title={t('nav.projects')}
        busy={page.saving}
        retry={() => qc.invalidateQueries({ queryKey: projectRegisterQuery.queryKey })}
      />
    );
  if (preview)
    return (
      <SectionPreviewFrame
        value={{
          section: 'products',
          active: chosen ?? '',
          products: projects.map((p) => ({
            id: p.id,
            name: p.name,
            kind: p.showcase?.kind ?? 'personal',
            summary: p.showcase?.summary ?? '',
            links: p.showcase?.links ?? [],
            published: p.showcase?.published ?? false,
            documents: p.showcase?.documents ?? emptyProductDocs,
          })),
        }}
      />
    );
  const update = (i: number, patch: Partial<ProductForm>) => page.set({ projects: replaceAt(projects, i, patch) });
  const p = current?.p;
  const show = p?.showcase ?? { kind: 'personal' as const, summary: '', links: [], published: false };
  const name = (p?.name ?? '').trim() || t('projects.untitled');
  const remove = async (i: number) => {
    const approved = await confirm({
      title: t('projects.removeTitle', { name }),
      description: t('projects.removeDescription'),
      confirmLabel: t('common.delete'),
      cancelLabel: t('profile.worlds.cancel'),
      danger: true,
    });
    if (!approved) return;
    const next = projects.filter((_, j) => i !== j);
    page.set({ projects: next });
    select(next[Math.min(next.length - 1, i)]?.id);
  };
  const saved = page.saved?.projects ?? [];
  const changed = new Set(
    projects.filter((entry, i) => JSON.stringify(entry) !== JSON.stringify(saved[i])).map((row) => row.id),
  );
  const save = async () => {
    await page.save(confirm);
    await Promise.all(
      [
        productsQuery.queryKey,
        ['worlds'],
        adminTagsQueryOptions.queryKey,
        ['admin', 'content-options'],
        projectRegisterQuery.queryKey,
      ].map((queryKey) => qc.invalidateQueries({ queryKey })),
    );
  };
  return (
    <div className="project-register" data-list={showList || undefined} data-single={single || undefined}>
      {confirmDialog}
      {!single && (
        <aside className="project-master" aria-label={t('projects.list')}>
          <div className="project-list-head">
            <div className="project-return">
              <AdminButton
                size="sm"
                variant="ghost"
                onClick={() => {
                  clear();
                  select(returnRef.current);
                }}
              >
                <ArrowLeft size={15} aria-hidden />
                {t('projects.backToEditor')}
              </AdminButton>
            </div>
            <div className="project-label">
              <h2>
                {t('projects.list')} <small>{projects.length}</small>
              </h2>
              <AdminButton
                variant="primary"
                size="sm"
                icon={<Plus size={15} aria-hidden />}
                disabled={busy}
                onClick={add}
              >
                {t('projects.add')}
              </AdminButton>
            </div>
            <div className="project-search">
              <AdminSearchInput
                fullWidth
                value={term}
                onValueChange={setTerm}
                label={t('projects.lookup')}
                placeholder={t('projects.lookup')}
                disabled={busy}
              />
              <AdminButton
                iconOnly
                aria-pressed={tagOpen}
                aria-expanded={tagOpen}
                aria-controls="project-tag-filters"
                aria-label={t('projects.filterTags')}
                disabled={busy}
                onClick={() => setTagOpen((v) => !v)}
              >
                <ListFilter size={17} aria-hidden />
              </AdminButton>
            </div>
            {(tagOpen || !!filter.tags.length) && (
              <div id="project-tag-filters">
                <TagFilterField value={filter} options={tags.data ?? []} onChange={setFilter} />
              </div>
            )}
            <AdminTabs<Filter>
              size="sm"
              value={state}
              aria-label={t('projects.display')}
              onValueChange={setState}
              options={(['all', 'visible', 'hidden'] as const).map((value) => ({
                value,
                label: t('projects.' + value),
                disabled: busy,
              }))}
            />
          </div>
          {matches.length ? (
            <ul className="project-options" ref={rosterRef}>
              {matches.map(({ p: item }) => (
                <li key={item.id}>
                  <AdminRowButton
                    type="button"
                    className="project-option"
                    aria-current={item.id === chosen}
                    disabled={busy}
                    onClick={() => select(item.id)}
                  >
                    <Mark kind={item.showcase?.kind ?? 'personal'} />
                    <span className="project-caption">
                      <strong>{item.name || t('projects.untitled')}</strong>
                      <small>
                        {t('profile.kinds.' + (item.showcase?.kind ?? 'personal'))} ·{' '}
                        {t(item.showcase?.published ? 'projects.visible' : 'projects.hidden')}
                      </small>
                    </span>
                    {changed.has(item.id) ? (
                      <span className="adm-meta">{t('projects.edited')}</span>
                    ) : (
                      <ChevronRight size={15} aria-hidden />
                    )}
                  </AdminRowButton>
                </li>
              ))}
            </ul>
          ) : (
            <div className="project-blank">
              <p>{t(filtered ? 'projects.noMatch' : 'projects.noProjects')}</p>
              {filtered && (
                <AdminButton size="sm" onClick={clear}>
                  {t('console.clear')}
                </AdminButton>
              )}
            </div>
          )}
          <div className="project-count">
            <span>{t('projects.matching', { count: matches.length })}</span>
            <span>{t('projects.visibleCount', { count: visible })}</span>
          </div>
        </aside>
      )}
      <div className="project-detail" ref={detailRef}>
        {!single && (
          <div className="project-switch">
            <AdminButton
              size="sm"
              onClick={() => {
                returnRef.current = chosen;
                switchingRef.current = true;
                setShowList(true);
              }}
              disabled={busy}
            >
              <PanelsTopLeft size={16} />
              {t('projects.switch')}
            </AdminButton>
            <AdminButton size="sm" onClick={add} disabled={busy}>
              <Plus size={16} />
              {t('projects.add')}
            </AdminButton>
          </div>
        )}
        {current && p ? (
          <>
            <div className="project-detail-head">
              <div className="project-label">
                <div className="project-name">
                  <Mark kind={show.kind} />
                  <h2>{name}</h2>
                  <AdminBadge tone={show.published ? 'success' : 'muted'}>
                    {t(show.published ? 'projects.visible' : 'projects.hidden')}
                  </AdminBadge>
                </div>
                <div className="project-tools">
                  {single && (
                    <AdminButton size="sm" disabled={busy} onClick={add}>
                      <Plus size={15} aria-hidden />
                      {t('projects.add')}
                    </AdminButton>
                  )}
                  {page.dirty ? (
                    <span className="adm-meta">{t('projects.saveFirst')}</span>
                  ) : (
                    <AdminButton size="sm" asChild>
                      <Link to="/admin/pages" search={{ tab: 'products' }} hash={'record-' + p.id}>
                        {t('projects.record')}
                        <ArrowUpRight size={15} aria-hidden />
                      </Link>
                    </AdminButton>
                  )}
                  <AdminDropdownMenu>
                    <AdminDropdownMenuTrigger asChild>
                      <AdminButton iconOnly size="sm" aria-label={t('projects.manage')} disabled={busy}>
                        <Ellipsis size={17} />
                      </AdminButton>
                    </AdminDropdownMenuTrigger>
                    <AdminDropdownMenuContent align="end">
                      <AdminDropdownMenuItem
                        disabled={filtered || current.i === 0}
                        onSelect={() => page.set({ projects: move(projects, current.i, -1) })}
                      >
                        <ArrowUp size={15} />
                        {t('projects.up')}
                      </AdminDropdownMenuItem>
                      <AdminDropdownMenuItem
                        disabled={filtered || current.i === projects.length - 1}
                        onSelect={() => page.set({ projects: move(projects, current.i, 1) })}
                      >
                        <ArrowDown size={15} />
                        {t('projects.down')}
                      </AdminDropdownMenuItem>
                      <AdminDropdownMenuItem onSelect={() => void remove(current.i)}>
                        <Trash2 size={15} />
                        {t('projects.remove')}
                      </AdminDropdownMenuItem>
                    </AdminDropdownMenuContent>
                  </AdminDropdownMenu>
                </div>
              </div>
              <AdminAdaptiveTabs<Panel>
                value={panel}
                label={t('projects.section')}
                onChange={setPanel}
                disabled={busy}
                options={(['basic', 'docs', 'links'] as const).map((value) => ({
                  value,
                  label: t('projects.' + value),
                }))}
              />
            </div>
            <div className="project-editor" key={p.id + ':' + panel} ref={editorRef}>
              <fieldset disabled={busy} className="project-fields">
                {panel === 'docs' ? (
                  <ProductDocumentsFields
                    onBusyChange={setImporting}
                    name={p.name}
                    summary={show.summary}
                    value={show.documents ?? emptyProductDocs}
                    onChange={(documents) => update(current.i, { showcase: { ...show, documents } })}
                  />
                ) : (
                  <ProductDisplayFields
                    mode={panel}
                    value={show}
                    onChange={(showcase) => {
                      if (showcase.published !== show.published && state !== 'all') {
                        setState('all');
                        select(p.id);
                      }
                      update(current.i, { showcase });
                    }}
                    nameField={
                      <label className="adm-field">
                        <span className="adm-caps">{t('projects.name')}</span>
                        <AdminInput
                          data-project-name=""
                          value={p.name}
                          maxLength={120}
                          onChange={(e) => {
                            if (query) {
                              setTerm('');
                              select(p.id);
                            }
                            update(current.i, { name: e.target.value });
                          }}
                        />
                      </label>
                    }
                    tagField={
                      <div className="adm-field">
                        <span className="adm-caps">{t('editor.side.tags')}</span>
                        {tags.isError ? (
                          <p role="alert">{t('profile.readError')}</p>
                        ) : (
                          <ContentTagPicker
                            options={options}
                            disabled={tags.isPending}
                            selected={options.filter((o) => (p.tag_ids ?? []).includes(Number(o.value)))}
                            onChange={(values) => {
                              if (filter.tags.length) {
                                setFilter(initialFilter);
                                select(p.id);
                              }
                              update(current.i, { tag_ids: values.map((tag) => Number(tag.value)) });
                            }}
                          />
                        )}
                      </div>
                    }
                  />
                )}
              </fieldset>
            </div>
          </>
        ) : (
          <div className="project-blank">
            <BriefcaseBusiness size={34} />
            <strong>{t(filtered ? 'projects.noMatch' : 'projects.noProjects')}</strong>
            <AdminButton variant="primary" onClick={filtered ? clear : add}>
              {t(filtered ? 'console.clear' : 'projects.add')}
            </AdminButton>
          </div>
        )}
        <SaveBar
          dirty={page.dirty}
          saving={busy}
          onSave={save}
          cleanLabel={t('projects.clean')}
          onReset={() => {
            page.reset();
            clear();
            if (chosen && !saved.some((v) => v.id === chosen)) select();
          }}
        />
      </div>
    </div>
  );
}
