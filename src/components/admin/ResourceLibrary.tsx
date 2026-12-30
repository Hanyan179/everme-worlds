import AdminPager from './AdminPager';
import { AdminRowButton } from './AdminGlass';
import { VoicePrivacy } from './RecordingAnalysis';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FileText,
  AudioLines,
  RefreshCw,
  MessageSquare,
  Image as Picture,
  Bookmark,
  Plus,
  ChevronDown,
  ArrowLeft,
  Images,
  FolderPlus,
  FolderOpen,
  Layers,
  Sparkles,
  CirclePlus,
  ListPlus,
  ChevronRight,
  SlidersHorizontal,
} from 'lucide-react';
import type { Action, ResourceItem, Version } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { adminLang, useAdminT } from '@/i18n/admin-i18n';
import { useConfirm } from '@/hooks/useConfirm';
import { draftKey } from '@/lib/adminDraftStorage';
import { hasCredential } from '@/lib/skillDocument';
import { categoryChoices } from '@/lib/categoryTree';
import { inventoryQuery } from '@/data/studio';
import { HandoffButton, LibraryBrief } from './OwnerHandoff';
import { ResourceDirectory, CategoryCreate } from './ResourceDirectory';
import { sourceRule, useCreateScene } from './sceneDraft';
import { adminCategoriesQueryOptions, adminTagsQueryOptions } from '@/data/adminData';
import {
  changeResources,
  invalidateResources,
  resourceQuery,
  resourceTypes,
  mediaViews,
  versionOf,
  type ResourceType,
} from '@/data/resources';
import {
  AdminBadge,
  AdminButton,
  AdminCheckbox,
  AdminDropdownMenu,
  AdminDropdownMenuContent,
  AdminDropdownMenuItem,
  AdminDropdownMenuTrigger,
  AdminSearchInput,
  AdminTabs,
} from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { PageHead } from './AdminPage';
import { ContentTagPicker, TagFilterField, type TagFilter, type TagOption } from './ContentTagPicker';
import { formatWhen } from './adminFormat';
import AdminLoading from './AdminLoading';
import { toast } from './adminToast';
import './ResourceLibrary.css';

const SceneAppend = lazy(() => import('./SceneAppend'));
const ResourceView = lazy(() => import('./ResourceView'));
const icons = { document: FileText, thought: MessageSquare, resource: Bookmark, image: Picture, recording: AudioLines };
const statuses = ['draft', 'published', 'modified', 'scheduled', 'trashed'];
const defaultFilters = {
  kind: '',
  media: '',
  category: '',
  untagged: false,
  tags: [] as string[],
  tag_mode: 'all' as TagFilter['tag_mode'],
  q: '',
  status: '',
  page: 1,
};
type Filters = typeof defaultFilters;
const batchActions: Action[] = ['category', 'add_tags', 'remove_tags', 'trash'];

