import { type ReactNode, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, CalendarDays, ChevronRight } from 'lucide-react';
import type { DayCounts } from '@everme/api-types';
import { contentReport, type ReportingDays } from '@/data/adminReports';
import { useAdminT, adminLang } from '@/i18n/admin-i18n';
import { useAuth } from '@/contexts/auth';
import { AdminButton, AdminTabs } from './AdminGlass';
import { ReportNumber } from './ReportNumber';
import AdminLoading from './AdminLoading';
import {
  type Metric,
  contentKeys,
  activityKinds,
  keyboardDay,
  number,
  compactNumber,
  rangeOptions,
  shortDay,
  total,
  weekday,
} from './reportMetrics';

const ticks = Array.from({ length: 60 }, (_, i) => (
  <path key={i} d={i % 5 ? 'M80 2v3' : 'M80 0v7'} transform={'rotate(' + i * 6 + ' 80 80)'} />
));

function Mix({ series, day, days }: { series: DayCounts[]; day?: DayCounts; days: ReportingDays }) {
  const { t } = useAdminT();
  const [target, setTarget] = useState<Metric | null>(null);
  const id = useId().replaceAll(':', '');
  const docs = day ? day.documents : total(series, 'documents');
  const updates = day ? day.thoughts : total(series, 'thoughts');
  const sum = docs + updates;
  const percent = sum ? (docs / sum) * 100 : 0;
  const active = !day && sum ? target : null;
  const share = (n: number) =>
    sum ? (n / sum).toLocaleString(adminLang(), { style: 'percent', maximumFractionDigits: 1 }) : '';
  const value = active === 'documents' ? docs : updates;
  const gap = Math.min(1.25, percent / 4, (100 - percent) / 4);
  const display = active ? share(value) : compactNumber(sum);
  return (
    <div className="desk-mix" data-focus={active ?? undefined}>
      <div className="desk-ring">
        <svg viewBox="0 0 160 160" aria-hidden>
          <g className="desk-ticks">{ticks}</g>
          <circle cx="80" cy="80" r="61" />
          {contentKeys.map((key) => {
            const isDoc = key === 'documents';
            const size = !sum ? 0 : (isDoc ? percent : 100 - percent) - gap;
            const gradient = id + key;
            return (
              <g key={key} data-type={key} transform="rotate(-90 80 80)">
                <defs>
                  <linearGradient id={gradient} x1="0" y1="1" x2="1" y2="0">
                    <stop stopColor="var(--series)" />
                    <stop offset="1" stopColor="var(--series-light)" />
                  </linearGradient>
                </defs>
                <circle
                  cx="80"
                  cy="80"
                  r="61"
                  pathLength="100"
                  stroke={'url(#' + gradient + ')'}
                  strokeDashoffset={isDoc ? 0 : -percent}
                  strokeDasharray={size + ' 100'}
                />
              </g>
            );
          })}
          {docs > 0 && updates > 0 && (
            <g className="desk-needle" style={{ transform: 'rotate(' + percent * 3.6 + 'deg)' }}>
              <circle cx="80" cy="19" r="5" />
            </g>
          )}
        </svg>
        <div>
          <strong data-long={display.length > 4 || undefined} title={number(sum)}>
            {active ? display : <ReportNumber value={sum} display={display} />}
          </strong>
          <small>{day ? shortDay(day.day) : t(active ? 'reports.' + active : 'desk.total')}</small>
        </div>
      </div>
      <div className="desk-key">
        {contentKeys.map((key) => {
          const value = key === 'documents' ? docs : updates;
          return (
            <Link
              to="/admin/activity"
              search={{ days, kind: activityKinds[key] }}
              key={key}
              data-type={key}
              title={sum ? t('desk.share', { percent: share(value) }) : undefined}
              onFocus={() => setTarget(key)}
              onBlur={() => setTarget(null)}
              onPointerEnter={() => setTarget(key)}
              onPointerLeave={() => setTarget(null)}
            >
              <i aria-hidden />
              {t('reports.' + key)}
              <b>
                <ReportNumber value={value} display={compactNumber(value)} />
              </b>
              <ChevronRight size={13} aria-hidden />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

// A month fits a conventional calendar. For a quarter each column is one
// week so dates remain selectable without scrolling the whole workspace.
function Breakdown({ series, days }: { series: DayCounts[]; days: ReportingDays }) {
  const { t } = useAdminT();
  const [focus, setFocus] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const count = (p: DayCounts) => p.documents + p.thoughts;
  const last = series.length - 1;
  const week = series.length <= 7;
  const quarter = series.length > 31;
  const start = week ? 0 : weekday(series[0].day);
  const weeks = Math.ceil((start + series.length) / 7);
  const dtf = new Intl.DateTimeFormat(adminLang(), { timeZone: 'UTC', weekday: 'narrow' });
  const peak = Math.max(1, ...series.map(count));
  const activeDays = series.filter((d) => count(d) > 0).length;
  const active = hover ?? focus;
  const current = series.find((p) => p.day === active);
  const focused = series.findIndex((p) => p.day === focus);
  const navHintId = useId();
  const headings = Array.from({ length: 7 }, (_, i) => {
    const reference = Date.UTC(2024, 0, 1 + (week ? weekday(series[0].day) : 0) + i);
    return { id: reference, day: dtf.format(reference) };
  });
  return (
    <div className="desk-creation">
      <Mix series={series} day={current} days={days} />
      <div className="desk-calendar" data-size={quarter ? 'quarter' : week ? 'week' : 'month'}>
        <div className="desk-cal-head">
          {current ? (
            <div className="plot-pop" aria-hidden>
              <b>{current.day}</b>
              <span>
                {t('reports.details')} <ArrowUpRight size={13} />
              </span>
            </div>
          ) : (
            <>
              <b>{t('desk.writeDays', { count: activeDays })}</b>
              <span>
                {shortDay(series[0].day)} – {shortDay(series[last].day)}
              </span>
            </>
          )}
        </div>
        <span className="sr-only" id={navHintId}>
          {t('desk.navigation')}
        </span>
        <nav
          className="desk-dates"
          aria-label={t('desk.calendar')}
          aria-describedby={navHintId}
          style={{
            gridTemplateColumns: quarter ? 'auto repeat(' + weeks + ', minmax(0,1fr))' : 'repeat(7, minmax(0,1fr))',
          }}
        >
          {headings.map((d, i) => (
            <span aria-hidden key={d.id} style={quarter ? { gridRow: i + 1, gridColumn: 1 } : undefined}>
              {d.day}
            </span>
          ))}
          {series.map((point, i) => {
            const col = quarter ? Math.floor((i + start) / 7) : (i + start) % 7;
            const row = quarter ? (i + start) % 7 : Math.floor((i + start) / 7);
            const value = count(point);
            const level = value === 0 ? 0 : Math.max(1, Math.ceil((4 * value) / peak));
            return (
              <Link
                className="plot-day"
                data-scale={level}
                data-today={i === last || undefined}
                key={point.day}
                style={{ gridColumn: col + (quarter ? 2 : 1), gridRow: row + (quarter ? 1 : 2) }}
                to="/admin/activity"
                search={{ day: point.day }}
                tabIndex={(focused < 0 ? last : focused) === i ? 0 : -1}
                aria-label={[
                  point.day,
                  ...contentKeys.map((key) => t('reports.' + key) + ' ' + point[key]),
                  t('reports.details'),
                ].join(' · ')}
                onFocus={() => {
                  setHover(null);
                  setFocus(point.day);
                }}
                onBlur={() => setFocus(null)}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'touch') setHover(point.day);
                }}
                onPointerLeave={() => setHover(null)}
                onKeyDown={(e) => {
                  const next = keyboardDay(e.key, i, last, quarter ? 7 : 1, quarter ? 1 : week ? 0 : 7);
                  if (next === undefined) return;
                  e.preventDefault();
                  setHover(null);
                  e.currentTarget.parentElement?.querySelectorAll<HTMLAnchorElement>('.plot-day')[next]?.focus();
                }}
              >
                {!quarter && (
                  <span aria-hidden>
                    {point.day.endsWith('-01') ? Number(point.day.slice(5, 7)) + '/1' : Number(point.day.slice(-2))}
                  </span>
                )}
                {week && <b aria-hidden>{number(value)}</b>}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export function CreationSummary({ fallback }: { fallback?: ReactNode }) {
  const { t } = useAdminT();
  const { isOwner } = useAuth();
  const [days, setDays] = useState<ReportingDays>(30);
  // One aggregate request serves all three ranges. Switching never swaps
  // a real number for a loader, and all totals share the same cut-off.
  const report = useQuery(contentReport(90, isOwner));
  const series = report.data?.series.slice(-days);
  const hasItems = series?.some((row) => row.documents || row.thoughts);
  if (fallback && report.isSuccess && !hasItems) return fallback;
  return (
    <section className="report-panel desk-summary">
      <div className="report-heading">
        <h2>
          <Link className="desk-analysis-link" to="/admin/analytics" search={{ days }} title={t('desk.details')}>
            {t('desk.writing')} <ArrowUpRight size={16} aria-hidden />
          </Link>
        </h2>
        <AdminTabs
          size="sm"
          aria-label={t('console.range')}
          value={String(days)}
          options={rangeOptions.map((n) => ({ value: String(n), label: t('desk.dayLabel', { count: n }) }))}
          onValueChange={(value) => {
            const d = rangeOptions.find((n) => String(n) === value);
            if (d) setDays(d);
          }}
        />
      </div>
      {report.isPending ? (
        <AdminLoading />
      ) : report.isError || !series?.length ? (
        <div className="report-empty" role="alert">
          {t('profile.readError')}
          <AdminButton size="sm" onClick={() => void report.refetch()}>
            {t('console.refresh')}
          </AdminButton>
        </div>
      ) : !hasItems ? (
        <div className="chart-empty desk-zero">
          <CalendarDays size={23} aria-hidden />
          <span>{t('reports.emptyPeriod')}</span>
          {days < 90 ? (
            <AdminButton size="sm" onClick={() => setDays(90)}>
              {t('reports.wider')}
            </AdminButton>
          ) : (
            <Link className="report-open" to="/admin/activity">
              {t('reports.allEvents')}
            </Link>
          )}
        </div>
      ) : (
        <Breakdown series={series} days={days} />
      )}
    </section>
  );
}
