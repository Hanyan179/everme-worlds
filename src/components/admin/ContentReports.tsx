import { useState, useRef, useId, type PointerEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import type { DayCounts, DocumentReach } from '@everme/api-types';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChartColumn,
  ChevronRight,
  FileText,
  Heart,
  MessageSquare,
  NotebookPen,
  Minus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useAdminT, adminLang } from '@/i18n/admin-i18n';
import { contentReport, type ReportingDays } from '@/data/adminReports';
import { useAuth } from '@/contexts/auth';
import { AdminButton, AdminSwitch, AdminTabs, AdminCounter } from './AdminGlass';
import { AdminSelect } from './AdminFields';
import AdminLoading from './AdminLoading';
import AdminPager from './AdminPager';
import { ReportNumber } from './ReportNumber';
import {
  activityKinds,
  metrics,
  contentKeys,
  interactionKeys,
  countAxis,
  compactNumber,
  dailyTotal,
  keyboardDay,
  number,
  rangeOptions,
  reportWindow,
  shortDay,
  total,
  type Metric,
} from './reportMetrics';
import './Reports.css';
import './ContentReports.css';

const icons = { documents: FileText, thoughts: NotebookPen, comments: MessageSquare, reactions: Heart };
type View = 'volume' | 'engagement';

function Range({ value, onChange }: { value: ReportingDays; onChange: (next: ReportingDays) => void }) {
  const { t } = useAdminT();
  return (
    <AdminSelect
      label={t('console.range')}
      size="sm"
      value={String(value)}
      options={rangeOptions.map((days) => ({ value: String(days), label: t('console.days', { count: days }) }))}
      onChange={(v) => {
        const next = rangeOptions.find((n) => String(n) === v);
        if (next) onChange(next);
      }}
    />
  );
}

function Overview({ series, previous, days }: { series: DayCounts[]; previous: DayCounts[]; days: ReportingDays }) {
  const { t } = useAdminT();
  return (
    <section className="report-cards report-panel" aria-label={t('reports.summary')}>
      {metrics.map((key) => {
        const value = total(series, key),
          prior = total(previous, key),
          diff = value - prior;
        const Icon = icons[key],
          Delta = diff > 0 ? TrendingUp : diff < 0 ? TrendingDown : Minus;
        const active = series.filter((row) => row[key] > 0).length;
        const maximum = Math.max(1, ...series.map((row) => row[key]));
        return (
          <Link
            key={key}
            data-type={key}
            className="report-metric"
            to="/admin/activity"
            search={{ kind: activityKinds[key], days }}
          >
            <span className="report-label">
              <Icon size={16} aria-hidden />
              {t('reports.' + key)}
              <ChevronRight size={14} aria-hidden />
            </span>
            <span className="metric-value">
              <strong>
                <AdminCounter value={value} locale={adminLang()} />
              </strong>
              {active > 0 && active < 4 ? (
                <small>{t('desk.writeDays', { count: active })}</small>
              ) : (
                value > 0 && (
                  <span className="metric-mini" data-dense={series.length > 40 || undefined} aria-hidden>
                    {series.map((row) => (
                      <i key={row.day} style={{ height: (100 * row[key]) / maximum + '%' }} />
                    ))}
                  </span>
                )
              )}
            </span>
            <span className="report-footnote">
              <span className="report-change" data-direction={Math.sign(diff)} title={t('desk.comparison')}>
                <Delta size={14} aria-hidden />
                {diff > 0 ? '+' : ''}
                {number(diff)}
              </span>
              <span>{t('desk.prior', { value: number(prior) })}</span>
            </span>
          </Link>
        );
      })}
    </section>
  );
}

function Legend({ metric, value }: { metric: Metric; value: number }) {
  const { t } = useAdminT();
  return (
    <span className="report-legend-key" data-type={metric}>
      <i aria-hidden />
      {t('reports.' + metric)}
      <b>
        <ReportNumber value={value} display={compactNumber(value)} />
      </b>
    </span>
  );
}

