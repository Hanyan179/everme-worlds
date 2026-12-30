import AdminLoadError from './AdminLoadError';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SubscriberRow } from '@everme/api-types';
import { toast } from './adminToast';

import { adminSubscribersByStatusQueryOptions } from '@/data/adminData';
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
  AdminSearchInput,
  AdminTabCount,
  AdminTabs,
} from './AdminGlass';
import { at, useAdminT } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import { jsonAuthHeaders } from '@/lib/authToken';
import { lookupOr } from '../../lib/tableLookup';
import AdminLoading from './AdminLoading';
import { PageHead, TabPanel } from './AdminPage';
import { formatWhen } from './adminFormat';

// 電子報（2026-10 後台提案的「回」）：訂閱中／已退訂兩個分頁，一位一列。
// 新文章要寄電子報是在編輯器的「發佈時推送 Newsletter」，這裡只管名單。

/** `GET /api/newsletter/subscribers` 的單列，型別由後端 Rust struct 生成（見 backend/SPECTA_PLAN.md）。 */
type Subscriber = SubscriberRow;
type Status = 'active' | 'unsubscribed';

const TABS: readonly Status[] = ['active', 'unsubscribed'];

export default function SubscribersManager() {
  const { t } = useAdminT();
  const queryClient = useQueryClient();
  const primaryQuery = useQuery(adminSubscribersByStatusQueryOptions('active'));
  const { data: active = [], isPending: la } = primaryQuery;
  const secondaryQuery = useQuery(adminSubscribersByStatusQueryOptions('unsubscribed'));
  const { data: unsubscribed = [], isPending: lu } = secondaryQuery;
  const lists = useMemo<Record<Status, Subscriber[]>>(() => ({ active, unsubscribed }), [active, unsubscribed]);
  const isPending = la || lu;
  const [tab, setTab] = useState<Status>('active');
  const [search, setSearch] = useState('');
  const [toUnsubscribe, setToUnsubscribe] = useState<Subscriber | null>(null);

  // 退訂之後兩份名單一起重抓（prefix invalidate）
  const invalidateSubs = () => queryClient.invalidateQueries({ queryKey: ['admin', 'subscribers'] });

  const q = search.trim().toLowerCase();
  const visible = lookupOr(lists, tab, []).filter(
    (s) => !q || s.email.toLowerCase().includes(q) || (s.name ?? '').toLowerCase().includes(q),
  );

  const handleUnsubscribe = async (sub: Subscriber) => {
    try {
      const res = await fetch('/api/newsletter/unsubscribe', {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ email: sub.email }),
      });
      if (!res.ok) {
        const data: unknown = await res.json().catch(() => ({}));
        throw new Error(apiErrorText(data, at, 'errors', t('subscribers.unsubscribeFailed')));
      }
      toast.success(t('subscribers.unsubscribed', { email: sub.email }));
      void invalidateSubs();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('subscribers.unsubscribeFailed'));
    }
  };

  const exportCSV = () => {
    const rows = visible.map((s) => [s.email, s.name ?? '', s.status, s.subscribed_at ?? '', s.unsubscribed_at ?? '']);
    const csv = [['email', 'name', 'status', 'subscribed_at', 'unsubscribed_at'], ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `subscribers-${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const failed = [primaryQuery, secondaryQuery].find((query) => query.isError);
  if (failed)
    return <AdminLoadError title={t('nav.subscribers')} busy={failed.isFetching} retry={() => failed.refetch()} />;
  return (
    <div className="adm-page adm-page-narrow">
      <PageHead
        title={t('nav.subscribers')}
        latin="Newsletter"
        meta={
          isPending
            ? t('common.loading')
            : t('subscribers.meta', { active: active.length, unsubscribed: unsubscribed.length })
        }
        actions={
          <>
            <AdminButton onClick={() => void invalidateSubs()} disabled={isPending}>
              {t('subscribers.refresh')}
            </AdminButton>
            <AdminButton onClick={exportCSV} disabled={visible.length === 0}>
              {t('subscribers.exportCsv')}
            </AdminButton>
          </>
        }
      />

      <section className="adm-stack" aria-label={t('subscribers.listLabel')}>
        <div className="adm-toolbar">
          <AdminTabs
            aria-label={t('subscribers.listLabel')}
            value={tab}
            onValueChange={setTab}
            options={TABS.map((key) => ({
              value: key,
              label: (
                <>
                  {t(`subscribers.tabs.${key}`)}
                  {!isPending && <AdminTabCount>{lists[key].length}</AdminTabCount>}
                </>
              ),
            }))}
          />
          <AdminSearchInput
            label={t('subscribers.searchLabel')}
            value={search}
            onValueChange={setSearch}
            placeholder={t('subscribers.searchPlaceholder')}
          />
        </div>

        <TabPanel tab={tab}>
          {isPending ? (
            <AdminLoading />
          ) : visible.length === 0 ? (
            <p className="adm-empty">
              {q
                ? t('subscribers.noMatch')
                : tab === 'active'
                  ? t('subscribers.emptyActive')
                  : t('subscribers.emptyUnsubscribed')}
            </p>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th scope="col">{t('subscribers.col.email')}</th>
                    <th scope="col">{t('subscribers.col.name')}</th>
                    <th scope="col">{t('subscribers.col.subscribed')}</th>
                    <th scope="col">{t('subscribers.col.unsubscribed')}</th>
                    <th scope="col">
                      <span className="sr-only">{t('subscribers.col.actions')}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((s) => (
                    <tr key={s.id}>
                      <td className="adm-cell-title">
                        <span className="adm-cell-name adm-mono">{s.email}</span>
                      </td>
                      <td>
                        <span className="adm-cell-text">{s.name ?? '—'}</span>
                      </td>
                      <td>
                        <span className="adm-meta">{formatWhen(s.subscribed_at, 'yyyy.MM.dd') || '—'}</span>
                      </td>
                      <td>
                        <span className="adm-meta">{formatWhen(s.unsubscribed_at, 'yyyy.MM.dd') || '—'}</span>
                      </td>
                      <td>
                        {s.status === 'active' && (
                          <div className="adm-row-actions">
                            <AdminButton
                              type="button"
                              size="sm"
                              variant="destructive"
                              aria-label={t('subscribers.markLabel', { email: s.email })}
                              onClick={() => setToUnsubscribe(s)}
                            >
                              {t('subscribers.mark')}
                            </AdminButton>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabPanel>
      </section>

      <AdminAlertDialog
        open={toUnsubscribe !== null}
        onOpenChange={(open) => {
          if (!open) setToUnsubscribe(null);
        }}
      >
        <AdminAlertDialogContent>
          <AdminAlertDialogHeader>
            <AdminAlertDialogTitle>{t('subscribers.confirmTitle')}</AdminAlertDialogTitle>
            <AdminAlertDialogDescription>
              {t('subscribers.confirmDesc', { email: toUnsubscribe?.email ?? '' })}
            </AdminAlertDialogDescription>
          </AdminAlertDialogHeader>
          <AdminAlertDialogFooter>
            <AdminAlertDialogCancel>{t('subscribers.cancel')}</AdminAlertDialogCancel>
            <AdminAlertDialogAction
              variant="destructive"
              action={async () => {
                if (toUnsubscribe) await handleUnsubscribe(toUnsubscribe);
              }}
            >
              {t('subscribers.mark')}
            </AdminAlertDialogAction>
          </AdminAlertDialogFooter>
        </AdminAlertDialogContent>
      </AdminAlertDialog>
    </div>
  );
}
