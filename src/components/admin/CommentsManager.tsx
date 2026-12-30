import { AdminRowButton } from './AdminGlass';
import AdminLoadError from './AdminLoadError';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminCommentRow } from '@everme/api-types';
import { toast } from './adminToast';

import {
  adminBlacklistQueryOptions,
  adminCommentsQueryOptions,
  adminKeywordFiltersQueryOptions,
} from '@/data/adminData';
import {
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
  AdminDialogFooter,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminGlassInput,
  AdminSearchInput,
  AdminTabCount,
  AdminTabs,
  AdminTextarea,
} from './AdminGlass';
import { at, useAdminT } from '@/i18n/admin-i18n';
import { jsonAuthHeaders } from '@/lib/authToken';
import AdminLoading from './AdminLoading';
import { AdminSelect } from './AdminFields';
import { PageHead, TabPanel } from './AdminPage';
import { formatWhen } from './adminFormat';
import './AdminReview.css';

// 留言審核（2026-10 後台提案）：左邊是清單，右邊是選中那一則的全文與動作。
// 審完自動停在下一則（批准之後那則從「待審」消失，選取落到清單的第一則），
// 鍵盤 j／k 上下、a 批准、s 垃圾、r 回覆。回覆直接寫在右邊，不再開對話框。
// 封鎖名單與關鍵字是同一排分頁裡的另外兩頁。

type Comment = AdminCommentRow;
type Status = 'pending' | 'approved' | 'spam' | 'trash';
type View = Status | 'all' | 'blacklist' | 'keywords';

const STATUSES: readonly string[] = ['pending', 'approved', 'spam', 'trash'] satisfies Status[];

const PAGE_SIZE = 50;

/** 狀態名；後端回了這裡沒列到的值（或 null）就照原樣顯示 */
const statusLabel = (s: string | null) => (s ? (STATUSES.includes(s) ? at(`comments.status.${s}`) : s) : '');

/** 這則留言留在哪裡：手記、碎念，或兩者都不是的留言板 */
function placeOf(c: Comment): { label: string; href: string | null } {
  if (c.post_id)
    return {
      label: c.post_title
        ? at('comments.place.titled', { title: c.post_title })
        : at('comments.place.post', { id: c.post_id }),
      href: `/blog/${c.post_id}`,
    };
  if (c.thought_id)
    return { label: at('comments.place.thought', { id: c.thought_id }), href: `/thinking/${c.thought_id}` };
  return { label: at('comments.place.board'), href: '/messages' };
}

