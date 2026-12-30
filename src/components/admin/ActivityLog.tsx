import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  BookOpen,
  FileText,
  Heart,
  Inbox,
  MessageSquare,
  NotebookPen,
  RefreshCw,
} from 'lucide-react';
import type { ActivityEntry } from '@everme/api-types';
import { activityReport, kinds, type ActivitySearch } from '@/data/adminReports';
import { useAuth } from '@/contexts/auth';
import { useAdminT, at } from '@/i18n/admin-i18n';
import { AdminBadge, AdminButton, AdminRowButton, AdminSearchInput } from './AdminGlass';
import { AdminSelect, AdminDateField } from './AdminFields';
import AdminPager from './AdminPager';
import AdminLoading from './AdminLoading';
import { toast } from './adminToast';
import { PageHead } from './AdminPage';
import { reportStamp } from './reportMetrics';
import './Reports.css';

function beijingDate() {
  return new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
}
const glyphs = {
  document: FileText,
  thought: NotebookPen,
  comment: MessageSquare,
  reaction: Heart,
  daily: BookOpen,
  task: Inbox,
};
const actions = ['added', 'removed', 'approved', 'pending', 'rejected', 'paste', 'import', 'owner'];
function eventTitle(row: ActivityEntry) {
  if (row.kind === 'reaction') {
    const key = (
      { post: 'post', site: 'site', comment: 'commentReaction', thought: 'thoughtReaction' } as Record<string, string>
    )[row.title];
    return at(key ? 'reports.' + key : 'reports.reaction');
  }
  return row.title || at('reports.' + row.kind) + ' #' + row.reference;
}
function currentStatus(row: ActivityEntry) {
  if (row.kind === 'task') return at('tasks.' + row.status);
  if (['published', 'draft', 'scheduled', 'trashed'].includes(row.status)) return at('common.status.' + row.status);
  return actions.includes(row.status) ? at('reports.actions.' + row.status) : at('console.unknown');
}
function linkTo(row: ActivityEntry, owner: boolean) {
  switch (row.kind) {
    case 'document':
      return '/admin/posts/edit/' + row.reference;
    case 'thought':
      return owner ? '/admin/resources?item=thought%3A' + row.reference : '/admin/thoughts';
    case 'daily':
      return '/admin/daily?date=' + row.title;
    case 'task':
      return '/admin/inbox?filter=receipts&receipt=' + row.key.slice('task:'.length);
    case 'reaction':
      return '/admin/analytics?view=reactions';
    default:
      return '/admin/comments';
  }
}
function shortStamp(stamp: string) {
  const now = Date.now();
  if (reportStamp(new Date(now)).slice(0, 10) === stamp.slice(0, 10)) return at('desk.today') + ' ' + stamp.slice(11);
  if (reportStamp(new Date(now - 86400000)).slice(0, 10) === stamp.slice(0, 10))
    return at('desk.yesterday') + ' ' + stamp.slice(11);
  return stamp.slice(0, 4) === reportStamp(new Date(now)).slice(0, 4) ? stamp.slice(5) : stamp.slice(0, 10);
}
function Reference({ reference }: { reference: string }) {
  const { t } = useAdminT();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      setCopied(true);
    } catch {
      toast.error(t('desk.copyFailed'));
    }
  }
  return (
    <div className="activity-reference">
      <span title={reference}>{reference}</span>
      <AdminRowButton
        className="activity-copy"
        aria-label={t('desk.copy', { id: reference })}
        title={t('desk.copy', { id: reference })}
        data-copied={copied || undefined}
        onClick={() => void copy()}
      >
        {copied ? <Check size={15} aria-hidden /> : <Copy size={14} aria-hidden />}
        <output className="sr-only">{copied ? t('desk.copied') : ''}</output>
      </AdminRowButton>
    </div>
  );
}
function Item({ row, compact = false, owner }: { row: ActivityEntry; compact?: boolean; owner: boolean }) {
  const { t } = useAdminT();
  const type = kinds.find((k) => row.kind === k) ?? 'document';
  const Icon = glyphs[type];
  const title = eventTitle(row);
  const status = currentStatus(row);
  const time = new Date(row.occurredAt * 1000);
  const dest = linkTo(row, owner);
  const stamp = reportStamp(time);
  const tone =
    row.status === 'failure' || row.status === 'rejected'
      ? 'danger'
      : row.status === 'attention' || row.status === 'pending'
        ? 'warning'
        : ['published', 'approved', 'success'].includes(row.status)
          ? 'success'
          : 'muted';
  const glyph = (
    <span className="report-symbol" data-type={type}>
      <Icon size={16} aria-hidden />
    </span>
  );
  if (compact)
    return (
      <li>
        <Link to={dest} title={title} className="audit-recent">
          {glyph}
          <span>
            <strong>{title}</strong>
            <small>
              {row.title ? t('reports.' + type) + ' · ' : ''}
              {status}
            </small>
          </span>
          <time dateTime={time.toISOString()} title={stamp}>
            {shortStamp(stamp)}
          </time>
        </Link>
      </li>
    );
  const target =
    type === 'task'
      ? 'reports.taskRoute'
      : type === 'reaction'
        ? 'reports.reactionRoute'
        : type === 'comment'
          ? 'reports.commentRoute'
          : 'console.open';
  return (
    <tr>
      <td>
        <span className="activity-kind">
          {glyph}
          {t('reports.' + type)}
        </span>
      </td>
      <td className="activity-record">
        <Link to={dest} title={title}>
          {title}
        </Link>
      </td>
      <td>
        <AdminBadge size="sm" tone={tone}>
          {status}
        </AdminBadge>
      </td>
      <td>
        <time dateTime={time.toISOString()}>{stamp}</time>
      </td>
      <td>
        <Reference reference={row.reference} />
      </td>
      <td>
        <Link className="report-open" to={dest} aria-label={t(target) + ' · ' + title}>
          {t(target)}
          <ArrowUpRight size={14} aria-hidden />
        </Link>
      </td>
    </tr>
  );
}

