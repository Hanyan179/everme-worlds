import { useAuth } from '@/contexts/auth';
import { Link } from '@tanstack/react-router';
import { Pencil, Trash2 } from 'lucide-react';
import { hasCredential } from '@/lib/skillDocument';
import { SceneCount, SceneLinks } from './SceneDependencies';
import { inventoryQuery, sceneDependencies } from '@/data/studio';
import AdminLoadError from './AdminLoadError';
import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminTagRow } from '@everme/api-types';
import { toast } from './adminToast';

import { adminTagsQueryOptions } from '@/data/adminData';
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
} from './AdminGlass';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { useAdminT } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import AdminLoading from './AdminLoading';
import { NameDots, PageHead } from './AdminPage';
import { localeNameFields } from './adminFormat';

// 標籤（2026-10 後台提案）：一張表，照用量排；每個標籤後面五顆語系點，看各語系的譯名填了沒。
// 舊表單的「URL 別名」「顏色」兩欄後端根本不存（create_tag 只寫名稱與譯名、列表也不回傳），拿掉了。

interface TagForm {
  name: string;
  // 顯示用譯名（name 仍是資料鍵：文章的標籤關聯與前台篩選都比對它）
  name_en: string;
  name_ja: string;
  name_ko: string;
  name_zh_cn: string;
  name_zh_tw: string;
}

const EMPTY: TagForm = { name: '', name_en: '', name_ja: '', name_ko: '', name_zh_cn: '', name_zh_tw: '' };