export default function CommentsManager() {
  const { t } = useAdminT();
  const queryClient = useQueryClient();
  const [view, setView] = useState<View>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');
  const replyRef = useRef<HTMLTextAreaElement>(null);

  const [editDialog, setEditDialog] = useState<{ open: boolean; comment: Comment | null }>({
    open: false,
    comment: null,
  });
  const [editText, setEditText] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const [newBlacklistIp, setNewBlacklistIp] = useState('');
  const [newBlacklistReason, setNewBlacklistReason] = useState('');
  const [newKeyword, setNewKeyword] = useState('');
  const [newKeywordAction, setNewKeywordAction] = useState('spam');

  const isList = view !== 'blacklist' && view !== 'keywords';

  // 留言列表由 TanStack Query 讀（分頁／篩選進 queryKey）；封鎖名單、關鍵字切到那一頁才抓
  const commentsQuery = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (isList && view !== 'all') params.set('status', view);
    if (searchQuery) params.set('search', searchQuery);
    return params.toString();
  }, [page, view, isList, searchQuery]);
  const primaryQuery = useQuery(adminCommentsQueryOptions(commentsQuery));
  const { data: commentsData, isPending } = primaryQuery;
  const comments: Comment[] = commentsData?.comments ?? [];
  const counts = commentsData?.counts ?? { pending: 0, approved: 0, spam: 0, trash: 0 };
  const total = commentsData?.total ?? 0;

  const secondaryQuery = useQuery({ ...adminBlacklistQueryOptions, enabled: view === 'blacklist' });
  const { data: blacklist = [] } = secondaryQuery;
  const thirdQuery = useQuery({ ...adminKeywordFiltersQueryOptions, enabled: view === 'keywords' });
  const { data: keywordFilters = [] } = thirdQuery;

  // 選取跟著資料走：選中的那則不在清單裡了（審完、換頁、換分頁），就落到第一則
  const selected: Comment | null = comments.find((c) => c.id === selectedId) ?? comments.at(0) ?? null;

  const invalidateComments = () => queryClient.invalidateQueries({ queryKey: ['admin', 'comments'] });
  const invalidateBlacklist = () => queryClient.invalidateQueries({ queryKey: adminBlacklistQueryOptions.queryKey });
  const invalidateKeywords = () =>
    queryClient.invalidateQueries({ queryKey: adminKeywordFiltersQueryOptions.queryKey });

  const switchView = (next: View) => {
    setView(next);
    setPage(1);
    setSelectedId(null);
  };

  // ── 動作 ──
  const updateStatus = async (id: number, status: Status) => {
    try {
      const res = await fetch(`/api/admin/comments/${id}/status`, {
        method: 'PATCH',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        toast.success(t(`comments.done.${status}`));
        void invalidateComments();
      } else {
        toast.error(t('comments.actionFailed'));
      }
    } catch {
      toast.error(t('comments.actionFailed'));
    }
  };

  const handleReply = async () => {
    if (!selected || !replyText.trim()) return;
    try {
      const res = await fetch(`/api/admin/comments/${selected.id}/reply`, {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ content: replyText }),
      });
      if (res.ok) {
        toast.success(t('comments.replied'));
        setReplyText('');
        void invalidateComments();
      } else {
        toast.error(t('comments.replyFailed'));
      }
    } catch {
      toast.error(t('comments.replyFailed'));
    }
  };

  const handleEdit = async () => {
    if (!editText.trim()) return;
    try {
      const res = await fetch(`/api/admin/comments/${editDialog.comment?.id}`, {
        method: 'PUT',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ content: editText }),
      });
      if (res.ok) {
        toast.success(t('comments.edited'));
        setEditDialog({ open: false, comment: null });
        void invalidateComments();
      }
    } catch {
      toast.error(t('comments.editFailed'));
    }
  };

  const handleDelete = async () => {
    try {
      const res = await fetch(`/api/admin/comments/${deleteId}`, { method: 'DELETE', headers: jsonAuthHeaders() });
      if (res.ok) {
        toast.success(t('comments.deleted'));
        setDeleteId(null);
        void invalidateComments();
      }
    } catch {
      toast.error(t('comments.deleteFailed'));
    }
  };

  const blockIp = async (ip: string) => {
    try {
      const res = await fetch('/api/admin/blacklist', {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ ip, reason: t('comments.blockReason') }),
      });
      if (res.ok) toast.success(t('comments.blocked', { ip }));
    } catch {
      toast.error(t('comments.blockFailed'));
    }
  };

  const addBlacklist = async () => {
    if (!newBlacklistIp.trim()) return;
    try {
      const res = await fetch('/api/admin/blacklist', {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ ip: newBlacklistIp, reason: newBlacklistReason }),
      });
      if (res.ok) {
        toast.success(t('comments.blacklistAdded'));
        setNewBlacklistIp('');
        setNewBlacklistReason('');
        void invalidateBlacklist();
      }
    } catch {
      toast.error(t('comments.actionFailed'));
    }
  };

  const removeBlacklist = async (id: number) => {
    try {
      const res = await fetch(`/api/admin/blacklist/${id}`, { method: 'DELETE', headers: jsonAuthHeaders() });
      if (res.ok) {
        toast.success(t('comments.removed'));
        void invalidateBlacklist();
      }
    } catch {
      toast.error(t('comments.actionFailed'));
    }
  };

  const addKeyword = async () => {
    if (!newKeyword.trim()) return;
    try {
      const res = await fetch('/api/admin/keyword-filters', {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ keyword: newKeyword, action: newKeywordAction }),
      });
      if (res.ok) {
        toast.success(t('comments.keywordAdded'));
        setNewKeyword('');
        void invalidateKeywords();
      }
    } catch {
      toast.error(t('comments.actionFailed'));
    }
  };

  const removeKeyword = async (id: number) => {
    try {
      const res = await fetch(`/api/admin/keyword-filters/${id}`, { method: 'DELETE', headers: jsonAuthHeaders() });
      if (res.ok) {
        toast.success(t('comments.removed'));
        void invalidateKeywords();
      }
    } catch {
      toast.error(t('comments.actionFailed'));
    }
  };

  // ── 鍵盤：j／k 上下、a 批准、s 垃圾、r 回覆。打字、開著對話框、按著修飾鍵時不攔 ──
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!isList || !selected || e.metaKey || e.ctrlKey || e.altKey) return;
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    const index = comments.findIndex((c) => c.id === selected.id);
    const move = (to: Comment | undefined) => to && setSelectedId(to.id);
    switch (e.key) {
      case 'j':
        move(comments[index + 1]);
        break;
      case 'k':
        move(comments[index - 1]);
        break;
      case 'a':
        if (selected.status !== 'approved') void updateStatus(selected.id, 'approved');
        break;
      case 's':
        if (selected.status !== 'spam') void updateStatus(selected.id, 'spam');
        break;
      case 'r':
        replyRef.current?.focus();
        break;
      default:
        return;
    }
    e.preventDefault();
  });

  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const totalAll = counts.pending + counts.approved + counts.spam + counts.trash;
  const tabs: { key: View; label: string; count?: number }[] = [
    { key: 'pending', label: t('comments.status.pending'), count: counts.pending },
    { key: 'approved', label: t('comments.status.approved'), count: counts.approved },
    { key: 'spam', label: t('comments.status.spam'), count: counts.spam },
    { key: 'trash', label: t('comments.status.trash'), count: counts.trash },
    { key: 'all', label: t('comments.tabs.all'), count: totalAll },
    { key: 'blacklist', label: t('comments.tabs.blacklist') },
    { key: 'keywords', label: t('comments.tabs.keywords') },
  ];

  const failed = [
    primaryQuery,
    ...(view === 'blacklist' ? [secondaryQuery] : view === 'keywords' ? [thirdQuery] : []),
  ].find((query) => query.isError);
  if (failed)
    return <AdminLoadError title={t('nav.comments')} busy={failed.isFetching} retry={() => failed.refetch()} />;
  return (
    <div className="adm-page">
      <PageHead
        title={t('nav.comments')}
        latin="Signals"
        meta={commentsData ? t('comments.meta', { pending: counts.pending, total: totalAll }) : t('common.loading')}
      />

      <section className="adm-stack" aria-label={t('comments.reviewLabel')}>
        <div className="adm-toolbar">
          <AdminTabs
            aria-label={t('comments.reviewLabel')}
            value={view}
            onValueChange={switchView}
            options={tabs.map((tab) => ({
              value: tab.key,
              label: (
                <>
                  {tab.label}
                  {tab.count !== undefined && <AdminTabCount>{tab.count}</AdminTabCount>}
                </>
              ),
            }))}
          />
          {isList && (
            <AdminSearchInput
              label={t('comments.searchLabel')}
              placeholder={t('comments.searchPlaceholder')}
              value={searchQuery}
              onValueChange={(next) => {
                setSearchQuery(next);
                setPage(1);
              }}
            />
          )}
        </div>

        <TabPanel tab={view}>
          {isList &&
            (isPending ? (
              <AdminLoading />
            ) : comments.length === 0 ? (
              <p className="adm-empty">
                {searchQuery
                  ? t('comments.noMatch')
                  : view === 'all'
                    ? t('comments.empty')
                    : t('comments.emptyIn', { status: statusLabel(view) })}
              </p>
            ) : (
              <div className="adm-review">
                <ul className="adm-review-list" aria-label={t('comments.listLabel')}>
                  {comments.map((c) => (
                    <li key={c.id}>
                      <AdminRowButton
                        type="button"
                        className="adm-review-item"
                        aria-pressed={selected?.id === c.id}
                        aria-label={t('comments.itemLabel', { author: c.author, content: c.content })}
                        onClick={() => setSelectedId(c.id)}
                      >
                        <span className="adm-tab-dot" aria-hidden="true" />
                        <span className="adm-review-item-main">
                          <span className="adm-review-item-top">
                            <span className="adm-review-who">{c.author}</span>
                            <span className="adm-meta">{formatWhen(c.created_at)}</span>
                          </span>
                          <span className="adm-meta adm-review-where">
                            {placeOf(c).label}
                            {view === 'all' && c.status ? ` · ${statusLabel(c.status)}` : ''}
                          </span>
                          <span className="adm-review-excerpt">{c.content}</span>
                        </span>
                      </AdminRowButton>
                    </li>
                  ))}
                </ul>

                {selected && (
                  <section className="adm-review-detail" aria-label={t('comments.detailLabel')}>
                    <div className="adm-review-head">
                      <div className="adm-head-text">
                        <span className="adm-review-name">
                          {selected.author}
                          {selected.is_admin ? <span className="adm-meta"> · {t('comments.owner')}</span> : null}
                        </span>
                        <span className="adm-meta">
                          {formatWhen(selected.created_at, 'yyyy.MM.dd HH:mm')}
                          {selected.email ? ` · ${selected.email}` : ''}
                          {selected.ip ? ` · IP ${selected.ip}` : ''}
                          {selected.status ? ` · ${statusLabel(selected.status)}` : ''}
                        </span>
                      </div>
                      {placeOf(selected).href && (
                        <a
                          href={placeOf(selected).href ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="adm-row-action"
                        >
                          {t('comments.openIn', { place: placeOf(selected).label })}
                        </a>
                      )}
                    </div>

                    {selected.parent_id ? (
                      <p className="adm-meta">{t('comments.replyTo', { id: selected.parent_id })}</p>
                    ) : null}
                    <p className="adm-review-body">{selected.content}</p>

                    <div className="adm-review-actions">
                      {selected.status !== 'approved' && (
                        <AdminButton variant="primary" onClick={() => void updateStatus(selected.id, 'approved')}>
                          {t('comments.approve')} <kbd>A</kbd>
                        </AdminButton>
                      )}
                      {selected.status !== 'spam' && (
                        <AdminButton onClick={() => void updateStatus(selected.id, 'spam')}>
                          {t('comments.markSpam')} <kbd>S</kbd>
                        </AdminButton>
                      )}
                      {selected.status !== 'trash' && (
                        <AdminButton onClick={() => void updateStatus(selected.id, 'trash')}>
                          {t('comments.toTrash')}
                        </AdminButton>
                      )}
                      <AdminButton
                        onClick={() => {
                          setEditDialog({ open: true, comment: selected });
                          setEditText(selected.content);
                        }}
                      >
                        {t('comments.edit')}
                      </AdminButton>
                      <span className="adm-review-gap" />
                      {selected.ip && (
                        <AdminButton
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => {
                            if (selected.ip) void blockIp(selected.ip);
                          }}
                        >
                          {t('comments.blockIp')}
                        </AdminButton>
                      )}
                      {selected.status === 'trash' && (
                        <AdminButton
                          type="button"
                          size="sm"
                          variant="destructive"
                          onClick={() => setDeleteId(selected.id)}
                        >
                          {t('comments.deleteForever')}
                        </AdminButton>
                      )}
                    </div>

                    <form
                      className="adm-review-reply"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleReply();
                      }}
                    >
                      <label className="adm-caps" htmlFor="adm-reply">
                        {t('comments.replyAs')}
                      </label>
                      <AdminTextarea
                        id="adm-reply"
                        ref={replyRef}
                        rows={3}
                        value={replyText}
                        placeholder={t('comments.replyPlaceholder')}
                        onChange={(e) => setReplyText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                            e.preventDefault();
                            void handleReply();
                          }
                        }}
                      />
                      <div className="adm-review-reply-foot">
                        <span className="adm-meta">{t('comments.shortcuts')}</span>
                        <AdminButton type="submit" disabled={!replyText.trim()}>
                          {t('comments.sendReply')}
                        </AdminButton>
                      </div>
                    </form>
                  </section>
                )}
              </div>
            ))}

          {isList && total > PAGE_SIZE && (
            <div className="adm-pager">
              <AdminButton size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                {t('comments.prev')}
              </AdminButton>
              <span className="adm-meta">{t('comments.pageInfo', { page, total })}</span>
              <AdminButton size="sm" disabled={comments.length < PAGE_SIZE} onClick={() => setPage((p) => p + 1)}>
                {t('comments.next')}
              </AdminButton>
            </div>
          )}

          {view === 'blacklist' && (
            <div className="adm-stack">
              <form
                className="adm-inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addBlacklist();
                }}
              >
                <AdminGlassInput
                  clearable
                  className="adm-glass-search-compact"
                  aria-label={t('comments.ip')}
                  placeholder={t('comments.ip')}
                  value={newBlacklistIp}
                  onValueChange={setNewBlacklistIp}
                />
                <AdminGlassInput
                  clearable
                  className="adm-grow"
                  aria-label={t('comments.reason')}
                  placeholder={t('comments.reasonPlaceholder')}
                  value={newBlacklistReason}
                  onValueChange={setNewBlacklistReason}
                />
                <AdminButton type="submit">{t('comments.block')}</AdminButton>
              </form>
              {blacklist.length === 0 ? (
                <p className="adm-empty">{t('comments.blacklistEmpty')}</p>
              ) : (
                <ul className="adm-list">
                  {blacklist.map((b) => (
                    <li key={b.id} className="adm-row">
                      <span className="adm-row-main">
                        <span className="adm-row-title adm-mono">{b.ip}</span>
                        <span className="adm-meta">
                          {b.reason ? `${b.reason} · ` : ''}
                          {formatWhen(b.created_at, 'yyyy.MM.dd')}
                        </span>
                      </span>
                      <AdminButton
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={t('comments.unblockLabel', { ip: b.ip })}
                        onClick={() => void removeBlacklist(b.id)}
                      >
                        {t('comments.unblock')}
                      </AdminButton>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {view === 'keywords' && (
            <div className="adm-stack">
              <form
                className="adm-inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addKeyword();
                }}
              >
                <AdminGlassInput
                  clearable
                  className="adm-grow"
                  aria-label={t('comments.keyword')}
                  placeholder={t('comments.keyword')}
                  value={newKeyword}
                  onValueChange={setNewKeyword}
                />
                <AdminSelect
                  label={t('comments.keywordAction')}
                  value={newKeywordAction}
                  onChange={setNewKeywordAction}
                  options={[
                    { value: 'spam', label: t('comments.actionSpam') },
                    { value: 'reject', label: t('comments.actionReject') },
                  ]}
                />
                <AdminButton type="submit">{t('comments.add')}</AdminButton>
              </form>
              {keywordFilters.length === 0 ? (
                <p className="adm-empty">{t('comments.keywordsEmpty')}</p>
              ) : (
                <ul className="adm-chips">
                  {keywordFilters.map((f) => (
                    <li key={f.id} className="adm-chip">
                      {f.keyword}
                      <span className="adm-meta">
                        {f.action === 'reject' ? t('comments.chipReject') : t('comments.chipSpam')}
                      </span>
                      <button
                        type="button"
                        className="adm-chip-x"
                        aria-label={t('comments.removeKeyword', { keyword: f.keyword })}
                        onClick={() => void removeKeyword(f.id)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </TabPanel>
      </section>

      <AdminDialog open={editDialog.open} onOpenChange={(o) => setEditDialog({ open: o, comment: editDialog.comment })}>
        <AdminDialogContent size="sm">
          <AdminDialogHeader>
            <AdminDialogTitle>{t('comments.editTitle')}</AdminDialogTitle>
            <AdminDialogDescription>{t('comments.editDesc')}</AdminDialogDescription>
          </AdminDialogHeader>
          <AdminTextarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            aria-label={t('comments.contentLabel')}
            className="adm-dialog-textarea"
          />
          <AdminDialogFooter>
            <AdminButton onClick={() => setEditDialog({ open: false, comment: null })}>
              {t('comments.cancel')}
            </AdminButton>
            <AdminButton variant="primary" onClick={() => void handleEdit()}>
              {t('comments.saveEdit')}
            </AdminButton>
          </AdminDialogFooter>
        </AdminDialogContent>
      </AdminDialog>

      <AdminAlertDialog
        open={!!deleteId}
        onOpenChange={(o) => {
          if (!o) setDeleteId(null);
        }}
      >
        <AdminAlertDialogContent>
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>{t('comments.deleteTitle')}</AdminAlertDialogTitle>
            <AdminAlertDialogDescription>{t('comments.deleteDesc')}</AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel>{t('comments.cancel')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction action={handleDelete} variant="destructive">
              {t('comments.deleteConfirm')}
            </AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
    </div>
  );
}