const scrollKey = 'everme.resource.scroll';
function rememberPosition(position: number) {
  try {
    sessionStorage.setItem(scrollKey, String(position));
  } catch {
    /* In-memory navigation still works. */
  }
}
function savedPosition() {
  try {
    return Number(sessionStorage.getItem(scrollKey)) || 0;
  } catch {
    return 0;
  }
}
function previousFilters(storage: string, kind?: string, media?: string): Filters {
  if (kind || media) return { ...defaultFilters, kind: kind ?? '', media: media ?? '' };
  try {
    const saved = JSON.parse(sessionStorage.getItem(storage) ?? '{}') as Partial<Filters> & { tag?: string };
    const { tag, ...rest } = saved;
    const tags = Array.isArray(saved.tags) ? saved.tags.filter((name) => typeof name === 'string') : tag ? [tag] : [];

    return { ...defaultFilters, ...rest, tags };
  } catch {
    return defaultFilters;
  }
}
interface Search {
  item?: string;
  edit?: boolean;
  create?: string;
  kind?: string;
  media?: string;
  category?: number;
  tagId?: number;
  untagged?: boolean;
  status?: string;
}
export default function ResourceLibrary(search: Search) {
  const { isOwner, user } = useAuth();
  const { t } = useAdminT();
  const tags = useQuery({ ...adminTagsQueryOptions, enabled: isOwner && !!search.tagId });
  if (!isOwner || !user)
    return (
      <div className="adm-page" role="alert">
        {t('projects.ownerOnly')}
      </div>
    );
  if (search.tagId && tags.isPending) return <AdminLoading page />;
  const initial = tags.data?.find((tag) => tag.id === search.tagId);
  if (search.tagId && !initial)
    return (
      <div className="adm-page" role="alert">
        {t('resources.missingTag')}
      </div>
    );
  return (
    <Catalog
      key={user.id}
      {...search}
      storage={draftKey(String(user.id), 'resource-filters')}
      initialTag={initial?.name}
    />
  );
}
function Catalog(search: Search & { initialTag?: string; storage: string }) {
  const { storage } = search;
  const { isOwner } = useAuth();
  const { t } = useAdminT();
  const navigate = useNavigate();
  const routeStatus = search.status === 'all' ? '' : search.status;
  const [filters, setFilters] = useState(() => {
    const stored = previousFilters(storage, search.kind, search.media);
    if (search.item || search.create) return stored;
    const initial =
      search.status || search.category !== undefined || search.initialTag || search.untagged ? defaultFilters : stored;
    return {
      ...initial,
      status: routeStatus ?? initial.status,
      kind: search.kind ?? '',
      media: search.media ?? '',
      category: search.category === undefined ? '' : String(search.category),
      tags: search.initialTag ? [search.initialTag] : initial.tags,
      untagged: !!search.untagged,
    };
  });
  const [checked, setChecked] = useState<Version[]>([]);
  const scrollRef = useRef(savedPosition());
  const view = [search.kind, search.media, search.category, search.initialTag, search.untagged, search.status].join(
    '|',
  );
  const [lastView, setLastView] = useState(view);
  if (!search.item && !search.create && lastView !== view) {
    setLastView(view);
    const routeCategory = search.category === undefined ? '' : String(search.category);
    if (
      filters.status !== (routeStatus ?? '') ||
      filters.kind !== (search.kind ?? '') ||
      filters.media !== (search.media ?? '') ||
      filters.category !== routeCategory ||
      filters.untagged !== !!search.untagged ||
      (search.initialTag && !filters.tags.includes(search.initialTag))
    ) {
      setFilters({
        ...defaultFilters,
        status: routeStatus ?? '',
        kind: search.kind ?? '',
        media: search.media ?? '',
        category: routeCategory,
        untagged: !!search.untagged,
        tags: search.initialTag ? [search.initialTag] : [],
      });
      setChecked([]);
    }
  }
  const update = useCallback(
    (next: Filters) => {
      setFilters(next);
      if (
        next.kind !== filters.kind ||
        next.status !== filters.status ||
        next.media !== filters.media ||
        next.category !== filters.category ||
        next.untagged !== filters.untagged ||
        search.tagId
      ) {
        void navigate({
          to: '/admin/resources',
          search: {
            kind: next.kind || undefined,
            status: next.status || undefined,
            media: next.media || undefined,
            category: next.category ? Number(next.category) : undefined,
            untagged: next.untagged || undefined,
          },
          replace: true,
          resetScroll: false,
        });
      }
    },
    [filters.kind, filters.media, filters.category, filters.status, filters.untagged, search.tagId, navigate],
  );
  const client = useQueryClient();
  const back = (changed = false) => {
    if (changed) {
      setChecked([]);
      if (search.create) {
        setFilters(defaultFilters);
        scrollRef.current = 0;
        rememberPosition(0);
        try {
          sessionStorage.removeItem(storage);
        } catch {
          /* optional */
        }
      }
      void invalidateResources(client);
    }
    void navigate({
      to: '/admin/resources',
      search:
        search.create && changed
          ? {}
          : {
              kind: filters.kind || undefined,
              status: filters.status || undefined,
              media: filters.media || undefined,
              category: filters.category ? Number(filters.category) : undefined,
              untagged: filters.untagged || undefined,
            },
    });
  };
  if (!isOwner)
    return (
      <div className="adm-page" role="alert">
        {t('projects.ownerOnly')}
      </div>
    );
  if (search.item || search.create)
    return (
      <Suspense fallback={<AdminLoading page />}>
        <div className="adm-page adm-page-narrow res-detail">
          <div>
            <AdminButton variant="ghost" onClick={() => back()}>
              <ArrowLeft size={16} />
              {t('resources.back')}
            </AdminButton>
          </div>
          <ResourceView
            key={search.item ?? search.create}
            resourceKey={search.item}
            create={search.create}
            editing={!!search.edit}
            back={back}
          />
        </div>
      </Suspense>
    );
  return (
    <ResourceList
      key={filters.kind + '|' + filters.media}
      filters={filters}
      update={update}
      checked={checked}
      select={setChecked}
      scroll={scrollRef}
      storage={storage}
    />
  );
}