// The shared horizontal scale is ordinal only when empty dates are hidden.
// Touch users can scrub narrow columns and then follow the exact day link.
function Plot({ series, measures }: { series: DayCounts[]; measures: readonly Metric[] }) {
  const { t } = useAdminT();
  const navHintId = useId();
  const [cursor, setCursor] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const touchingRef = useRef(false);
  const totals = series.map((row) => dailyTotal(row, measures));
  const peak = Math.max(...totals);
  const axis = countAxis(peak);
  const max = axis[axis.length - 1];
  const last = series.length - 1;
  const peakAt = totals.lastIndexOf(peak);
  const preview = series.findIndex((row) => row.day === (cursor ?? focus ?? pinned));
  const selected = preview >= 0 ? preview : peakAt;
  const day = series[selected];
  const visibleDays = series.length;
  const few = visibleDays <= 7;
  const marks = Array.from({ length: Math.min(6, last) + 1 }, (_, i) =>
    Math.round((last * i) / Math.max(1, Math.min(6, last))),
  );
  function scrub(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === 'mouse' || !event.isPrimary) return;
    const box = event.currentTarget.getBoundingClientRect();
    const index = Math.max(0, Math.min(last, Math.floor(((event.clientX - box.left) * series.length) / box.width)));
    setPinned(series[index].day);
    setCursor(null);
    setFocus(null);
  }
  return (
    <>
      <div className="report-legend">
        {measures.map((key) => (
          <Legend key={key} metric={key} value={total(series, key)} />
        ))}
        <span className="plot-hint">{t('reports.chartHint')}</span>
      </div>
      <div className="report-plot" data-few={few || undefined} data-dense={visibleDays > 40 || undefined}>
        <div className="plot-grid" aria-hidden>
          {axis.map((n) => (
            <span key={n} style={{ bottom: (100 * n) / max + '%' }}>
              <b>{compactNumber(n)}</b>
            </span>
          ))}
          {marks.map((i, j) => (
            <small
              key={series[i].day}
              style={{ left: (100 * (i + 0.5)) / visibleDays + '%' }}
              data-tick={visibleDays === 1 ? 'only' : i === 0 ? 'start' : i === last ? 'end' : j % 2 ? 'odd' : 'even'}
            >
              {shortDay(series[i].day)}
            </small>
          ))}
        </div>
        <span className="sr-only" id={navHintId}>
          {t('desk.navigation')}
        </span>
        <nav
          className="plot-track"
          aria-label={t('desk.chartName')}
          aria-describedby={navHintId}
          onPointerDown={(event) => {
            touchingRef.current = event.pointerType !== 'mouse';
            scrub(event);
          }}
          onPointerMove={scrub}
          onPointerLeave={() => {
            if (cursor) setPinned(cursor);
            setCursor(null);
          }}
        >
          {series.map((point, i) => (
            <Link
              key={point.day}
              to="/admin/activity"
              search={{ day: point.day }}
              className="plot-day"
              data-current={selected === i || undefined}
              tabIndex={(focus ?? day.day) === point.day ? 0 : -1}
              aria-label={[
                point.day,
                ...measures.map((key) => t('reports.' + key) + ' ' + point[key]),
                t('reports.details'),
              ].join(' · ')}
              onFocus={() => setFocus(point.day)}
              onBlur={() => {
                setFocus(null);
                setPinned(point.day);
              }}
              onPointerEnter={(e) => {
                if (e.pointerType === 'mouse') setCursor(point.day);
              }}
              onClick={(e) => {
                if (touchingRef.current && e.detail > 0) {
                  e.preventDefault();
                  setPinned(point.day);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setCursor(null);
                  setPinned(null);
                  return;
                }
                const next = keyboardDay(event.key, i, last);
                if (next === undefined) return;
                event.preventDefault();
                setCursor(null);
                setPinned(null);
                event.currentTarget.parentElement?.querySelectorAll<HTMLAnchorElement>('.plot-day')[next]?.focus();
              }}
            >
              <span className="plot-stack" aria-hidden>
                {measures.map((key) => (
                  <i key={key} data-type={key} style={{ height: (100 * point[key]) / max + '%' }} />
                ))}
                {few && totals[i] > 0 && (
                  <b style={{ bottom: (100 * totals[i]) / max + '%' }}>{compactNumber(totals[i])}</b>
                )}
              </span>
            </Link>
          ))}
        </nav>
      </div>
      <Link className="plot-inspector" to="/admin/activity" search={{ day: day.day }}>
        <time dateTime={day.day}>
          {preview < 0 && <span>{t('desk.peakDay')}</span>}
          {day.day}
        </time>
        {measures.map((key) => (
          <Legend key={key} metric={key} value={day[key]} />
        ))}
        <span>
          {t('desk.openDay')}
          <ArrowUpRight size={14} aria-hidden />
        </span>
      </Link>
    </>
  );
}
function DayMeasures({ series, measures }: { series: DayCounts[]; measures: readonly Metric[] }) {
  const { t } = useAdminT();
  const max = measures.map((key) => Math.max(1, ...series.map((row) => row[key])));
  return (
    <div className="daily-bands">
      <div className="band-row band-label">
        <span>{t('reports.date')}</span>
        {measures.map((key) => (
          <Legend key={key} metric={key} value={total(series, key)} />
        ))}
      </div>
      {series.map((row) => (
        <div className="band-row" key={row.day}>
          <Link
            to="/admin/activity"
            search={{ day: row.day }}
            className="plot-day"
            aria-label={row.day + ' · ' + t('reports.details')}
          >
            <time dateTime={row.day}>{row.day}</time>
            <ArrowUpRight size={14} aria-hidden />
          </Link>
          {measures.map((key, i) => (
            <Link
              key={key}
              to="/admin/activity"
              search={{ kind: activityKinds[key], day: row.day }}
              aria-label={[row.day, t('reports.' + key), number(row[key])].join(' · ')}
              data-type={key}
              className="daily-figure"
            >
              <span>
                <i style={{ width: (100 * row[key]) / max[i] + '%' }} />
              </span>
              <b>{number(row[key])}</b>
            </Link>
          ))}
        </div>
      ))}
      <p>{t('desk.barScale')}</p>
    </div>
  );
}