export default function TagsManager() {
  const { t } = useAdminT();
  const queryClient = useQueryClient();
  const { isOwner } = useAuth();
  const inventory = useQuery({ ...inventoryQuery, enabled: isOwner });
  const bindings = sceneDependencies(isOwner ? inventory.data?.scene_filters : undefined, 'tag');
  const counts = new Map(inventory.data?.tags.map((c) => [c.id, c]));

  const primaryQuery = useQuery(adminTagsQueryOptions);
  const { data: tags = [], isPending } = primaryQuery;
  const invalidateTags = () =>
    Promise.all(
      [
        ['admin', 'tags'],
        ['admin', 'project-register'],
        ['admin', 'resources'],
        ['admin', 'studio'],
        ['admin', 'content-options'],
        ['admin', 'post'],
        ['admin', 'posts'],
        ['admin', 'thoughts'],
        ['posts'],
        ['post'],
        ['tags'],
        ['thoughts'],
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    );
  const [editing, setEditing] = useState<AdminTagRow | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<TagForm>(EMPTY);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const affected = deleteId ? (bindings.get(deleteId) ?? []) : [];
  const [search, setSearch] = useState('');

  const q = search.trim().toLowerCase();
  const usage = (tag: AdminTagRow) => {
    const row = counts.get(tag.id);
    return row
      ? row.total + row.projects + (bindings.get(tag.id)?.length ?? 0)
      : tag.post_count + tag.thought_count + (tag.other_count ?? 0);
  };
  const shown = tags
    .filter(
      (tg) =>
        !q ||
        [tg.name, tg.name_en, tg.name_ja, tg.name_ko, tg.name_zh_cn, tg.name_zh_tw].some((s) =>
          s?.toLowerCase().includes(q),
        ),
    )
    .sort((a, b) => usage(b) - usage(a));
  const unused = tags.filter((tg) => usage(tg) === 0).length;

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  };

  const openEdit = (tag: AdminTagRow) => {
    setEditing(tag);
    setForm({
      name: tag.name,
      name_en: tag.name_en ?? '',
      name_ja: tag.name_ja ?? '',
      name_ko: tag.name_ko ?? '',
      name_zh_cn: tag.name_zh_cn ?? '',
      name_zh_tw: tag.name_zh_tw ?? '',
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
      const response = await fetch(editing ? `/api/admin/tags/${editing.id}` : '/api/admin/tags', {
        method: editing ? 'PUT' : 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify(form),
      });
      if (response.ok) {
        toast.success(editing ? t('taxonomy.tags.updated') : t('taxonomy.tags.created'));
        setDialogOpen(false);
        void invalidateTags();
      } else {
        toast.error(apiErrorText(await response.json().catch(() => ({})), t, 'errors', t('taxonomy.actionFailed')));
      }
    } catch (error) {
      console.error('保存標籤失敗:', error); // i18n-ignore：開發者看的 console，不是介面文字
      toast.error(t('taxonomy.saveFailed'));
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      const response = await fetch(`/api/admin/tags/${deleteId}`, { method: 'DELETE', headers: authHeaders() });
      if (response.ok) {
        toast.success(t('taxonomy.tags.deleted'));
        void invalidateTags();
      } else {
        toast.error(t('taxonomy.deleteFailed'));
      }
    } catch (error) {
      console.error('刪除標籤失敗:', error); // i18n-ignore：開發者看的 console，不是介面文字
      toast.error(t('taxonomy.deleteFailed'));
    } finally {
      setDeleteId(null);
    }
  };

  const loading = isPending || (isOwner && inventory.isPending);
  const failed = (isOwner ? [primaryQuery, inventory] : [primaryQuery]).find((query) => query.isError);
  if (failed) return <AdminLoadError title={t('nav.tags')} busy={failed.isFetching} retry={() => failed.refetch()} />;
  return (
    <div className="adm-page adm-page-narrow">
      <PageHead
        title={t('nav.tags')}
        latin="Tags"
        meta={loading ? t('common.loading') : t('taxonomy.tags.meta', { count: tags.length, unused })}
        actions={
          <AdminButton variant="primary" onClick={openCreate}>
            {t('taxonomy.tags.add')}
          </AdminButton>
        }
      />

      <section className="adm-sheet adm-stack" aria-label={t('taxonomy.tags.listLabel')}>
        <div className="adm-toolbar">
          <span className="adm-meta">{t(isOwner ? 'studio.tagsHint' : 'taxonomy.tags.hint')}</span>
          <AdminSearchInput
            label={t('taxonomy.tags.search')}
            value={search}
            onValueChange={setSearch}
            placeholder={t('taxonomy.tags.searchPlaceholder')}
          />
        </div>

        {loading ? (
          <AdminLoading />
        ) : shown.length === 0 ? (
          <p className="adm-empty">{tags.length === 0 ? t('taxonomy.tags.empty') : t('taxonomy.tags.noMatch')}</p>
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table adm-stack-table scene-taxonomy">
              <thead>
                <tr>
                  <th scope="col">{t('taxonomy.col.name')}</th>
                  <th scope="col">{t('taxonomy.col.translations')}</th>
                  {isOwner ? (
                    <>
                      <th scope="col">{t('studio.projectCount')}</th>
                      <th scope="col">{t('studio.resourceCount')}</th>
                      <th scope="col">{t('studio.boundScenes')}</th>
                    </>
                  ) : (
                    <>
                      <th scope="col">{t('nav.posts')}</th>
                      <th scope="col">{t('nav.thoughts')}</th>
                      {tags.some((tag) => tag.other_count != null) && <th scope="col">{t('resources.other')}</th>}
                    </>
                  )}
                  <th scope="col">
                    <span className="sr-only">{t('taxonomy.col.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((tag) => (
                  <tr key={tag.id}>
                    <td className="adm-cell-title">
                      <span className="adm-cell-name">{tag.name}</span>
                    </td>
                    <td>
                      <NameDots row={tag} />
                    </td>
                    {isOwner ? (
                      <>
                        <td className="adm-meta">
                          <span className="adm-column-caption">{t('studio.projectCount')} </span>
                          {counts.get(tag.id)?.projects ?? '—'}
                        </td>
                        <td>
                          <span className="adm-column-caption">{t('studio.resourceCount')} </span>
                          <Link
                            className="adm-title-link"
                            to="/admin/resources"
                            search={{ tagId: tag.id }}
                            aria-label={t('studio.viewResources', { name: tag.name })}
                          >
                            {counts.get(tag.id)?.total ?? '—'}
                          </Link>
                        </td>
                        <SceneCount name={tag.name} scenes={bindings.get(tag.id)} />
                      </>
                    ) : (
                      <>
                        <td>
                          <span className="adm-column-caption">{t('nav.posts')} </span>
                          <span className="adm-meta">{tag.post_count}</span>
                        </td>
                        <td className="adm-meta">
                          <span className="adm-column-caption">{t('nav.thoughts')} </span>
                          {tag.thought_count}
                        </td>
                        {tag.other_count != null && (
                          <td className="adm-meta">
                            <span className="adm-column-caption">{t('resources.other')} </span>
                            {tag.other_count}
                          </td>
                        )}
                      </>
                    )}
                    <td>
                      <div className="adm-row-actions">
                        <AdminButton
                          size="sm"
                          variant="ghost"
                          iconOnly
                          title={t('taxonomy.editAria', { name: tag.name })}
                          aria-label={t('taxonomy.editAria', { name: tag.name })}
                          onClick={() => openEdit(tag)}
                        >
                          <Pencil size={15} />
                        </AdminButton>
                        <AdminButton
                          size="sm"
                          variant="destructive"
                          iconOnly
                          title={t('taxonomy.deleteAria', { name: tag.name })}
                          aria-label={t('taxonomy.deleteAria', { name: tag.name })}
                          onClick={() => {
                            setDeleteId(tag.id);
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
        <AdminDialogContent>
          <AdminDialogHeader>
            <AdminDialogTitle>{editing ? t('taxonomy.tags.edit') : t('taxonomy.tags.add')}</AdminDialogTitle>
            <AdminDialogDescription>{t('taxonomy.tags.dialogDesc')}</AdminDialogDescription>
          </AdminDialogHeader>
          <form className="adm-form" onSubmit={(e) => void handleSubmit(e)}>
            <label className="adm-field">
              <span className="adm-caps">{t('taxonomy.tags.name')}</span>
              <AdminInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </label>
            <AdminAccordion variant="tiles" defaultValue={[]} className="w-full">
              <AdminAccordionItem value="locale-names">
                <AdminAccordionTrigger>{t('taxonomy.localeNames')}</AdminAccordionTrigger>
                <AdminAccordionContent>
                  <div className="adm-form-grid">
                    {localeNameFields().map(({ key, label }) => (
                      <label key={key} className="adm-field">
                        <span className="adm-caps">{label}</span>
                        <AdminInput value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
                      </label>
                    ))}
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
              {t('studio.tagRemoval', { name: tags.find((row) => row.id === deleteId)?.name })}
            </AdminAlertDialogTitle>
            <AdminAlertDialogDescription>
              {t('taxonomy.tags.confirmBody')}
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
