import { Ellipsis, Trash2, ArrowUpRight, Plus } from 'lucide-react';
import AdminLoadError from './AdminLoadError';
import ContentOriginBadge from '@/components/common/ContentOriginBadge';
import { useDeferredValue, useState } from 'react';
import AdminPager from './AdminPager';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminDocumentRow } from '@everme/api-types';
import { Link, Navigate, useNavigate, useSearch } from '@tanstack/react-router';
import { toast } from './adminToast';

import { adminDocumentIndexQuery, invalidateTaxonomyCounts } from '@/data/adminData';
import { at, useAdminT } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import { authHeaders } from '@/lib/authToken';
import {
  AdminAlertDialog,
  AdminAlertDialogAction,
  AdminAlertDialogCancel,
  AdminAlertDialogContent,
  AdminAlertDialogDescription,
  AdminAlertDialogFooter,
  AdminAlertDialogHeader,
  AdminAlertDialogTitle,
  AdminBadge,
  AdminButton,
  AdminSearchInput,
  AdminDropdownMenu,
  AdminDropdownMenuItem,
  AdminDropdownMenuContent,
  AdminDropdownMenuTrigger,
  AdminTabs,
} from './AdminGlass';
import { postPath } from '../../lib/postPath';
import { articleDisplayDate } from '@/lib/serverDate';
import AdminLoading from './AdminLoading';
import { LocaleDots, PageHead, TabPanel } from './AdminPage';
import { TRASH_KEEP_DAYS, formatWhen, statusLabel, trashDaysLeft } from './adminFormat';

// 手記列表（2026-10 後台提案）：狀態用分頁切、可以只看缺譯文的，每篇後面五顆語系點。
// 篩選放在網址上（routes/admin/posts/index.tsx 的 validateSearch），總覽的「等你處理」直接連得進來。
//
// 讀網址用非嚴格的 useSearch、寫回去時直接指定 /admin/posts，而不是 getRouteApi('/admin/posts/')：
// 後者在元件不是掛在那條路由底下時會丟「Could not find an active match」——
// render-smoke.test 就是單獨掛它的，這樣元件也不綁死在某一條路由上。
// 值本身的驗證在路由的 validateSearch，這裡只挑出認得的幾種。
//
// 刪除是丟進回收桶（30 天後自動清掉），所以不先問；提示裡有「還原」。
// 永久刪除只在回收分頁裡，那裡才問一次。

const STATUSES = ['published', 'draft', 'scheduled', 'trashed'] as const;
type PostsStatus = (typeof STATUSES)[number];

function readFilters(search: {
  status?: unknown;
  missing?: unknown;
  project?: unknown;
  reference?: unknown;
}): PostsSearch {
  return {
    status: STATUSES.find((s) => s === search.status),
    missing: search.missing === true ? true : undefined,
    project: typeof search.project === 'string' ? search.project : undefined,
    reference: typeof search.reference === 'string' ? search.reference : undefined,
  };
}

interface PostsSearch {
  status?: PostsStatus;
  missing?: boolean;
  project?: string;
  reference?: string;
}

/** label 是語系檔的 key */
const TABS = [
  { key: undefined, label: 'posts.tabAll' },
  { key: 'published', label: 'common.status.published' },
  { key: 'draft', label: 'common.status.draft' },
  { key: 'scheduled', label: 'common.status.scheduled' },
  { key: 'trashed', label: 'common.status.trashed' },
] as const;