function Trend({
  series,
  days,
  mode,
  onMode,
  onWiden,
  short,
}: {
  short: boolean;
  series: DayCounts[];
  days: ReportingDays;
  mode: View;
  onMode: (mode: View) => void;
  onWiden: () => void;
}) {
  const { t } = useAdminT();
  const engagement = mode === 'engagement';
  const keys = engagement ? interactionKeys : contentKeys;
  return (
    <section className="report-panel trend-panel" data-short={short || undefined}>
      <div className="report-heading">
        <h2>{t(short ? 'desk.byDate' : engagement ? 'reports.engagementTrend' : 'reports.contentTrend')}</h2>
        <AdminTabs<View>
          size="sm"
          aria-label={t('reports.metric')}
          value={mode}
          onValueChange={onMode}
          options={[
            { value: 'volume', label: t('reports.volume') },
            { value: 'engagement', label: t('reports.engagement') },
          ]}
        />
      </div>
      {series.some((row) => dailyTotal(row, keys)) ? (
        short ? (
          <DayMeasures series={series} measures={keys} />
        ) : (
          <Plot series={series} measures={keys} />
        )
      ) : (
        <div className="report-empty chart-empty">
          <ChartColumn size={28} aria-hidden />
          <span>{t('reports.emptyPeriod')}</span>
          {days < 90 ? (
            <AdminButton size="sm" onClick={onWiden}>
              {t('reports.wider')}
            </AdminButton>
          ) : (
            <Link className="report-open" to="/admin/activity">
              {t('reports.allEvents')}
            </Link>
          )}
        </div>
      )}
    </section>
  );
}

