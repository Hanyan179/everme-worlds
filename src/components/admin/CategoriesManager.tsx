import { useAuth } from '@/contexts/auth';
import { Link } from '@tanstack/react-router';
import { hasCredential } from '@/lib/skillDocument';
import { SceneCount, SceneLinks } from './SceneDependencies';
import { inventoryQuery, sceneDependencies } from '@/data/studio';
import AdminLoadError from './AdminLoadError';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminCategoryRow } from '@everme/api-types';
import { ChevronDown, ChevronRight, Folder, FolderPlus, Pencil, Trash2 } from 'lucide-react';
import { categoryTree } from '@/lib/categoryTree';
import { AdminSelect } from './AdminFields';
import {
  AdminInput,
  AdminAccordion,
  AdminAccordionContent,
  AdminAccordionItem,
  AdminAccordionTrigger,
  AdminAlertDialog,
  AdminAlertDialogAction,
  AdminAlertDialogCancel,
  AdminAlertDialogContent,
  AdminAlertDialogDescription,
  AdminAlertDialogFooter,
  AdminAlertDialogHeader,
  AdminAlertDialogTitle,
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminSearchInput,
  AdminTextarea,
} from './AdminGlass';
import { toast } from './adminToast';

import { adminCategoriesQueryOptions } from '@/data/adminData';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { useAdminT } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import AdminLoading from './AdminLoading';
import { PageHead } from './AdminPage';
import { localeNameFields } from './adminFormat';

// 分類（2026-10 後台提案）：一張表，每個分類後面五顆語系點看譯名填了沒。
// 表單分三段：名稱與網址、簡述與描述（前台文章頁分類的提示框）、各語系的譯名與譯文。

interface CategoryForm {
  parent_id: number | null;
  name: string;
  slug: string;
  description: string;
  short_description: string;
  // 顯示用譯名（name 仍是資料鍵：文章的 category 與前台篩選都比對它）
  name_en: string;
  name_ja: string;
  name_ko: string;
  name_zh_cn: string;
  description_en: string;
  description_ja: string;
  description_ko: string;
  description_zh_cn: string;
  short_description_en: string;
  short_description_ja: string;
  short_description_ko: string;
  short_description_zh_cn: string;
  name_zh_tw: string;
  description_zh_tw: string;
  short_description_zh_tw: string;
}

/** 表單裡「描述類」譯文欄位的型別（給 keyof 索引用）。 */
type DescKey = Extract<keyof CategoryForm, `description_${string}` | `short_description_${string}`>;

const EMPTY: CategoryForm = {
  parent_id: null,
  name: '',
  slug: '',
  description: '',
  short_description: '',
  name_en: '',
  name_ja: '',
  name_ko: '',
  name_zh_cn: '',
  description_en: '',
  description_ja: '',
  description_ko: '',
  description_zh_cn: '',
  short_description_en: '',
  short_description_ja: '',
  short_description_ko: '',
  short_description_zh_cn: '',
  name_zh_tw: '',
  description_zh_tw: '',
  short_description_zh_tw: '',
};

