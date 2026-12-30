import { motion, MotionConfig } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowRight,
  ChevronRight,
  CalendarDays,
  CheckCircle2,
  Eye,
  FilePenLine,
  FileText,
  Inbox,
  Languages,
  Link2,
  MessageSquare,
  NotebookPen,
  Plus,
  SquarePen,
} from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { inventoryQuery, sceneIndexQuery } from '@/data/studio';
import { ResourceSnapshot } from './ResourceInsights';
import { adminOverviewQuery } from '@/data/adminData';
import AdminLoadError from './AdminLoadError';
import { adminLang, useAdminT } from '@/i18n/admin-i18n';
import AdminLoading from './AdminLoading';
import { AdminBadge, AdminButton, AdminCounter } from './AdminGlass';
import { PageHead } from './AdminPage';
import { formatWhen, statusLabel } from './adminFormat';
import type { AdminOverview, AdminStats, AdminDocumentRow } from '@everme/api-types';
import { HorizonLink } from './HorizonLink';
import { ReportNumber } from './ReportNumber';
import { CreationSummary } from './CreationSummary';
import { number, compactNumber, reportStamp } from './reportMetrics';
import { AdminIcon } from './adminIcons';
import { RecentActivity } from './ActivityLog';
import './Reports.css';
import './AdminDashboard.css';