export default function PostsList() {
  const { t } = useAdminT();
  const queryClient = useQueryClient();
  const { status, missing, project, reference } = readFilters(useSearch({ strict: false }));
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const searchText = useDeferredValue(search.trim());
  const setFilters = (next: PostsSearch) => {
    setPage(1);
    void navigate({ to: '/admin/posts', search: { project, reference, ...next } });
  };
  const scope = new URLSearchParams({ page: String(page) });
  if (project) scope.set('project', project);
  if (reference) scope.set('reference', reference);
  if (status) scope.set('status', status);
  if (missing) scope.set('missing', 'true');
  if (searchText) scope.set('search', searchText);
  const query = useQuery(adminDocumentIndexQuery(scope.toString()));
  const { data, isPending } = query;
  const filtered = data?.rows ?? [];
  const [purgeTarget, setPurgeTarget] = useState<AdminDocumentRow | null>(null);
  // 「還剩幾天」算一次就好；render 裡直接 new Date() 每次重畫都會變
  const [now] = useState(() => new Date());

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin', 'posts'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    void invalidateTaxonomyCounts(queryClient);
  };

  const send = async (path: string, method: 'POST' | 'DELETE') => {
    const res = await fetch(path, { method, headers: authHeaders() });
    if (!res.ok) {
      throw new Error(apiErrorText(await res.json().catch(() => ({})), at, 'errors', `${res.status}`));
    }
  };

  const restore = async (post: AdminDocumentRow) => {
    try {
      await send(`/api/admin/posts/${post.id}/restore`, 'POST');
      toast.success(t('posts.restored', { title: post.title }));
      refresh();
    } catch (e) {
      toast.error(t('posts.restoreFailed', { message: e instanceof Error ? e.message : '' }));
    }
  };

  const moveToTrash = async (post: AdminDocumentRow) => {
    try {
      await send(`/api/admin/posts/${post.id}`, 'DELETE');
      toast(t('posts.trashedToast', { title: post.title }), {
        description: t('posts.trashedDesc', { days: TRASH_KEEP_DAYS }),
        action: { label: t('posts.restore'), onClick: () => void restore(post) },
      });
      refresh();
    } catch (e) {
      toast.error(t('posts.deleteFailed', { message: e instanceof Error ? e.message : '' }));
    }
  };

  const purge = async () => {
    if (!purgeTarget) return;
    try {
      await send(`/api/admin/posts/${purgeTarget.id}?permanent=true`, 'DELETE');
      toast.success(t('posts.purged'));
      refresh();
    } catch (e) {
      toast.error(t('posts.deleteFailed', { message: e instanceof Error ? e.message : '' }));
    } finally {
      setPurgeTarget(null);
    }
  };

  const countOf = (key?: PostsStatus) => data?.counts[key ?? 'all'] ?? 0;
  const scheduledCount = countOf('scheduled');

  /** 時間欄：排程的是預定發佈的時間、回收的是還剩幾天、其餘顯示文章日期 */
  const whenOf = (post: AdminDocumentRow) => {
    if (post.status === 'scheduled')
      return t('posts.whenScheduled', { when: formatWhen(post.publish_at, 'MM.dd HH:mm') });
    if (post.status === 'trashed') return t('posts.whenTrashed', { days: trashDaysLeft(post.trashed_at, now) });
    return articleDisplayDate(post.created_at);
  };

  if (reference && countOf() === 1 && filtered.length === 1 && status !== 'trashed')
    return <Navigate to="/admin/posts/edit/$id" params={{ id: String(filtered[0].id) }} replace />;
  if (query.isError)
    return <AdminLoadError title={t('console.documents')} busy={query.isFetching} retry={() => query.refetch()} />;
  return (
    <div className="adm-page document-list">
      <PageHead
        title={t('console.documents')}
        latin=""
        meta={
          isPending
            ? t('common.loading')
            : t('posts.meta', { total: countOf(), drafts: countOf('draft') }) +
              (scheduledCount ? t('posts.metaScheduled', { n: scheduledCount }) : '')
        }
        actions={
          <>
            {(!!project || !!reference) && (
              <AdminButton asChild>
                <Link to="/admin/posts" search={{}}>
                  {t('posts.allDocuments')}
                </Link>
              </AdminButton>
            )}
            <AdminButton asChild variant="primary">
              <Link to="/admin/posts/create">
                <Plus size={16} aria-hidden />
                {t('posts.newPost')}
              </Link>
            </AdminButton>
          </>
        }
      />

      <section className="adm-sheet adm-stack" aria-label={t('posts.listLabel')}>
        <div className="adm-toolbar">
          <div className="flex flex-wrap items-center gap-2">
            <AdminTabs
              aria-label={t('posts.listLabel')}
              value={status ?? 'all'}
              onValueChange={(next) =>
                setFilters({
                  status: next === 'all' ? undefined : (next as PostsStatus),
                  missing: next === 'all' || next === 'published' ? missing : undefined,
                })
              }
              options={TABS.map((tab) => ({
                value: tab.key ?? 'all',
                label: isPending ? t(tab.label) : `${t(tab.label)} (${countOf(tab.key)})`,
              }))}
            />
            <AdminButton
              size="sm"
              variant={missing ? 'primary' : 'secondary'}
              aria-pressed={missing === true}
              onClick={() =>
                setFilters({ status: missing ? status : 'published', missing: missing ? undefined : true })
              }
            >
              {t('posts.missing')}
            </AdminButton>
          </div>
          <AdminSearchInput
            label={t('posts.searchLabel')}
            value={search}
            onValueChange={(value) => {
              setPage(1);
              setSearch(value);
            }}
            placeholder={t('posts.searchPlaceholder')}
          />
        </div>

        <TabPanel tab={`${status ?? 'all'}:${missing ? 'missing' : ''}`}>
          {status === 'trashed' && <p className="adm-form-note">{t('posts.trashNote', { days: TRASH_KEEP_DAYS })}</p>}

          {isPending ? (
            <AdminLoading />
          ) : filtered.length === 0 ? (
            <div className="adm-empty">
              {status === 'trashed' ? (
                t('posts.emptyTrash')
              ) : countOf() === 0 ? (
                <>
                  {t('posts.noPosts')}
                  <Link to="/admin/posts/create">{t('posts.writeFirst')}</Link>
                </>
              ) : (
                t('posts.noMatch')
              )}
            </div>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table adm-stack-table">
                <thead>
                  <tr>
                    <th scope="col">{t('posts.col.title')}</th>
                    <th scope="col">{t('posts.col.category')}</th>
                    <th scope="col">{t('posts.col.locales')}</th>
                    <th scope="col">{t('posts.col.status')}</th>
                    <th scope="col">
                      {t(
                        status === 'trashed'
                          ? 'posts.retention'
                          : status === 'scheduled'
                            ? 'posts.scheduleDate'
                            : 'posts.col.when',
                      )}
                    </th>
                    <th scope="col">{t('posts.col.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((post) => (
                    <tr key={post.id} data-status={post.status}>
                      <td className="adm-cell-title">
                        {post.status === 'trashed' ? (
                          <span className="adm-title-link">{post.title}</span>
                        ) : (
                          <Link to="/admin/posts/edit/$id" params={{ id: String(post.id) }} className="adm-title-link">
                            {post.title}
                          </Link>
                        )}
                        {post.content_origin && (
                          <ContentOriginBadge
                            origin={post.content_origin}
                            label={t(`origin.platform.${post.content_origin.platform}`)}
                          />
                        )}
                        {post.tags.length > 0 && (
                          <span className="adm-meta adm-tags">{post.tags.map((tag) => `#${tag}`).join(' ')}</span>
                        )}
                      </td>
                      <td>
                        <span className="adm-cell-text">{post.category ?? t('posts.uncategorized')}</span>
                      </td>
                      <td>
                        <LocaleDots post={post} />
                      </td>
                      <td>
                        <AdminBadge
                          size="sm"
                          tone={
                            post.status === 'published'
                              ? 'success'
                              : post.status === 'scheduled'
                                ? 'signal'
                                : post.status === 'trashed'
                                  ? 'danger'
                                  : 'muted'
                          }
                          className="adm-status"
                          data-status={post.status}
                        >
                          {statusLabel(post.status)}
                        </AdminBadge>
                      </td>
                      <td>
                        <span className="adm-meta">{whenOf(post)}</span>
                      </td>
                      <td>
                        {post.status === 'trashed' ? (
                          <div className="adm-row-actions">
                            <AdminButton
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-label={t('posts.restoreAria', { title: post.title })}
                              onClick={() => void restore(post)}
                            >
                              {t('posts.restore')}
                            </AdminButton>
                            <AdminButton
                              type="button"
                              size="sm"
                              variant="destructive"
                              aria-label={t('posts.purgeAria', { title: post.title })}
                              onClick={() => setPurgeTarget(post)}
                            >
                              {t('posts.purge')}
                            </AdminButton>
                          </div>
                        ) : (
                          <div className="adm-row-actions">
                            <AdminButton asChild size="sm" variant="ghost">
                              <Link
                                to="/admin/posts/edit/$id"
                                params={{ id: String(post.id) }}

                                aria-label={t('posts.editAria', { title: post.title })}
                              >
                                {t('posts.edit')}
                              </Link>
                            </AdminButton>
                            {post.status === 'published' && (
                              <AdminButton asChild size="sm" variant="ghost" iconOnly>
                                <Link
                                  to={postPath(post)}
                                  target="_blank"

                                  aria-label={t('posts.openAria', { title: post.title })}
                                >
                                  <ArrowUpRight size={16} aria-hidden />
                                </Link>
                              </AdminButton>
                            )}
                            <AdminDropdownMenu>
                              <AdminDropdownMenuTrigger asChild>
                                <AdminButton
                                  size="sm"
                                  iconOnly
                                  variant="ghost"
                                  aria-label={t('posts.actionsFor', { title: post.title })}
                                >
                                  <Ellipsis size={17} aria-hidden />
                                </AdminButton>
                              </AdminDropdownMenuTrigger>
                              <AdminDropdownMenuContent align="end">
                                <AdminDropdownMenuItem
                                  aria-label={t('posts.deleteAria', { title: post.title })}
                                  onSelect={() => void moveToTrash(post)}
                                >
                                  <Trash2 size={16} aria-hidden />
                                  {t('posts.trash')}
                                </AdminDropdownMenuItem>
                              </AdminDropdownMenuContent>
                            </AdminDropdownMenu>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {data && (
            <>
              <p className="adm-meta">{t('posts.shown', { shown: filtered.length, total: data.counts.matched })}</p>
              <AdminPager page={data.page} pages={Math.ceil(data.counts.matched / data.pageSize)} onChange={setPage} />
            </>
          )}
        </TabPanel>
      </section>

      <AdminAlertDialog
        open={!!purgeTarget}
        onOpenChange={(open) => {
          if (!open) setPurgeTarget(null);
        }}
      >
        <AdminAlertDialogContent>
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>{t('posts.purgeTitle', { title: purgeTarget?.title ?? '' })}</AdminAlertDialogTitle>
            <AdminAlertDialogDescription>{t('posts.purgeBody')}</AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel>{t('posts.keep')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction action={purge} variant="destructive">
              {t('posts.purge')}
            </AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
    </div>
  );
}