function Ranking({ rows }: { rows: DocumentReach[] }) {
  const { t } = useAdminT();
  return (
    <section className="report-panel reach-panel">
      <div className="report-heading">
        <h2>{t('reports.popular')}</h2>
        <span title={t('desk.viewsDetail')}>{t('reports.lifetime')}</span>
      </div>
      <ol className="reach-list">
        {rows.map((row, index) => (
          <li key={row.id}>
            <Link to="/admin/posts/edit/$id" params={{ id: String(row.id) }} title={row.title}>
              <b>{String(index + 1).padStart(2, '0')}</b>
              <span>
                {row.title || t('desk.untitled')}
                <i style={{ width: (100 * row.views) / rows[0].views + '%' }} />
              </span>
              <strong>{number(row.views)}</strong>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
function DailyTable({ rows }: { rows: DayCounts[] }) {
  const { t } = useAdminT();
  const [page, setPage] = useState(1);
  const size = 10;
  const sectionRef = useRef<HTMLElement>(null);
  return (
    <section className="report-panel report-split" ref={sectionRef}>
      <div className="report-heading">
        <h2>{t('reports.dailyRows')}</h2>
        <span>{t('console.beijing')}</span>
      </div>
      <div className="report-scroll">
        <table className="report-table daily-counts" aria-label={t('reports.dailyRows')}>
          <thead>
            <tr>
              <th scope="col">{t('reports.date')}</th>
              {metrics.map((key) => (
                <th scope="col" key={key}>
                  {t('reports.' + key)}
                </th>
              ))}
              <th scope="col">{t('console.action')}</th>
            </tr>
          </thead>
          <tbody>
            {rows
              .slice()
              .reverse()
              .slice((page - 1) * size, page * size)
              .map((row) => (
                <tr key={row.day}>
                  <td>{row.day}</td>
                  {metrics.map((key) => (
                    <td key={key}>
                      {row[key] > 0 ? (
                        <Link
                          to="/admin/activity"
                          search={{ day: row.day, kind: activityKinds[key] }}
                          className="daily-figure"
                          data-type={key}
                          aria-label={[row.day, t('reports.' + key), number(row[key])].join(' · ')}
                        >
                          {number(row[key])}
                        </Link>
                      ) : (
                        <span className="daily-zero">0</span>
                      )}
                    </td>
                  ))}
                  <td>
                    <Link
                      className="report-open"
                      to="/admin/activity"
                      search={{ day: row.day }}
                      aria-label={t('reports.details') + ' · ' + row.day}
                    >
                      <span>{t('console.open')}</span>
                      <ArrowRight size={14} />
                    </Link>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <AdminPager page={page} pages={Math.ceil(rows.length / size)} onChange={setPage} scrollTarget={sectionRef} />
    </section>
  );
}

export function ContentAnalytics({
  days = 30,
  mode = 'volume',
  active,
}: { days?: ReportingDays; mode?: View; active?: boolean } = {}) {
  const { t } = useAdminT();
  const { isOwner } = useAuth();
  const navigate = useNavigate();
  const change = (range: ReportingDays, next: View, trim = active) =>
    void navigate({
      to: '/admin/analytics',
      search: { days: range === 30 ? undefined : range, mode: next === 'volume' ? undefined : next, active: trim },
      replace: true,
      resetScroll: false,
    });
  const report = useQuery(contentReport(90, isOwner));
  if (report.isPending) return <AdminLoading />;
  if (report.isError || !report.data.series.length)
    return (
      <div className="report-panel report-empty" role="alert">
        {t('profile.readError')}
        <AdminButton size="sm" onClick={() => void report.refetch()}>
          {t('console.refresh')}
        </AdminButton>
      </div>
    );
  const { series, previous } = reportWindow(report.data, days);
  const nonzero = series.filter((row) => dailyTotal(row, metrics) > 0);
  const available = nonzero.length > 0 && nonzero.length < series.length;
  const trim = available && (active ?? nonzero.length <= days / 4);
  const visible = trim ? nonzero : series;
  const popular = report.data.popular;
  const dates = (rows: DayCounts[]) => rows[0].day + ' – ' + rows[rows.length - 1].day;
  return (
    <div className="report-analysis">
      <div className="report-period">
        <div>
          <CalendarDays size={16} aria-hidden />
          <strong>{dates(series)}</strong>
          {!!previous.length && (
            <span>
              {t('desk.vs')} {dates(previous)}
            </span>
          )}
        </div>
        <div className="report-data-controls">
          {available && (
            <label>
              <AdminSwitch
                checked={trim}
                size="sm"
                aria-label={t('desk.skipEmpty')}
                onCheckedChange={(v) => change(days, mode, v)}
              />
              <span>{t('desk.skipEmpty')}</span>
            </label>
          )}
          <Range value={days} onChange={(n) => change(n, mode)} />
        </div>
      </div>
      {(nonzero.length > 0 || previous.some((row) => dailyTotal(row, metrics) > 0)) && (
        <Overview series={series} previous={previous} days={days} />
      )}
      <div className="report-columns" data-single={!popular.length || undefined}>
        {nonzero.length > 0 ? (
          <Trend
            series={visible}
            days={days}
            mode={mode}
            short={trim && visible.length <= 6}
            onMode={(m) => change(days, m)}
            onWiden={() => change(90, mode)}
          />
        ) : (
          <section className="report-panel report-empty chart-empty">
            <ChartColumn size={28} aria-hidden />
            <h2>{t('desk.noRecordedDay')}</h2>
            {days < 90 ? (
              <AdminButton size="sm" onClick={() => change(90, mode)}>
                {t('reports.wider')}
              </AdminButton>
            ) : (
              <Link className="report-open" to="/admin/activity">
                {t('reports.allEvents')}
                <ArrowRight size={14} aria-hidden />
              </Link>
            )}
          </section>
        )}
        {!!popular.length && <Ranking rows={popular} />}
      </div>
      <div className="report-method">
        <p>{t('reports.periodNote')}</p>
        {!popular.length && (
          <Link className="report-open" to="/admin/posts">
            {t('reports.noViews')}
            <ChevronRight size={14} aria-hidden />
          </Link>
        )}
      </div>
      {nonzero.length > 0 && <DailyTable key={days + '-' + trim} rows={visible} />}
    </div>
  );
}