function ResourceList({
  filters,
  update,
  checked,
  select,
  scroll,
  storage,
}: {
  storage: string;
  filters: Filters;
  update: (v: Filters) => void;
  checked: Version[];
  select: (v: Version[]) => void;
  scroll: { current: number };
}) {
  const { t } = useAdminT();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const [term, setTerm] = useState(filters.q);
  const filterCount =
    Number(!!filters.category) + filters.tags.length + Number(!!filters.media) + Number(filters.untagged);
  const [append, setAppend] = useState(false);
  const [adding, setAdding] = useState<'tree' | 'batch' | null>(null);
  const [brief, setBrief] = useState(false);
  const compose = useCreateScene();
  const inventory = useQuery({
    ...inventoryQuery,
    refetchInterval: filters.kind === 'recording' && !checked.length ? 15000 : false,
  });
  const [filtersOpen, setFiltersOpen] = useState(!!(filters.tags.length || filters.media));
  const filtered = !!(filters.q || term || filters.status || filterCount || filters.kind);
  const [action, setAction] = useState<Action>(filters.status === 'trashed' ? 'restore' : 'category');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState<TagOption[]>([]);
  const [busy, setBusy] = useState(false);
  const categories = useQuery({ ...adminCategoriesQueryOptions, staleTime: 0 });
  const tagData = useQuery({ ...adminTagsQueryOptions, staleTime: 0 });
  const params = new URLSearchParams();
  const { tags: filterTags, tag_mode, ...fields } = filters;
  for (const [key, value] of Object.entries(fields)) if (value) params.set(key, String(value));
  if (filterTags.length) {
    params.set('tags', JSON.stringify(filterTags));
    params.set('tag_mode', tag_mode);
  }
  const list = useQuery({
    ...resourceQuery(params),
    refetchInterval: filters.kind === 'recording' && !checked.length ? 15000 : false,
  });
  const refresh = () => Promise.all([list.refetch(), inventory.refetch(), categories.refetch(), tagData.refetch()]);
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const page = list.data?.page ?? filters.page;
  const pages = Math.max(1, Math.ceil(total / (list.data?.page_size ?? 20)));
  const trash = filters.status === 'trashed';
  const selected = new Set(checked.map((r) => r.key));
  const all = rows.length > 0 && rows.every((r) => selected.has(r.key));
  const partial = !all && rows.some((r) => selected.has(r.key));
  const selecting = checked.length > 0;
  const anchorRef = useRef<string | null>(null);
  const batchRef = useRef<HTMLFieldSetElement>(null);
  const rowsRef = useRef<HTMLUListElement>(null);
  const lastChoiceRef = useRef<HTMLElement | null>(null);
  function focusBatch() {
    batchRef.current?.querySelector<HTMLElement>('.adm-select-trigger,button:not([disabled])')?.focus();
  }
  const clear = useCallback(() => {
    if (batchRef.current?.contains(document.activeElement)) {
      const target = lastChoiceRef.current;
      if (target?.isConnected) target.focus();
    }
    anchorRef.current = null;
    select([]);
    setTags([]);
    setCategory('');
    setAction(trash ? 'restore' : 'category');
  }, [trash, select]);
  const chooseRow = (row: ResourceItem, range = false) => {
    if (busy) return;
    const index = rows.indexOf(row);
    const start = rows.findIndex((item) => item.key === anchorRef.current);
    const items = range && start >= 0 ? rows.slice(Math.min(start, index), Math.max(start, index) + 1) : [row];
    if (!range || start < 0) anchorRef.current = row.key;
    toggle(items, selected.has(row.key));
  };
  const togglePage = () => {
    anchorRef.current = null;
    toggle(rows, all);
  };
  const change = useCallback(
    (next: Partial<Filters>) => {
      const values = { ...filters, page: 1, ...next };
      anchorRef.current = null;
      if (Object.keys(next).some((key) => key !== 'page')) {
        select([]);
        setTags([]);
        setCategory('');
        setAction(values.status === 'trashed' ? 'restore' : 'category');
      }
      update(values);
      try {
        if (hasCredential(values.q)) sessionStorage.removeItem(storage);
        else sessionStorage.setItem(storage, JSON.stringify(values));
      } catch {
        /* Browser storage is optional. */
      }
    },
    [filters, select, update, storage],
  );
  useEffect(() => {
    if (term.trim() === filters.q) return;
    const timer = setTimeout(() => change({ q: term.trim() }), 250);
    return () => clearTimeout(timer);
  }, [term, filters, change]);
  useLayoutEffect(() => {
    if (list.data && scroll.current) {
      const top = scroll.current;
      const frame = requestAnimationFrame(() => {
        const rows = rowsRef.current;
        if (rows && rows.scrollHeight > rows.clientHeight) rows.scrollTop = top;
        else window.scrollTo({ top, behavior: 'instant' });
        scroll.current = 0;
        rememberPosition(0);
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [list.data, scroll]);
  function toggle(items: ResourceItem[], remove: boolean) {
    const keys = new Set(items.map((row) => row.key));
    const next = remove
      ? checked.filter((v) => !keys.has(v.key))
      : [...checked, ...items.filter((row) => !selected.has(row.key)).map(versionOf)];
    if (next.length > 200) {
      toast.info(t('resources.limit'));
      return;
    }
    if (!next.length) clear();
    else select(next);
  }
  const chosenCategory = categories.data?.find((c) => String(c.id) === category);
  const apply = async () => {
    if (busy || !checked.length) return;
    const op = trash ? 'restore' : action;
    if (op === 'category' && !chosenCategory && category !== '0') return;
    if (
      !(await confirm({
        title: t('resources.confirm', { action: t('resources.' + op) }),
        confirmLabel: t('resources.' + op),
        cancelLabel: t('thoughts.cancel'),
        description: [
          t('resources.selected', { count: checked.length }),
          op === 'category' ? (chosenCategory?.name ?? t('curation.uncategorized')) : '',
          op.endsWith('tags') ? tags.map((t) => '#' + t.label).join(' ') : '',
          op === 'trash' ? t('resources.trashHint') : '',
        ]
          .filter(Boolean)
          .join(' · '),
        danger: op === 'trash',
      }))
    )
      return;
    setBusy(true);
    try {
      if (
        await changeResources(
          op,
          checked,
          confirm,
          chosenCategory?.name ?? null,
          tags.map((tag) => tag.value),
        )
      ) {
        clear();
        toast.success(t('resources.saved'));
        await invalidateResources(client);
      }
    } catch (e) {
      if (e instanceof Error && e.message === t('resources.conflict')) clear();
      toast.error(e instanceof Error ? e.message : t('resources.saveError'));
      await list.refetch();
    } finally {
      setBusy(false);
    }
  };
  function markPosition() {
    const rows = rowsRef.current;
    scroll.current = rows && rows.scrollHeight > rows.clientHeight ? rows.scrollTop : window.scrollY;
    rememberPosition(scroll.current);
  }
  const create = (kind: ResourceType) => {
    markPosition();
    if (kind === 'document') void navigate({ to: '/admin/posts/create' });
    else void navigate({ to: '/admin/resources', search: { create: kind } });
  };
  const options = (keys: readonly string[], empty: string) => [
    { value: '', label: t(empty) },
    ...keys.map((value) => ({ value, label: t('resources.' + value) })),
  ];
  const show = (item: ResourceItem) => {
    markPosition();
    void navigate({ to: '/admin/resources', search: { item: item.key } });
  };
  const listRef = useRef<HTMLDivElement>(null);
  const liveTotal = inventory.data?.kinds.reduce((count, k) => count + k.total, 0);
  const archived = inventory.data?.kinds.reduce((count, k) => count + k.trashed, 0);
  const firstUse = liveTotal === 0 && archived === 0 && !filtered;
  const template = sourceRule({ ...filters, q: term.trim() }, tagData.data ?? []);
  const newScene = () => {
    if (checked.length > 100) {
      toast.info(t('studio.limitHint'));
      return;
    }
    if (selecting) compose({ keys: checked.map((v) => v.key) });
    else if (template) compose({ rule: template });
  };
  const categoryName = categories.data?.find((c) => String(c.id) === filters.category)?.name;
  const resetFilters = () => {
    setTerm('');
    change(defaultFilters);
    setFiltersOpen(false);
  };
  useEffect(() => {
    const node = listRef.current;
    if (!node || busy || !selecting) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || !(event.target instanceof Element)) return;
      if (!event.target.closest('.res-toolbar,.res-list,.res-actions')) return;
      if (event.target.closest('[aria-expanded="true"]')) return;
      event.preventDefault();
      const target =
        event.target.closest('.res-row')?.querySelector<HTMLElement>('[role="checkbox"]') ??
        (lastChoiceRef.current?.isConnected
          ? lastChoiceRef.current
          : node.querySelector<HTMLElement>('.res-toolbar input[type=checkbox]'));
      clear();
      target?.focus({ preventScroll: true });
    };
    node.addEventListener('keydown', escape);
    return () => node.removeEventListener('keydown', escape);
  }, [selecting, busy, clear]);
  return (
    <div className="adm-page res-library" lang={adminLang()} ref={listRef} data-selecting={selecting || undefined}>
      <PageHead
        title={t('resources.library')}
        latin=""
        meta={list.data ? t('resources.count', { count: total }) : undefined}
        actions={
          <>
            {!firstUse && !trash && (
              <HandoffButton disabled={busy || term.trim() !== filters.q} onClick={() => setBrief(true)} />
            )}
            {filters.kind === 'recording' ? (
              <>
                <VoicePrivacy />
                <AdminButton
                  disabled={list.isFetching || selecting}
                  loading={list.isFetching}
                  onClick={() => void refresh()}
                >
                  <RefreshCw size={16} />
                  {t('resources.loadRecordings')}
                </AdminButton>
              </>
            ) : (
              <>
                <AdminButton
                  aria-label={t('resources.attachments')}
                  title={t('resources.attachments')}
                  onClick={() => void navigate({ to: '/admin/photos' })}
                >
                  <Images size={16} />
                  <span className="rd-caption">{t('resources.attachments')}</span>
                </AdminButton>
                <AdminDropdownMenu>
                  <AdminDropdownMenuTrigger asChild>
                    <AdminButton variant="primary">
                      <Plus size={16} />
                      {t('resources.create')}
                      <ChevronDown size={14} />
                    </AdminButton>
                  </AdminDropdownMenuTrigger>
                  <AdminDropdownMenuContent align="end">
                    {resourceTypes
                      .filter((kind) => kind !== 'recording')
                      .map((kind) => {
                        const Icon = icons[kind];
                        return (
                          <AdminDropdownMenuItem key={kind} onSelect={() => create(kind)}>
                            <Icon size={16} />
                            {t('resources.' + kind)}
                          </AdminDropdownMenuItem>
                        );
                      })}
                  </AdminDropdownMenuContent>
                </AdminDropdownMenu>
              </>
            )}
          </>
        }
      />
      {inventory.isError && (
        <div className="adm-row" role="alert">
          <span>{t('studio.inventoryError')}</span>
          <AdminButton variant="ghost" size="sm" onClick={() => void refresh()}>
            {t('common.retryAuto')}
          </AdminButton>
        </div>
      )}
      <div className="rd-layout">
        <ResourceDirectory
          data={inventory.data}
          nodes={categories.data ?? []}
          selected={filters}
          busy={busy}
          choose={(scope) => {
            setTerm('');
            change({ ...defaultFilters, ...scope });
            setFiltersOpen(false);
          }}
          onAdd={() => setAdding('tree')}
          onRefresh={() => void refresh()}
          refreshing={list.isFetching || inventory.isFetching}
        />
        <section className="adm-sheet res-catalog" aria-label={t('resources.library')}>
          <div className="res-by-kind">
            <div className="rd-types">
              <AdminSelect
                label={t('resources.type')}
                value={filters.kind}
                options={[
                  { value: '', label: t('curation.allTypes') },
                  ...resourceTypes.map((value) => ({ value, label: t('resources.' + value) })),
                ]}
                onChange={(kind) => change({ kind, media: '' })}
              />
            </div>
            <AdminTabs
              aria-label={t('resources.type')}
              value={filters.kind || 'all'}
              options={['all', 'document', 'thought', 'image', 'recording', 'resource'].map((value) => ({
                value,
                label: (
                  <>
                    {t('resources.' + value)}
                    {inventory.data && !filters.q && !filterCount && !filters.status && (
                      <span className="rd-tab-count" aria-hidden>
                        {value === 'all' ? liveTotal : (inventory.data.kinds.find((k) => k.kind === value)?.total ?? 0)}
                      </span>
                    )}
                  </>
                ),
                'aria-label': t('resources.' + value),
                disabled: busy,
              }))}
              onValueChange={(kind) => change({ kind: kind === 'all' ? '' : kind, media: '' })}
            />
            {!trash && !selecting && !firstUse && (
              <AdminButton
                size="sm"
                disabled={busy || term.trim() !== filters.q || !template || !list.data || list.isError}
                onClick={newScene}
              >
                <Layers size={15} />
                {t('studio.fromFilters')}
              </AdminButton>
            )}
          </div>
          {(filters.category || filters.untagged) && (
            <div className="rd-context">
              <FolderOpen size={16} />
              <strong>
                {[
                  filters.category === '0'
                    ? t(filters.status === 'draft' ? 'studio.draftQueue' : 'curation.uncategorized')
                    : filters.category
                      ? (categoryName ?? t('studio.categoryMissing'))
                      : '',
                  filters.untagged ? t('studio.untagged') : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </strong>
              {!trash && <span>{t('studio.matches', { count: total })}</span>}
            </div>
          )}
          <div className="res-filters" data-open={filtersOpen || undefined} data-filtered={filtered || undefined}>
            <div className="res-search">
              <AdminSearchInput
                fullWidth
                label={t('resources.search')}
                placeholder={t('resources.searchShort')}
                value={term}
                maxLength={200}
                onValueChange={(next) => {
                  if (next.trim() !== filters.q && checked.length) clear();
                  setTerm(next);
                }}
              />
            </div>
            <AdminSelect
              label={t('resources.status')}
              value={filters.status}
              options={options(statuses, 'resources.status')}
              onChange={(status) => change({ status })}
            />
            <div className="res-filter-toggle">
              <AdminButton
                icon={<SlidersHorizontal size={16} />}
                iconPosition="start"
                aria-controls="res-filter-options"
                aria-expanded={filtersOpen}
                variant={filtersOpen || filterCount ? 'primary' : 'secondary'}
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                {t('resources.filter')}
                {filterCount ? ' · ' + filterCount : ''}
              </AdminButton>
            </div>
            <AdminButton variant="ghost" disabled={!filtered || busy} onClick={resetFilters}>
              {t('resources.reset')}
            </AdminButton>
            <div className="res-filter-options" id="res-filter-options" hidden={!filtersOpen}>
              <AdminSelect
                label={t('curation.category')}
                value={filters.category}
                options={[
                  { value: '', label: t('curation.allCategories') },
                  { value: '0', label: t('curation.uncategorized') },
                  ...categoryChoices(categories.data ?? []),
                ]}
                onChange={(category) => change({ category })}
              />
              <AdminSelect
                label={t('resources.media')}
                value={filters.media}
                options={options(mediaViews, 'resources.anyMedia')}
                onChange={(media) => change({ media })}
              />
              <TagFilterField
                options={tagData.data ?? []}
                value={filters}
                onChange={(value) => change({ ...value, untagged: false })}
              />
              <label className="res-inline">
                <AdminCheckbox
                  checked={filters.untagged}
                  onCheckedChange={(v) => change({ untagged: !!v, tags: [] })}
                />
                {t('studio.untagged')}
              </label>
            </div>
          </div>
          {!firstUse && (
            <div className="res-toolbar">
              <label className="res-inline">
                <AdminCheckbox
                  checked={all}
                  indeterminate={partial}
                  aria-label={t('curation.selectPage')}
                  disabled={!rows.length || busy}
                  onCheckedChange={togglePage}
                />
                <span className="res-select-page">{t('curation.selectPage')}</span>
              </label>
              {!selecting && (
                <div className="res-columns" aria-hidden="true">
                  <span>{t('resources.nameColumn')}</span>
                  <span>{t('console.type')}</span>
                  <span>{t('curation.category')}</span>
                  <span>{t('console.status')}</span>
                  <span>{t('console.updated')}</span>
                </div>
              )}
              {selecting && <span className="res-selection-hint">{t('resources.rangeHint')}</span>}
              <span className="res-grow" />
              {selecting && (
                <button type="button" className="res-batch-shortcut" onClick={focusBatch}>
                  {t('resources.batch')}
                </button>
              )}
              <output className="res-count">
                {selecting ? t('resources.selected', { count: checked.length }) : null}
              </output>
              {selecting && (
                <AdminButton size="sm" variant="ghost" disabled={busy} onClick={clear}>
                  {t('resources.clear')}
                </AdminButton>
              )}
            </div>
          )}
          {list.isPending ? (
            <AdminLoading />
          ) : list.isError || categories.isError || tagData.isError ? (
            <p role="alert">{t('profile.readError')}</p>
          ) : rows.length === 0 ? (
            <div className="rd-empty">
              {firstUse ? <CirclePlus size={28} /> : <FolderOpen size={28} />}
              <h2>
                {t(
                  firstUse
                    ? 'studio.first'
                    : !filtered && archived
                      ? 'studio.archivedOnly'
                      : trash
                        ? 'studio.noTrash'
                        : 'resources.empty',
                )}
              </h2>
              {firstUse ? (
                <>
                  <p>{t('studio.startHint')}</p>
                  <div>
                    <AdminButton onClick={() => create('document')}>
                      <FileText size={16} />
                      {t('studio.writeFirst')}
                    </AdminButton>
                    <AdminButton variant="primary" onClick={() => setBrief(true)}>
                      <Sparkles size={16} />
                      {t('studio.assistant')}
                    </AdminButton>
                  </div>
                </>
              ) : filters.kind === 'recording' && !filters.q && !filterCount && !filters.status ? (
                <p>{t('resources.noRecordings')}</p>
              ) : !filtered && archived ? (
                <AdminButton onClick={() => change({ status: 'trashed' })}>{t('resources.trashed')}</AdminButton>
              ) : (
                <AdminButton onClick={resetFilters}>{t('resources.reset')}</AdminButton>
              )}
            </div>
          ) : (
            <ul className="res-list" ref={rowsRef} key={params.toString()}>
              {rows.map((row) => {
                const Icon = icons[row.kind as ResourceType];
                const categoryLabel = row.category?.trim() ?? '';
                return (
                  <li
                    key={row.key}
                    className="res-row"
                    data-kind={row.kind}
                    data-selected={selected.has(row.key) || undefined}
                    onFocusCapture={(event) => {
                      lastChoiceRef.current = event.currentTarget.querySelector<HTMLElement>('[role="checkbox"]');
                    }}
                    onClickCapture={(event) => {
                      if (
                        event.shiftKey &&
                        event.target instanceof Element &&
                        event.target.closest('.adm-check,.res-open')
                      ) {
                        event.preventDefault();
                        event.stopPropagation();
                        chooseRow(row, true);
                      }
                    }}
                  >
                    <AdminCheckbox
                      checked={selected.has(row.key)}
                      aria-label={row.title}
                      disabled={busy}
                      onCheckedChange={() => chooseRow(row)}
                    />
                    <AdminRowButton
                      className="res-open"
                      type="button"
                      disabled={busy}
                      aria-pressed={selecting ? selected.has(row.key) : undefined}
                      aria-label={selecting ? t('resources.toggleNamed', { name: row.title }) : undefined}
                      onClick={(event) => (selecting || event.metaKey || event.ctrlKey ? chooseRow(row) : show(row))}
                    >
                      <span className="res-symbol">
                        <Icon size={18} aria-hidden />
                      </span>
                      <span className="res-copy">
                        <strong>{row.title}</strong>
                        <small className="res-compact-detail">
                          {[t('resources.' + row.kind), categoryLabel].filter(Boolean).join(' · ')}
                        </small>
                        {(row.tags.length > 0 || row.usages > 0) && (
                          <small>
                            {[
                              ...row.tags.map((tag) => '#' + tag),
                              row.usages ? t('resources.uses', { count: row.usages }) : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        )}
                      </span>
                      <span className="res-class">{t('resources.' + row.kind)}</span>
                      <span className="res-class" title={categoryLabel || undefined}>
                        {categoryLabel || '—'}
                      </span>
                      <span className="res-state">
                        <AdminBadge
                          tone={row.modified ? 'warning' : row.status === 'published' ? 'success' : 'neutral'}
                        >
                          {t('resources.' + (row.modified ? 'modified' : row.status))}
                        </AdminBadge>
                      </span>
                      <time className="res-time" dateTime={row.updated_at}>
                        {formatWhen(row.updated_at)}
                      </time>
                      {!selecting && <ChevronRight size={16} className="res-chevron" aria-hidden />}
                    </AdminRowButton>
                    {selecting && (
                      <AdminButton
                        size="sm"
                        variant="ghost"
                        iconOnly
                        disabled={busy}
                        aria-label={t('resources.openNamed', { name: row.title })}
                        title={t('resources.openNamed', { name: row.title })}
                        onClick={() => show(row)}
                      >
                        <ChevronRight size={16} aria-hidden />
                      </AdminButton>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <AdminPager page={page} pages={pages} onChange={(page) => change({ page })} />
        </section>
      </div>
      {adding && (
        <CategoryCreate
          nodes={categories.data ?? []}
          initial={filters.category}
          onClose={() => setAdding(null)}
          onCreate={(id) => {
            if (adding === 'batch') setCategory(id);
            else {
              setTerm('');
              change({ ...defaultFilters, category: id });
            }
            setAdding(null);
          }}
        />
      )}
      {brief && !trash && (
        <LibraryBrief
          key={checked.length ? 'selection' : 'scope'}
          onClose={() => setBrief(false)}
          rule={template}
          checked={checked}
          firstUse={firstUse}
          filtered={filtered}
          pageSize={list.isFetching || list.isError ? 0 : rows.length}
          pickPage={togglePage}
        />
      )}
      {checked.length > 0 && (
        <fieldset ref={batchRef} disabled={busy} className="res-actions" aria-label={t('resources.batch')}>
          <span className="res-batch-count">{t('resources.countShort', { count: checked.length })}</span>
          {!trash && (
            <div className="res-parameters" data-operation={action}>
              <AdminSelect
                label={t('resources.batch')}
                value={action}
                onChange={(v) => setAction(v as Action)}
                options={batchActions.map((value) => ({ value, label: t('resources.' + value) }))}
              />
              {action === 'category' && (
                <AdminSelect
                  value={category}
                  label={t('curation.category')}
                  onChange={setCategory}
                  placeholder={t('studio.pickCategory')}
                  options={[
                    ...categoryChoices(categories.data ?? []),
                    { value: '0', label: t('studio.removeCategory') },
                  ]}
                />
              )}
              {action === 'category' && (
                <AdminButton
                  size="sm"
                  iconOnly
                  variant="ghost"
                  title={t('taxonomy.categories.add')}
                  aria-label={t('taxonomy.categories.add')}
                  onClick={() => setAdding('batch')}
                >
                  <FolderPlus size={16} />
                </AdminButton>
              )}
              {(action === 'add_tags' || action === 'remove_tags') && (
                <ContentTagPicker
                  options={(tagData.data ?? []).map(({ name }) => ({ value: name, label: name }))}
                  selected={tags}
                  onChange={setTags}
                />
              )}
            </div>
          )}
          {!trash && (
            <div className="rd-batch-scene">
              <AdminButton
                size="sm"
                iconOnly
                aria-label={t('studio.append')}
                title={t('studio.append')}
                onClick={() => setAppend(true)}
                disabled={busy}
              >
                <ListPlus size={16} />
              </AdminButton>
              <AdminButton
                size="sm"
                onClick={newScene}
                disabled={busy}
                title={t('studio.fromSelected')}
                aria-label={t('studio.fromSelected')}
              >
                <Layers size={15} />
                <span className="rd-caption">{t('studio.fromSelected')}</span>
              </AdminButton>
            </div>
          )}
          <AdminButton size="sm" variant="ghost" disabled={busy} onClick={clear}>
            {t('resources.cancelSelection')}
          </AdminButton>
          <AdminButton
            variant={!trash && action === 'trash' ? 'destructive' : 'primary'}
            loading={busy}
            disabled={!trash && ((action.endsWith('tags') && !tags.length) || (action === 'category' && !category))}
            onClick={() => void apply()}
          >
            {t(trash ? 'resources.restore' : 'resources.apply')}
          </AdminButton>
        </fieldset>
      )}
      {append && checked.length > 0 && (
        <Suspense fallback={<AdminLoading />}>
          <SceneAppend rows={checked} onClose={() => setAppend(false)} />
        </Suspense>
      )}
      {confirmDialog}
    </div>
  );
}