export function RecentActivity({ limit }: { limit: number }) {
  const { t } = useAdminT(),
    { isOwner } = useAuth();
  const report = useQuery({ ...activityReport({}, isOwner), refetchInterval: 120_000 });
  if (report.isPending) return <AdminLoading />;
  if (report.isError)
    return (
      <div role="alert" className="desk-clear">
        {t('profile.readError')}
        <AdminButton size="sm" onClick={() => void report.refetch()}>
          {t('console.refresh')}
        </AdminButton>
      </div>
    );
  if (!report.data.total) return <p className="desk-clear">{t('desk.noActivity')}</p>;
  return (
    <ul className="report-compact-list desk-history">
      {report.data.rows.slice(0, limit).map((row) => (
        <Item key={row.key} compact row={row} owner={isOwner} />
      ))}
    </ul>
  );
}

function adjacentDay(day: string, offset: number) {
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export default function ActivityLog({ filters = {} }: { filters?: ActivitySearch }) {
  const { t } = useAdminT(),
    { isOwner } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState<string | null>(null);
  const [today, setToday] = useState(beijingDate);
  useEffect(() => {
    const refresh = () => setToday(beijingDate());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);
  const future = Boolean(filters.day && filters.day > today);
  const report = useQuery({ ...activityReport(filters, isOwner), enabled: !future });
  const change = (next: ActivitySearch) => {
    void navigate({
      to: '/admin/activity',
      search: { ...filters, page: undefined, ...next },
      replace: true,
      resetScroll: false,
    });
  };
  useEffect(() => {
    if (search === null || search.trim() === (filters.q ?? '')) return;
    const delay = setTimeout(() => {
      void navigate({
        to: '/admin/activity',
        search: { ...filters, page: undefined, q: search.trim() || undefined },
        replace: true,
        resetScroll: false,
      });
    }, 270);
    return () => clearTimeout(delay);
  }, [search, filters, navigate]);
  const [refreshed, setRefreshed] = useState(false);
  useEffect(() => {
    if (!refreshed) return;
    const timer = setTimeout(() => setRefreshed(false), 1600);
    return () => clearTimeout(timer);
  }, [refreshed]);
  const active = [filters.kind, filters.days, filters.q, filters.day, search].some(Boolean);
  const allowed = kinds.filter((k) => isOwner || (k !== 'task' && k !== 'daily'));
  return (
    <div className="adm-page activity-page">
      <PageHead
        title={t('nav.activity')}
        latin=""
        actions={
          <AdminButton
            disabled={future}
            loading={report.isFetching}
            onClick={() => void report.refetch().then((result) => setRefreshed(result.isSuccess))}
          >
            {refreshed ? <Check size={15} aria-hidden /> : <RefreshCw size={15} aria-hidden />}
            {t(refreshed ? 'desk.refreshDone' : 'console.refresh')}
          </AdminButton>
        }
      />
      <section className="report-panel activity-panel">
        <div className="activity-tools">
          <div className="activity-filter">
            <AdminSearchInput
              fullWidth
              label={t('reports.find')}
              placeholder={t('reports.find')}
              value={search ?? filters.q ?? ''}
              maxLength={100}
              onValueChange={setSearch}
            />
            <AdminSelect
              label={t('console.type')}
              value={filters.kind ?? ''}
              options={[
                { value: '', label: t('console.allTypes') },
                ...allowed.map((value) => ({ value, label: t('reports.' + value) })),
              ]}
              onChange={(value) => change({ kind: allowed.find((k) => k === value) })}
            />
            <AdminSelect
              label={t('console.range')}
              value={filters.day ? 'day' : String(filters.days ?? 0)}
              options={[
                { value: '0', label: t('console.allTime') },
                ...[7, 30, 90].map((n) => ({ value: String(n), label: t('console.days', { count: n }) })),
                ...(filters.day ? [{ value: 'day', label: t('reports.day') }] : []),
              ]}
              onChange={(value) =>
                value !== 'day' &&
                change({ day: undefined, days: ([7, 30, 90] as const).find((n) => String(n) === value) })
              }
            />
            <AdminDateField
              value={filters.day ?? ''}
              label={t('reports.day')}
              onChange={(day) => change({ days: undefined, day: day || undefined })}
            />
            <AdminButton
              variant="ghost"
              size="sm"
              disabled={!active}
              onClick={() => {
                setSearch(null);
                void navigate({ to: '/admin/activity', search: {}, replace: true });
              }}
            >
              {t('console.clear')}
            </AdminButton>
          </div>
          <div className="activity-summary">
            <div className="activity-window">
              <span aria-live="polite">{report.data ? t('console.count', { count: report.data.total }) : ''}</span>
              <span>{t('console.beijing')}</span>
            </div>
            {filters.day && (
              <fieldset className="activity-day-nav" aria-label={t('desk.changeDay')}>
                <AdminButton
                  size="sm"
                  iconOnly
                  aria-label={t('desk.prevDay')}
                  title={t('desk.prevDay')}
                  disabled={filters.day <= '0001-01-01' || future}
                  onClick={() => change({ day: adjacentDay(filters.day ?? today, -1) })}
                >
                  <ChevronLeft size={16} aria-hidden />
                </AdminButton>
                <AdminButton size="sm" disabled={filters.day === today} onClick={() => change({ day: today })}>
                  {t('desk.today')}
                </AdminButton>
                <AdminButton
                  size="sm"
                  iconOnly
                  aria-label={t('desk.nextDay')}
                  title={t('desk.nextDay')}
                  disabled={filters.day >= today}
                  onClick={() => change({ day: adjacentDay(filters.day ?? today, 1) })}
                >
                  <ChevronRight size={16} aria-hidden />
                </AdminButton>
              </fieldset>
            )}
            {report.data && (
              <AdminPager
                page={report.data.page}
                pages={Math.ceil(report.data.total / report.data.pageSize)}
                onChange={(page) => change({ page })}
              />
            )}
          </div>
        </div>
        {future ? (
          <p role="alert" className="report-empty">
            {t('reports.invalidDay')}
          </p>
        ) : report.isPending ? (
          <AdminLoading />
        ) : report.isError ? (
          <div role="alert" className="report-empty">
            {t('profile.readError')}{' '}
            <AdminButton size="sm" onClick={() => void report.refetch()}>
              {t('console.refresh')}
            </AdminButton>
          </div>
        ) : !report.data.rows.length ? (
          <p className="report-empty">{t('console.empty')}</p>
        ) : (
          <table className="report-table activity-table" aria-label={t('nav.activity')}>
            <thead>
              <tr>
                {['console.type', 'desk.item', 'console.status', 'console.time', 'desk.ref', 'console.action'].map(
                  (label) => (
                    <th key={label} scope="col">
                      {t(label)}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {report.data.rows.map((row) => (
                <Item key={row.key} row={row} owner={isOwner} />
              ))}
            </tbody>
          </table>
        )}
      </section>
      <p className="adm-form-note">{t('reports.disclosure')}</p>
    </div>
  );
}