export default function AdminDashboard() {
  const { t } = useAdminT();
  const { isOwner, loading } = useAuth();
  const overview = useQuery({ ...adminOverviewQuery(isOwner), enabled: !loading });
  const inventory = useQuery({ ...inventoryQuery, enabled: isOwner && !loading });
  const scenes = useQuery({ ...sceneIndexQuery, enabled: isOwner && !loading });
  if (loading || overview.isPending) return <AdminLoading page />;
  if (overview.isError)
    return <AdminLoadError title={t('dashboard.title')} busy={overview.isFetching} retry={() => overview.refetch()} />;

  const data = overview.data;
  const empty = !data.stats.totalPosts && !data.stats.thoughts;
  const hasLibrary =
    isOwner && (inventory.data?.kinds.some((row) => row.total > 0) === true || (scenes.data?.scenes.length ?? 0) > 0);
  const moment = new Date(overview.dataUpdatedAt);
  const date = new Intl.DateTimeFormat(adminLang(), {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(moment);
  const day = new Intl.DateTimeFormat(adminLang(), { timeZone: 'Asia/Shanghai', weekday: 'long' }).format(moment);
  const time = new Intl.DateTimeFormat(adminLang(), {
    timeZone: 'Asia/Shanghai',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(moment);
  return (
    <div className="adm-page adm-overview" lang={adminLang()}>
      <PageHead
        title={t('dashboard.title')}
        latin=""
        meta={
          <time
            className="desk-date"
            dateTime={moment.toISOString()}
            title={t('console.beijing') + ' · ' + t('desk.asOf', { time })}
          >
            <CalendarDays size={15} aria-hidden />
            {date} {day}
          </time>
        }
        actions={
          <>
            <AdminButton asChild>
              {isOwner ? (
                <Link to="/admin/resources" search={{ create: 'thought' }}>
                  <SquarePen size={16} />
                  {t('dashboard.writeThought')}
                </Link>
              ) : (
                <Link to="/admin/thoughts">{t('dashboard.writeThought')}</Link>
              )}
            </AdminButton>
            <AdminButton asChild variant="primary">
              <Link to="/admin/posts/create">
                <Plus size={17} />
                {t('dashboard.writePost')}
              </Link>
            </AdminButton>
          </>
        }
      />

      <Overview stats={data.stats} owner={isOwner} hasLibrary={hasLibrary} />
      <div className="desk-layout">
        <div className="desk-contents">
          <CreationSummary fallback={empty && isOwner ? <GetStarted /> : undefined} />
          {!empty && <RecentDocuments recent={data.recent} />}
        </div>
        <div className="desk-aside">
          <WorkRail data={data} isOwner={isOwner}>
            {isOwner && inventory.data && <ResourceSnapshot data={inventory.data} scenes={scenes.data} />}
          </WorkRail>
        </div>
      </div>
    </div>
  );
}

function Overview({ stats: s, owner, hasLibrary }: { stats: AdminStats; owner: boolean; hasLibrary: boolean }) {
  const { t } = useAdminT();
  if (!s.totalPosts && !s.thoughts && !s.visitors && !s.comments)
    return (
      <section className="desk-horizon" aria-label={t('desk.overview')}>
        <div className="desk-intro">
          <h2>{t(owner ? (hasLibrary ? 'studio.title' : 'studio.first') : 'desk.emptyHeading')}</h2>
          <p>{t(owner ? (hasLibrary ? 'studio.setupHint' : 'studio.startHint') : 'desk.emptyDetail')}</p>
        </div>
        {owner && <HorizonLink />}
      </section>
    );
  const metrics = [
    {
      label: t('console.documentsTotal'),
      value: s.totalPosts,
      icon: FileText,
      link: '/admin/posts',
      note: t('console.postsSummary', { live: compactNumber(s.publishedPosts), drafts: compactNumber(s.draftPosts) }),
    },
    {
      label: t('console.thoughtsTotal'),
      value: s.thoughts,
      icon: NotebookPen,
      link: owner ? '/admin/resources?kind=thought' : '/admin/thoughts',
      note: t('console.thisMonth', { count: s.thoughtsThisMonth }),
    },
    {
      label: t('console.views'),
      value: s.visitors,
      icon: Eye,
      link: '/admin/analytics',
      note: t('desk.allViews'),
      hint: t('desk.limited'),
    },
    {
      label: t('console.commentsTotal'),
      value: s.comments,
      icon: MessageSquare,
      link: '/admin/comments',
      note: t('console.weekComments', { count: s.commentsThisWeek }),
    },
  ];
  return (
    <section className="desk-horizon" aria-label={t('desk.overview')}>
      <div className="desk-facts">
        {metrics.map(({ label, value, icon: Icon, link, note, hint }) => (
          <Link
            key={link}
            className="desk-fact"
            to={link}
            title={hint ? number(value) + ' · ' + hint : value >= 1000000 ? number(value) : undefined}
          >
            <span>
              <Icon size={16} aria-hidden />
              {label}
              <ChevronRight size={14} aria-hidden />
            </span>
            <strong data-wide={value >= 100000 || undefined}>
              <AdminCounter value={value} locale={adminLang()} />
            </strong>
            <small>{note}</small>
          </Link>
        ))}
      </div>
      {owner && <HorizonLink />}
    </section>
  );
}

function WorkRail({ data, isOwner, children }: { data: AdminOverview; isOwner: boolean; children: React.ReactNode }) {
  const { t } = useAdminT();
  const {
    stats: s,
    gaps,
    oldestDraft,
    pendingComments,
    latestComment,
    pendingFriends,
    latestFriend,
    unreadTasks,
  } = data;
  const latest = data.recent.find((item) => item.status === 'draft');
  const resume = latest ?? oldestDraft;
  const todos = [
    {
      key: 'inbox',
      icon: Inbox,
      title: t('console.pendingTasks'),
      count: isOwner ? (unreadTasks ?? 0) : 0,
      link: '/admin/inbox?filter=unread',
      detail: '',
    },
    {
      key: 'comments',
      icon: MessageSquare,
      title: t('dashboard.todo.comments', { count: pendingComments }),
      count: pendingComments,
      link: '/admin/comments',
      detail: latestComment?.post_title ?? latestComment?.author,
    },
    {
      key: 'friends',
      icon: Link2,
      title: t('dashboard.todo.friends', { count: pendingFriends }),
      count: pendingFriends,
      link: '/admin/friends',
      detail: latestFriend?.name,
    },
    {
      key: 'drafts',
      icon: FilePenLine,
      title: t('dashboard.todo.drafts', { count: s.draftPosts }),
      count: s.draftPosts,
      link: '/admin/posts?status=draft',
      detail: latest
        ? t('desk.latest') + ' · ' + (latest.title || t('desk.untitled'))
        : oldestDraft
          ? t('dashboard.todo.stalestDraft', {
              date: formatWhen(oldestDraft.updated_at ?? oldestDraft.created_at, 'MM.dd'),
              title: oldestDraft.title,
            })
          : '',
    },
    {
      key: 'gaps',
      icon: Languages,
      title: t('dashboard.todo.gaps', { count: gaps.total }),
      count: gaps.total,
      link: '/admin/posts?missing=true',
      detail: Object.entries({ 'zh-TW': gaps.zh_tw, en: gaps.en, ja: gaps.ja, ko: gaps.ko })
        .filter(([, n]) => n > 0)
        .map(([locale, n]) => t('common.localeShort.' + locale) + ' ' + n)
        .join(' · '),
    },
    {
      key: 'scheduled',
      icon: CalendarDays,
      title: t('desk.schedule'),
      count: s.scheduledPosts,
      link: '/admin/posts?status=scheduled',
      detail: formatWhen(s.nextScheduledAt, 'yyyy.MM.dd HH:mm'),
    },
  ].filter((item) => item.count);

  return (
    <MotionConfig reducedMotion="user" transition={{ layout: { type: 'spring', bounce: 0, duration: 0.36 } }}>
      <section className="report-panel work-queue">
        <div className="report-heading">
          <h2>{t('desk.queue')}</h2>
          {resume && (
            <Link
              className="report-open"
              to="/admin/posts/edit/$id"
              params={{ id: String(resume.id) }}
              title={resume.title}
              aria-label={t('desk.resume') + ' · ' + (resume.title || t('desk.untitled'))}
            >
              {t('desk.resume')}
              <ArrowRight size={14} aria-hidden />
            </Link>
          )}
        </div>
        {todos.length ? (
          <ul className="report-compact-list desk-todos">
            {todos.map(({ key, icon: Icon, title, count, link, detail }) => (
              <motion.li layout="position" key={key}>
                <Link to={link} className="audit-recent">
                  <span className="report-symbol" data-type={key}>
                    <Icon size={16} aria-hidden />
                  </span>
                  <span>
                    <strong>{title}</strong>
                    {detail && <small title={detail}>{detail}</small>}
                  </span>
                  <b className="queue-count">
                    <ReportNumber value={count} />
                  </b>
                  <ChevronRight size={15} aria-hidden />
                </Link>
              </motion.li>
            ))}
          </ul>
        ) : (
          <div className="desk-clear">
            <CheckCircle2 size={18} aria-hidden />
            {t('dashboard.todo.empty')}
          </div>
        )}
      </section>
      {children}
      <motion.section className="report-panel desk-stream" layout="position" layoutDependency={todos.length}>
        <div className="report-heading">
          <h2>{t('reports.recent')}</h2>
          <Link to="/admin/activity" className="report-open">
            {t('console.more')}
            <ArrowRight size={14} />
          </Link>
        </div>
        <RecentActivity limit={Math.max(3, 8 - todos.length)} />
      </motion.section>
    </MotionConfig>
  );
}
function RecentDocuments({ recent }: { recent: AdminDocumentRow[] }) {
  const { t } = useAdminT();
  return (
    <section className="report-panel desk-latest">
      <div className="report-heading">
        <h2>{t('dashboard.recent.heading')}</h2>
        <Link to="/admin/posts" className="report-open" aria-label={t('dashboard.recent.allLabel')}>
          {t('dashboard.recent.all')}
          <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      {recent.length ? (
        <ul className="desk-edits">
          {recent.map((row) => {
            const title = row.title || t('desk.untitled');
            const stamp = reportStamp(row.updated_at ?? row.created_at);
            return (
              <li key={row.id}>
                <Link to="/admin/posts/edit/$id" params={{ id: String(row.id) }} title={title}>
                  <FileText size={17} aria-hidden />
                  <span className="desk-doc-title">{title}</span>
                  <span className="desk-category">{row.category ?? t('posts.uncategorized')}</span>
                  <span className="desk-badge">
                    <AdminBadge
                      size="sm"
                      tone={row.status === 'published' ? 'success' : row.status === 'scheduled' ? 'signal' : 'muted'}
                    >
                      {statusLabel(row.status)}
                    </AdminBadge>
                  </span>
                  <time title={stamp} aria-label={t('desk.lastEdit', { when: stamp })}>
                    {stamp.slice(5)}
                  </time>
                  <ChevronRight size={14} aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="desk-zero">
          <FileText size={23} aria-hidden />
          <span>{t('dashboard.recent.empty')}</span>
          <Link className="report-open" to="/admin/posts/create">
            {t('desk.compose')}
            <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
      )}
    </section>
  );
}

function GetStarted() {
  const { t } = useAdminT();
  const paths = [
    ['library', 'nav.library', 'desk.setLibrary', '/admin/resources', undefined],
    ['worlds', 'studio.title', 'studio.setupHint', '/admin/scenes', undefined],
    ['pages', 'nav.pages', 'desk.setProfile', '/admin/pages', 'about'],
  ] as const;
  return (
    <section className="report-panel desk-start">
      <div className="report-heading">
        <h2>{t('desk.setUp')}</h2>
      </div>
      <ul className="report-compact-list">
        {paths.map(([icon, label, detail, href, tab]) => (
          <li key={icon}>
            <Link to={href} search={tab ? { tab } : undefined} className="audit-recent">
              <span className="report-symbol">
                <AdminIcon name={icon} />
              </span>
              <span>
                <strong>{t(label)}</strong>
                <small>{t(detail)}</small>
              </span>
              <ChevronRight size={16} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
