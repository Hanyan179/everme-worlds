import { useState } from 'react';
import type { TaskMessage } from '@everme/api-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useAuth } from '@/contexts/auth';
import { changeReadState, inboxKey, inboxQuery, TaskWriteError, type InboxFilter } from '@/data/taskInbox';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminBadge, AdminButton, AdminTabs } from './AdminGlass';
import { PageHead } from './AdminPage';
import AdminLoadError from './AdminLoadError';
import AdminLoading from './AdminLoading';
import AdminPager from './AdminPager';
import { formatWhen } from './adminFormat';
import { toast } from './adminToast';
import './TaskInbox.css';

const tones = { success: 'success', attention: 'warning', failure: 'danger' } as const;

export default function TaskInbox({ filter, receipt }: { filter: InboxFilter; receipt?: number }) {
  const { t } = useAdminT();
  const { isOwner, loading } = useAuth();
  const [page, setPage] = useState(1);
  const client = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({ ...inboxQuery(filter, page, receipt), enabled: isOwner });
  const mark = useMutation({
    mutationFn: changeReadState,
    onError: (error) => toast.error(t('tasks.' + (error instanceof TaskWriteError ? error.code : 'writeError'))),
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: inboxKey }),
        client.invalidateQueries({ queryKey: ['admin', 'stats', 'overview'] }),
      ]);
    },
  });
  if (loading || (isOwner && query.isPending)) return <AdminLoading page />;
  if (!isOwner)
    return (
      <div className="adm-page">
        <p role="alert">{t('tasks.ownerOnly')}</p>
      </div>
    );
  if (query.isError || !query.data)
    return <AdminLoadError title={t('nav.inbox')} busy={query.isFetching} retry={() => query.refetch()} />;
  const data = query.data;
  const receipts = filter === 'receipts';
  return (
    <div className="adm-page adm-page-narrow">
      <PageHead
        title={t('nav.inbox')}
        latin=""
        meta={t('tasks.unreadCount', { count: data.unread })}
        actions={
          <>
            <AdminButton onClick={() => void query.refetch()} loading={query.isFetching}>
              {t('tasks.refresh')}
            </AdminButton>
            <AdminButton asChild>
              <Link to="/admin/daily">{t('nav.daily')}</Link>
            </AdminButton>
            <AdminButton asChild>
              <Link to="/admin/integrations" search={{ view: 'tasks' }}>
                {t('nav.integrations')}
              </Link>
            </AdminButton>
          </>
        }
      />
      <section className="adm-sheet adm-stack task-inbox" aria-label={t('nav.inbox')}>
        <div className="adm-toolbar">
          <AdminTabs<InboxFilter>
            value={filter}
            aria-label={t('tasks.filter')}
            options={(['all', 'unread', 'receipts'] as const).map((value) => ({ value, label: t('tasks.' + value) }))}
            onValueChange={(value) =>
              void navigate({ to: '/admin/inbox', search: { filter: value === 'all' ? undefined : value } })
            }
          />
          {receipt && (
            <AdminButton asChild size="sm">
              <Link to="/admin/inbox" search={{ filter: 'receipts' }}>
                {t('tasks.allReceipts')}
              </Link>
            </AdminButton>
          )}
        </div>
        <p className="adm-form-note">{t(receipts ? 'tasks.receiptNote' : 'tasks.plainNote')}</p>
        {receipts && data.messages.length > 0 ? (
          <DeliveryTable rows={data.messages} />
        ) : receipt ? (
          <p className="adm-empty">{t('tasks.missingReceipt')}</p>
        ) : !data.messages.length ? (
          <div className="adm-empty">
            <p>{t(filter === 'unread' ? 'tasks.emptyUnread' : receipts ? 'tasks.emptyReceipts' : 'tasks.empty')}</p>
            {filter === 'unread' ? (
              <Link to="/admin/inbox">{t('tasks.all')}</Link>
            ) : (
              <Link to="/admin/integrations" search={{ view: 'tasks' }}>
                {t('tasks.manage')}
              </Link>
            )}
          </div>
        ) : (
          <ul className="adm-list">
            {data.messages.map((item) => (
              <li key={item.id} className="adm-row task-row">
                <div className="adm-row-main">
                  <div className="task-meta">
                    <AdminBadge size="sm" tone={tones[item.outcome]}>
                      {t('tasks.' + item.outcome)}
                    </AdminBadge>
                    <b>{item.sourceName}</b>
                    <time className="adm-meta" dateTime={new Date(item.receivedAt * 1000).toISOString()}>
                      {formatWhen(new Date(item.receivedAt * 1000), 'yyyy.MM.dd HH:mm')}
                    </time>
                    {!item.hasContent ? (
                      <span className="adm-meta">{t('tasks.receiptOnly')}</span>
                    ) : (
                      !item.read && (
                        <AdminBadge size="sm" tone="signal">
                          {t('tasks.unread')}
                        </AdminBadge>
                      )
                    )}
                  </div>
                  <h2 className="task-title" dir="auto">
                    {item.title}
                  </h2>
                  <p className="task-message" dir="auto">
                    {item.message}
                  </p>
                  <div className="adm-meta task-reference">
                    {t('tasks.event')} <bdi>{item.eventId}</bdi> · {t('tasks.source')}{' '}
                    <bdi>{item.sourceId.slice(0, 10)}</bdi>
                  </div>
                </div>
                {item.hasContent && (
                  <AdminButton
                    size="sm"
                    disabled={mark.isPending}
                    loading={mark.isPending && mark.variables.id === item.id}
                    onClick={() => mark.mutate(item)}
                  >
                    {t(item.read ? 'tasks.markUnread' : 'tasks.markRead')}
                  </AdminButton>
                )}
              </li>
            ))}
          </ul>
        )}
        <AdminPager page={data.page} pages={Math.ceil(data.total / data.pageSize)} onChange={setPage} />
      </section>
    </div>
  );
}

function DeliveryTable({ rows }: { rows: TaskMessage[] }) {
  const { t } = useAdminT();
  return (
    <div className="task-deliveries">
      <table className="adm-table adm-stack-table" aria-label={t('tasks.receipt')}>
        <thead>
          <tr>
            {['sender', 'eventId', 'outcome', 'delivery', 'receivedAt'].map((label) => (
              <th key={label} scope="col">
                {t('tasks.' + label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((item) => (
            <tr key={item.id}>
              <td className="adm-cell-title">
                <strong dir="auto">{item.sourceName}</strong>
                <small>
                  {t('tasks.source')} <bdi>{item.sourceId.slice(0, 10)}</bdi>
                </small>
              </td>
              <td className="adm-account-email">
                <bdi>{item.eventId}</bdi>
              </td>
              <td>
                <AdminBadge size="sm" tone={tones[item.outcome]}>
                  {t('tasks.' + item.outcome)}
                </AdminBadge>
              </td>
              <td>{t(!item.hasContent ? 'tasks.receiptOnly' : item.read ? 'tasks.read' : 'tasks.unread')}</td>
              <td>
                <time dateTime={new Date(item.receivedAt * 1000).toISOString()}>
                  {formatWhen(new Date(item.receivedAt * 1000), 'yyyy.MM.dd HH:mm')}
                </time>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