export default function CategoriesManager() {
  const { t } = useAdminT();
  const queryClient = useQueryClient();
  const { isOwner } = useAuth();
  const inventory = useQuery({ ...inventoryQuery, enabled: isOwner });
  const bindings = sceneDependencies(isOwner ? inventory.data?.scene_filters : undefined, 'category');
  const counts = new Map(inventory.data?.categories.map((c) => [c.id, c]));

  const primaryQuery = useQuery(adminCategoriesQueryOptions);
  const { data: categories = [], isPending } = primaryQuery;
  const invalidateCategories = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: adminCategoriesQueryOptions.queryKey }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'resources'] }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'studio'] }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'posts'] }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'post'] }),
      queryClient.invalidateQueries({ queryKey: ['categories'] }),
      queryClient.invalidateQueries({ queryKey: ['posts'] }),
      queryClient.invalidateQueries({ queryKey: ['post'] }),
      queryClient.invalidateQueries({ queryKey: ['thoughts'] }),
      queryClient.invalidateQueries({ queryKey: ['admin', 'thoughts'] }),
    ]);
  const [editing, setEditing] = useState<AdminCategoryRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<CategoryForm>(EMPTY);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const affected = deleteId ? (bindings.get(deleteId) ?? []) : [];
  const [search, setSearch] = useState('');

  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set());
  const tree = categoryTree(categories);
  const q = search.trim().toLowerCase();
  const matches = new Set(
    tree
      .filter(({ node }) => [node.name, node.slug].some((s) => s.toLowerCase().includes(q)))
      .flatMap(({ path }) => path.map((c) => c.id)),
  );
  const shown = tree.filter(({ node, path }) =>
    q ? matches.has(node.id) : !path.slice(0, -1).some((c) => collapsed.has(c.id)),
  );
  const toggle = (id: number) =>
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const set = (patch: Partial<CategoryForm>) => setForm((f) => ({ ...f, ...patch }));

  const openCreate = (parentId: number | null = null) => {
    setEditing(null);
    setForm({ ...EMPTY, parent_id: parentId });
    setDialogOpen(true);
  };

  const openEdit = (c: AdminCategoryRow) => {
    setEditing(c);
    setForm({
      parent_id: c.parent_id,
      name: c.name,
      slug: c.slug,
      description: c.description ?? '',
      short_description: c.short_description ?? '',
      name_en: c.name_en ?? '',
      name_ja: c.name_ja ?? '',
      name_ko: c.name_ko ?? '',
      name_zh_cn: c.name_zh_cn ?? '',
      description_en: c.description_en ?? '',
      description_ja: c.description_ja ?? '',
      description_ko: c.description_ko ?? '',
      description_zh_cn: c.description_zh_cn ?? '',
      short_description_en: c.short_description_en ?? '',
      short_description_ja: c.short_description_ja ?? '',
      short_description_ko: c.short_description_ko ?? '',
      short_description_zh_cn: c.short_description_zh_cn ?? '',
      name_zh_tw: c.name_zh_tw ?? '',
      description_zh_tw: c.description_zh_tw ?? '',
      short_description_zh_tw: c.short_description_zh_tw ?? '',
    });
    setDialogOpen(true);
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (hasCredential(form.name)) {
      toast.error(t('skillLibrary.skill_sensitive'));
      return;
    }
    try {
      const response = await fetch(editing ? `/api/admin/categories/${editing.id}` : '/api/admin/categories', {
        method: editing ? 'PUT' : 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify(form),
      });
      if (response.ok) {
        toast.success(editing ? t('taxonomy.categories.updated') : t('taxonomy.categories.created'));
        setDialogOpen(false);
        if (form.parent_id !== null)
          setCollapsed((old) => {
            const next = new Set(old);
            tree.find(({ node }) => node.id === form.parent_id)?.path.forEach((c) => next.delete(c.id));
            return next;
          });
        void invalidateCategories();
      } else {
        toast.error(apiErrorText(await response.json().catch(() => ({})), t, 'errors', t('taxonomy.actionFailed')));
      }
    } catch (error) {
      console.error('保存分類失敗:', error); // i18n-ignore：開發者看的 console，不是介面文字
      toast.error(t('taxonomy.saveFailed'));
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      const response = await fetch(`/api/admin/categories/${deleteId}`, { method: 'DELETE', headers: authHeaders() });
      if (response.ok) {
        toast.success(t('taxonomy.categories.deleted'));
        void invalidateCategories();
      } else {
        toast.error(apiErrorText(await response.json().catch(() => ({})), t, 'errors', t('taxonomy.deleteFailed')));
      }
    } catch (error) {
      console.error('刪除分類失敗:', error); // i18n-ignore：開發者看的 console，不是介面文字
      toast.error(t('taxonomy.deleteFailed'));
    } finally {
      setDeleteId(null);
    }
  };

  const loading = isPending || (isOwner && inventory.isPending);
  const failed = (isOwner ? [primaryQuery, inventory] : [primaryQuery]).find((query) => query.isError);
  if (failed)
    return <AdminLoadError title={t('nav.categories')} busy={failed.isFetching} retry={() => failed.refetch()} />;
  return (
    <div className="adm-page adm-page-narrow">
      <PageHead
        title={t('nav.categories')}
        latin="Categories"
        meta={loading ? t('common.loading') : t('taxonomy.categories.meta', { count: categories.length })}
        actions={
          <AdminButton variant="primary" onClick={() => openCreate()}>
            {t('taxonomy.categories.add')}
          </AdminButton>
        }
      />

      <section className="adm-sheet adm-stack" aria-label={t('taxonomy.categories.listLabel')}>
        <div className="adm-toolbar">
          <span className="adm-meta">{t(isOwner ? 'studio.categoriesHint' : 'taxonomy.categories.hint')}</span>
          <AdminSearchInput
            label={t('taxonomy.categories.search')}
            value={search}
            onValueChange={setSearch}
            placeholder={t('taxonomy.categories.searchPlaceholder')}
          />
        </div>

        {loading ? (
          <AdminLoading />
        ) : shown.length === 0 ? (
          <p className="adm-empty">
            {categories.length === 0 ? t('taxonomy.categories.empty') : t('taxonomy.categories.noMatch')}
          </p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table adm-stack-table scene-taxonomy">
              <thead>
                <tr>
                  <th scope="col">{t('taxonomy.col.name')}</th>
                  {isOwner ? (
                    <>
                      <th scope="col">{t('studio.direct')}</th>
                      <th scope="col">{t('studio.resourceCount')}</th>
                      <th scope="col">{t('studio.boundScenes')}</th>
                    </>
                  ) : (
                    <>
                      <th scope="col">{t('nav.posts')}</th>
                      <th scope="col">{t('nav.thoughts')}</th>
                    </>
                  )}
                  <th scope="col">
                    <span className="sr-only">{t('taxonomy.col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ node: c, path, hasChildren }) => (
                  <tr key={c.id}>
                    <td className="adm-cell-title">
                      <div
                        className="adm-category-node"
                        style={{
                          paddingInlineStart: `min(${Math.min(path.length - 1, 8) * 1.1}rem, ${Math.min(path.length - 1, 8) * 3}cqi)`,
                        }}
                      >
                        {hasChildren ? (
                          <AdminButton
                            type="button"
                            size="sm"
                            variant="ghost"
                            aria-label={c.name}
                            aria-expanded={Boolean(q) || !collapsed.has(c.id)}
                            disabled={Boolean(q)}
                            onClick={() => toggle(c.id)}
                          >
                            {!q && collapsed.has(c.id) ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                          </AdminButton>
                        ) : (
                          <Folder size={16} aria-hidden="true" />
                        )}
                        <div>
                          <span className="adm-cell-name" title={path.map((part) => part.name).join(' / ')}>
                            {c.name}
                          </span>
                          {c.short_description && <span className="adm-meta adm-tags">{c.short_description}</span>}
                        </div>
                      </div>
                    </td>
                    {isOwner ? (
                      <>
                        <td className="adm-meta">
                          <span className="adm-column-caption">{t('studio.direct')} </span>
                          {counts.get(c.id)?.direct ?? '—'}
                        </td>
                        <td>
                          <span className="adm-column-caption">{t('studio.resourceCount')} </span>
                          <Link
                            className="adm-title-link"
                            to="/admin/resources"
                            search={{ category: c.id }}
                            aria-label={t('studio.viewResources', { name: c.name })}
                          >
                            {counts.get(c.id)?.total ?? '—'}
                          </Link>
                        </td>
                        <SceneCount name={c.name} scenes={bindings.get(c.id)} />
                      </>
                    ) : (
                      <>
                        <td className="adm-meta">
                          <span className="adm-column-caption">{t('nav.posts')} </span>
                          {c.post_count}
                        </td>
                        <td className="adm-meta">
                          <span className="adm-column-caption">{t('nav.thoughts')} </span>
                          {c.thought_count}
                        </td>
                      </>
                    )}
                    <td>
                      <div className="adm-row-actions">
                        <AdminButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          iconOnly
                          aria-label={t('taxonomy.addChild', { name: c.name })}
                          title={t('taxonomy.addChild', { name: c.name })}
                          onClick={() => openCreate(c.id)}
                        >
                          <FolderPlus size={16} />
                        </AdminButton>
                        <AdminButton
                          type="button"
                          size="sm"
                          variant="ghost"
                          iconOnly
                          aria-label={t('taxonomy.editAria', { name: c.name })}
                          title={t('taxonomy.editAria', { name: c.name })}
                          onClick={() => openEdit(c)}
                        >
                          <Pencil size={15} />
                        </AdminButton>
                        <AdminButton
                          type="button"
                          size="sm"
                          variant="destructive"
                          iconOnly
                          aria-label={t('taxonomy.deleteAria', { name: c.name })}
                          title={
                            hasChildren ? t('errors.category_has_children') : t('taxonomy.deleteAria', { name: c.name })
                          }
                          disabled={hasChildren}
                          onClick={() => {
                            setDeleteId(c.id);
                            if (isOwner) void inventory.refetch();
                          }}
                        >
                          <Trash2 size={15} />
                        </AdminButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AdminDialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <AdminDialogContent size="lg">
          <AdminDialogHeader>
            <AdminDialogTitle>
              {editing ? t('taxonomy.categories.edit') : t('taxonomy.categories.add')}
            </AdminDialogTitle>
            <AdminDialogDescription>{t('taxonomy.categories.dialogDesc')}</AdminDialogDescription>
          </AdminDialogHeader>
          <form className="adm-form" onSubmit={(e) => void handleSubmit(e)}>
            <div className="adm-field">
              <AdminSelect
                showLabel
                label={t('taxonomy.parent')}
                value={form.parent_id?.toString() ?? ''}
                onChange={(value) => set({ parent_id: value ? Number(value) : null })}
                options={[
                  { value: '', label: t('taxonomy.root') },
                  ...tree
                    .filter(({ path }) => !editing || !path.some((c) => c.id === editing.id))
                    .map(({ node, path }) => ({ value: String(node.id), label: path.map((c) => c.name).join(' / ') })),
                ]}
              />
            </div>
            <div className="adm-form-grid">
              <label className="adm-field">
                <span className="adm-caps">{t('taxonomy.categories.name')}</span>
                <AdminInput value={form.name} onChange={(e) => set({ name: e.target.value })} required />
              </label>
              <label className="adm-field">
                <span className="adm-caps">{t('taxonomy.categories.slug')}</span>
                <AdminInput
                  value={form.slug}
                  onChange={(e) => set({ slug: e.target.value })}
                  placeholder="tech-notes"
                />
              </label>
            </div>
            <label className="adm-field">
              <span className="adm-caps">{t('taxonomy.categories.short')}</span>
              <AdminInput value={form.short_description} onChange={(e) => set({ short_description: e.target.value })} />
            </label>
            <label className="adm-field">
              <span className="adm-caps">{t('taxonomy.categories.description')}</span>
              <AdminTextarea value={form.description} onChange={(e) => set({ description: e.target.value })} />
            </label>

            <AdminAccordion variant="tiles" multiple defaultValue={[]} className="w-full">
              <AdminAccordionItem value="locale-names">
                <AdminAccordionTrigger>{t('taxonomy.localeNames')}</AdminAccordionTrigger>
                <AdminAccordionContent>
                  <div className="adm-form-grid">
                    {localeNameFields().map(({ key, label }) => (
                      <label key={key} className="adm-field">
                        <span className="adm-caps">{label}</span>
                        <AdminInput value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
                      </label>
                    ))}
                  </div>
                </AdminAccordionContent>
              </AdminAccordionItem>
              <AdminAccordionItem value="locale-descs">
                <AdminAccordionTrigger>{t('taxonomy.categories.localeDescs')}</AdminAccordionTrigger>
                <AdminAccordionContent>
                  <div className="adm-stack">
                    {localeNameFields().map(({ key, label }) => {
                      const shortKey = key.replace('name_', 'short_description_') as DescKey;
                      const descKey = key.replace('name_', 'description_') as DescKey;
                      return (
                        <div key={key} className="adm-form-grid">
                          <label className="adm-field">
                            <span className="adm-caps">{t('taxonomy.categories.localeShort', { label })}</span>
                            <AdminInput value={form[shortKey]} onChange={(e) => set({ [shortKey]: e.target.value })} />
                          </label>
                          <label className="adm-field">
                            <span className="adm-caps">{t('taxonomy.categories.localeDesc', { label })}</span>
                            <AdminInput value={form[descKey]} onChange={(e) => set({ [descKey]: e.target.value })} />
                          </label>
                        </div>
                      );
                    })}
                  </div>
                </AdminAccordionContent>
              </AdminAccordionItem>
            </AdminAccordion>

            <div className="adm-form-actions">
              <AdminButton onClick={() => setDialogOpen(false)}>{t('taxonomy.cancel')}</AdminButton>
              <AdminButton type="submit" variant="primary">
                {editing ? t('taxonomy.update') : t('taxonomy.create')}
              </AdminButton>
            </div>
          </form>
        </AdminDialogContent>
      </AdminDialog>

      <AdminAlertDialog
        open={!!deleteId}
        onOpenChange={(open) => {
          if (!open) setDeleteId(null);
        }}
      >
        <AdminAlertDialogContent>
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>
              {t('studio.categoryRemoval', { name: categories.find((row) => row.id === deleteId)?.name })}
            </AdminAlertDialogTitle>
            <AdminAlertDialogDescription>
              {t('taxonomy.categories.confirmBody')}
              {affected.length > 0 && ' ' + t('studio.removalImpact', { count: affected.length })}
            </AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          {!!affected.length && <SceneLinks scenes={affected} />}
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel>{t('taxonomy.cancel')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction
              action={handleDelete}
              disabled={isOwner && inventory.isFetching}
              variant="destructive"
            >
              {t('common.delete')}
            </AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
    </div>
  );
}
