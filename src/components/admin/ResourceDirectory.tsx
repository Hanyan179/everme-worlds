import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  FilePenLine,
  FolderPlus,
  Folders,
  Inbox,
  Library,
  ListFilter,
  RefreshCw,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminCategoryRow, ResourceInventory } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { hasCredential } from '@/lib/skillDocument';
import { categoryTree, categoryChoices } from '@/lib/categoryTree';
import { createCategory, inventoryQuery } from '@/data/studio';
import { adminCategoriesQueryOptions } from '@/data/adminData';
import { AdminSelect } from './AdminFields';
import {
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogFooter,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminInput,
  AdminRowButton,
  AdminSearchInput,
} from './AdminGlass';
import { toast } from './adminToast';
import './ResourceDirectory.css';

interface Filter {
  category: string;
  untagged: boolean;
  status: string;
}
export function CategoryCreate({
  nodes,
  initial,
  onClose,
  onCreate,
}: {
  nodes: AdminCategoryRow[];
  initial: string;
  onClose: () => void;
  onCreate: (id: string, name: string) => void;
}) {
  const { t } = useAdminT();
  const client = useQueryClient();
  const [parent, setParent] = useState(nodes.some((node) => String(node.id) === initial) ? initial : '');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sensitive = hasCredential(name);
  const duplicate = nodes.find((c) => c.name === name.trim());
  async function submit(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (!name.trim() || busy || duplicate || sensitive) return;
    setBusy(true);
    setError('');
    try {
      const created = await createCategory(name.trim(), parent ? Number(parent) : null);
      await Promise.all([
        client.invalidateQueries({ queryKey: adminCategoriesQueryOptions.queryKey }),
        client.invalidateQueries({ queryKey: inventoryQuery.queryKey }),
      ]);
      onCreate(String(created.id), created.name);
      toast.success(t('taxonomy.categories.created'));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('taxonomy.saveFailed'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AdminDialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('taxonomy.categories.add')}</AdminDialogTitle>
          <AdminDialogDescription>{t('studio.categoryHint')}</AdminDialogDescription>
        </AdminDialogHeader>
        <form className="rd-create" onSubmit={(e) => void submit(e)}>
          <label className="adm-field">
            <span>{t('taxonomy.categories.name')}</span>
            <AdminInput
              required
              maxLength={120}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              disabled={busy}
            />
          </label>
          <AdminSelect
            label={t('studio.parent')}
            showLabel
            value={parent}
            onChange={setParent}
            disabled={busy}
            options={[{ value: '', label: t('studio.top') }, ...categoryChoices(nodes)]}
          />
          {(!!error || !!duplicate || sensitive) && (
            <p role="alert">
              {sensitive ? t('skillLibrary.skill_sensitive') : duplicate ? t('studio.categoryConflict') : error}
            </p>
          )}
          <AdminDialogFooter>
            <AdminButton type="button" disabled={busy} variant="ghost" onClick={onClose}>
              {t('taxonomy.cancel')}
            </AdminButton>
            <AdminButton
              type="submit"
              variant="primary"
              loading={busy}
              disabled={!name.trim() || !!duplicate || sensitive}
            >
              {t('taxonomy.create')}
            </AdminButton>
          </AdminDialogFooter>
        </form>
      </AdminDialogContent>
    </AdminDialog>
  );
}

interface Props {
  data?: ResourceInventory;
  nodes: AdminCategoryRow[];
  selected: Filter;
  busy: boolean;
  choose: (value: Filter) => void;
  onAdd: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}
const empty = { category: '', status: '', untagged: false };
export function ResourceDirectory({ data, nodes, selected, busy, choose, onAdd, onRefresh, refreshing }: Props) {
  const { t } = useAdminT();
  const navigate = useNavigate();
  const [closed, setClosed] = useState<number[]>([]);
  const [q, setQ] = useState('');
  const [drawer, setDrawer] = useState(false);
  const totals = (key: 'total' | 'uncategorized' | 'uncategorized_drafts' | 'untagged' | 'modified' | 'trashed') =>
    data?.kinds.reduce((n, r) => n + r[key], 0);
  const count = new Map(data?.categories.map((node) => [node.id, node.total]));
  const tree = categoryTree(nodes);
  const focus = tree.find((item) => String(item.node.id) === selected.category);
  const scopes = [
    { label: t('resources.all'), count: totals('total'), icon: Library, filter: empty },
    {
      label: t('curation.uncategorized'),
      count: totals('uncategorized'),
      icon: Inbox,
      filter: { ...empty, category: '0' },
    },
    {
      label: t('studio.draftQueue'),
      count: totals('uncategorized_drafts'),
      icon: FilePenLine,
      filter: { ...empty, category: '0', status: 'draft' },
    },
    { label: t('studio.untagged'), count: totals('untagged'), icon: Tags, filter: { ...empty, untagged: true } },
    {
      label: t('resources.modified'),
      count: totals('modified'),
      icon: Archive,
      filter: { ...empty, status: 'modified' },
    },
    { label: t('resources.trashed'), count: totals('trashed'), icon: Trash2, filter: { ...empty, status: 'trashed' } },
  ];
  const select = (filter: Filter) => {
    setDrawer(false);
    setQ('');
    choose(filter);
  };
  const current = scopes.find(
    (row) =>
      row.filter.category === selected.category &&
      row.filter.status === selected.status &&
      row.filter.untagged === selected.untagged,
  );
  const needle = q.trim().toLowerCase();
  const shown = tree.filter(({ path }) =>
    needle
      ? path.some((p) => p.name.toLowerCase().includes(needle))
      : !path.slice(0, -1).some((p) => closed.includes(p.id)),
  );
  const panel = (
    <>
      <div className="rd-group">
        <div className="rd-heading">
          <h2>{t('studio.views')}</h2>
          <AdminButton
            iconOnly
            size="sm"
            variant="ghost"
            aria-label={t('studio.refreshList')}
            title={t('studio.refreshList')}
            loading={refreshing}
            disabled={busy}
            onClick={onRefresh}
          >
            <RefreshCw size={14} />
          </AdminButton>
        </div>
        {scopes.map(({ label, icon: Icon, count, filter }) => (
          <AdminRowButton
            type="button"
            key={label}
            className="rd-item"
            aria-pressed={current?.label === label}
            disabled={busy}
            onClick={() => select(filter)}
          >
            <Icon size={16} aria-hidden />
            <span>{label}</span>
            <small>{count ?? '—'}</small>
          </AdminRowButton>
        ))}
      </div>
      <div className="rd-group rd-tree">
        <div className="rd-heading">
          <h2>{t('studio.folderTitle')}</h2>
          <AdminButton
            size="sm"
            variant="ghost"
            iconOnly
            title={t('taxonomy.categories.add')}
            aria-label={t('taxonomy.categories.add')}
            disabled={busy}
            onClick={() => {
              setDrawer(false);
              onAdd();
            }}
          >
            <FolderPlus size={16} />
          </AdminButton>
        </div>
        {nodes.length > 8 && (
          <AdminSearchInput
            label={t('taxonomy.categories.search')}
            placeholder={t('taxonomy.categories.search')}
            value={q}
            onValueChange={setQ}
          />
        )}
        {!nodes.length && (
          <AdminButton
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              setDrawer(false);
              onAdd();
            }}
          >
            {t('taxonomy.categories.add')}
          </AdminButton>
        )}
        {!shown.length && !!nodes.length && <p className="adm-meta">{t('taxonomy.categories.noMatch')}</p>}
        <ul>
          {shown.map(({ node, path, hasChildren }) => {
            const active = selected.category === String(node.id);
            const open = !closed.includes(node.id);
            const Icon = active ? FolderOpen : Folder;
            return (
              <li
                key={node.id}
                style={{ paddingInlineStart: 'calc(var(--space-3) * ' + Math.min(path.length - 1, 4) + ')' }}
              >
                {hasChildren && !needle && (
                  <AdminRowButton
                    type="button"
                    className="rd-expand"
                    aria-expanded={open}
                    aria-label={t(open ? 'studio.collapse' : 'studio.expand', { name: node.name })}
                    onClick={() => setClosed(open ? [...closed, node.id] : closed.filter((n) => n !== node.id))}
                  >
                    {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </AdminRowButton>
                )}
                <AdminRowButton
                  type="button"
                  className="rd-item"
                  data-leaf={!hasChildren || needle.length > 0 || undefined}
                  title={path.map((p) => p.name).join(' / ')}
                  disabled={busy}
                  aria-pressed={active}
                  onClick={() => select({ ...empty, category: String(node.id) })}
                >
                  <Icon size={16} aria-hidden />
                  <span>{node.name}</span>
                  <small>{count.get(node.id) ?? '—'}</small>
                </AdminRowButton>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="rd-bottom">
        <AdminButton size="sm" variant="ghost" onClick={() => void navigate({ to: '/admin/categories' })}>
          <Folders size={15} />
          {t('console.taxonomy')}
          <ArrowUpRight size={13} />
        </AdminButton>
      </div>
    </>
  );
  return (
    <>
      <aside className="adm-sheet rd-desktop" aria-label={t('studio.folderTitle')}>
        {panel}
      </aside>
      <div className="rd-mobile">
        <AdminButton onClick={() => setDrawer(true)}>
          <ListFilter size={16} />
          {focus?.node.name ??
            (current === scopes[0] ? t('studio.folderTitle') : current?.label) ??
            t('studio.folderTitle')}
          <ChevronDown size={15} />
        </AdminButton>
        {(selected.category || selected.untagged) && (
          <AdminButton variant="ghost" iconOnly aria-label={t('resources.reset')} onClick={() => select(empty)}>
            <X size={16} />
          </AdminButton>
        )}
      </div>
      <AdminDialog open={drawer} onOpenChange={setDrawer}>
        <AdminDialogContent>
          <AdminDialogHeader>
            <AdminDialogTitle>{t('studio.folderTitle')}</AdminDialogTitle>
            <AdminDialogDescription>{t('studio.categoryHint')}</AdminDialogDescription>
          </AdminDialogHeader>
          <div className="rd-drawer">{panel}</div>
        </AdminDialogContent>
      </AdminDialog>
    </>
  );
}
