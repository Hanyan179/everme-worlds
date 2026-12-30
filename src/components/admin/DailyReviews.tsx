import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import type { DailyContent, DailyIndex, DailyPreview, DailyReview, DailyStamp } from '@everme/api-types';
import { rememberReview } from '@/store/timeLens';
import { landscapeHref } from '@/lib/worlds';
import { useAuth } from '@/contexts/auth';
import { adminLang, useAdminT } from '@/i18n/admin-i18n';
import {
  dailyIndexQuery,
  dailyReviewQuery,
  correctReview,
  importReview,
  previewReview,
  ReviewFailure,
  verifyReview,
} from '@/data/dailyReviews';
import { AdminButton, AdminBadge, AdminTextarea } from './AdminGlass';
import { AdminDateField, AdminSelect } from './AdminFields';
import { AdminIcon } from './adminIcons';
import { PageHead, SectionHead } from './AdminPage';
import AdminLoading from './AdminLoading';
import AdminLoadError from './AdminLoadError';
import { DailyBody, DailyEditFields } from './DailyContent';
import UnsavedGuard from './UnsavedGuard';
import { toast } from './adminToast';
import './DailyReviews.css';

const conflicts = new Set(['sameVersion', 'edited', 'older', 'sourceChanged']);
const problems = new Set([
  ...conflicts,
  'invalid',
  'brief',
  'trial',
  'receipt',
  'header',
  'mixed',
  'invalidDate',
  'sensitive',
  'noBody',
  'invalidAuthor',
  'coverageConflict',
  'invalidTime',
  'wrongSource',
  'previewFirst',
  'stale',
  'futureDate',
  'failed',
]);
const problem = (error: unknown) =>
  error instanceof ReviewFailure && problems.has(error.code) ? error.code : 'failed';
const normalize = (content: DailyContent): DailyContent => ({
  ...content,
  body: content.body.trim(),
  gaps: content.gaps.map((g) => g.trim()).filter(Boolean),
  note: content.note
    ? { text: content.note.text.trim(), author: content.note.author?.trim() ? content.note.author.trim() : null }
    : null,
});
const received = (stamp: DailyStamp) =>
  new Intl.DateTimeFormat(adminLang(), {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(stamp.receivedAt * 1000));

export default function DailyReviews({ date }: { date?: string }) {
  const { isOwner, loading } = useAuth();
  const { t } = useAdminT();
  const list = useQuery({ ...dailyIndexQuery, enabled: isOwner });
  if (loading || (isOwner && list.isPending)) return <AdminLoading page />;
  if (!isOwner)
    return (
      <div className="adm-page">
        <p role="alert">{t('daily.ownerOnly')}</p>
      </div>
    );
  if (!list.data) return <AdminLoadError title={t('nav.daily')} busy={list.isFetching} retry={() => list.refetch()} />;
  return <ReviewDesk index={list.data} date={date} indexFailed={list.isError} retry={() => void list.refetch()} />;
}

function ReviewDesk({
  index,
  date,
  indexFailed,
  retry,
}: {
  index: DailyIndex;
  date?: string;
  indexFailed: boolean;
  retry: () => void;
}) {
  const { t } = useAdminT();
  const client = useQueryClient();
  const navigate = useNavigate();
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [adjusted, setAdjusted] = useState<DailyContent | null>(null);
  const [plan, setPlan] = useState<DailyPreview | null>(null);
  const [edit, setEdit] = useState<{ stamp: DailyStamp; content: DailyContent } | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<{ date: string; revision: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const savedRef = useRef(false);
  const latest = index.days.at(0)?.day;
  const day = edit?.stamp.day ?? date ?? latest ?? index.today;
  const stamp = index.days.find((row) => row.day === day);
  const historical = selectedVersion?.date === day ? selectedVersion.revision : undefined;
  const query = useQuery({ ...dailyReviewQuery(day, historical ?? stamp?.revision), enabled: !!stamp && !pasting });
  const review = query.data;
  const isOld = !!review && review.stamp.revision !== stamp?.revision;
  const legacy = index.legacy.filter((item) => item.day === day);
  const pending = day > index.today || (day === index.today && !index.pastCutoff);
  const sourceLink = review?.source ?? index.source;
  const go = (value: string) => {
    setSelectedVersion(null);
    setError('');
    void navigate({ to: '/admin/daily', search: { date: value || undefined } });
  };
  const close = () => {
    setAdjusted(null);
    setEdit(null);
    setText('');
    setPlan(null);
    setPasting(false);
    setError('');
  };
  async function preview() {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError('');
    setAdjusted(null);
    try {
      setPlan(await previewReview(text));
    } catch (cause) {
      setError(problem(cause));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (busy || (!plan && !edit) || (plan && conflicts.has(plan.action))) return;
    setBusy(true);
    setError('');
    try {
      let result: DailyReview;
      if (edit) {
        result = await correctReview(edit.stamp.day, {
          expectedRevision: edit.stamp.revision,
          content: normalize(edit.content),
        });
      } else if (plan) {
        result = await importReview(text, plan, adjusted ? normalize(adjusted) : undefined);
      } else return;
      const verified = await verifyReview(result);
      await client.invalidateQueries({ queryKey: dailyIndexQuery.queryKey });
      const { stamp: current } = verified;
      client.setQueryData(dailyReviewQuery(current.day, current.revision).queryKey, verified);
      savedRef.current = true;
      const reused = plan?.action === 'reuse';
      close();
      go(current.day);
      toast.success(t(reused ? 'daily.reused' : 'daily.verified', { day: current.day }));
    } catch (cause) {
      setError(problem(cause));
      if (!edit && !adjusted) setPlan(null);
      void client.invalidateQueries({ queryKey: dailyIndexQuery.queryKey });
    } finally {
      setBusy(false);
    }
  }
  const issue = error || (plan && conflicts.has(plan.action) ? plan.action : '');
  const frozen = busy || !!edit || pasting;
  const comparison = useQuery({
    ...dailyReviewQuery(plan?.day ?? '', plan?.expectedRevision),
    enabled: !!plan && !!issue && plan.expectedRevision > 0,
  });
  return (
    <div className="adm-page adm-page-narrow daily-page">
      <PageHead
        title={t('nav.daily')}
        latin="Daily review"
        icon={<AdminIcon name="daily" />}
        meta={t('daily.private')}
        actions={
          <>
            {!frozen && (
              <AdminButton asChild>
                <Link to="/admin/inbox">{t('nav.inbox')}</Link>
              </AdminButton>
            )}
            {!frozen && (
              <AdminButton
                variant="primary"
                onClick={() => {
                  savedRef.current = false;
                  setPasting(true);
                  setError('');
                }}
              >
                {t('daily.paste')}
              </AdminButton>
            )}
            {(pasting || edit) && (
              <AdminButton disabled={busy} onClick={close}>
                {t('tasks.cancel')}
              </AdminButton>
            )}
          </>
        }
      />
      <UnsavedGuard includeSearch dirty={() => !savedRef.current && (!!edit || !!text || busy)} />
      {indexFailed && (
        <div role="alert" className="adm-toolbar">
          <span>{t('daily.indexError')}</span>
          <AdminButton size="sm" onClick={retry}>
            {t('common.retryAuto')}
          </AdminButton>
        </div>
      )}
      {pasting ? (
        <section className="adm-stack" aria-labelledby="daily-import">
          <SectionHead id="daily-import">{t('daily.paste')}</SectionHead>
          <p className="adm-form-note">{t('daily.inputHint')}</p>
          <label className="adm-field">
            <span>{t('daily.formal')}</span>
            <AdminTextarea
              aria-label={t('daily.formal')}
              value={text}
              disabled={busy || !!adjusted}
              rows={plan ? 5 : 10}
              maxLength={180000}
              spellCheck={false}
              autoComplete="off"
              placeholder={t('daily.example')}
              onChange={(e) => {
                setText(e.target.value);
                setPlan(null);
                setError('');
              }}
            />
          </label>
          <div className="adm-toolbar">
            <span className="adm-meta">{t(adjusted ? 'daily.keepSource' : 'daily.previewOnly')}</span>
            {adjusted ? (
              <AdminButton
                disabled={busy}
                onClick={() => {
                  setAdjusted(null);
                  setError('');
                }}
              >
                {t('daily.resetAdjustment')}
              </AdminButton>
            ) : (
              <AdminButton
                variant={plan ? 'secondary' : 'primary'}
                loading={busy && !plan}
                disabled={busy || !text.trim()}
                onClick={() => void preview()}
              >
                {t('daily.preview')}
              </AdminButton>
            )}
          </div>
          {issue && (
            <p className="daily-caution" role="alert">
              {t('daily.errors.' + issue)}
            </p>
          )}
          {issue && comparison.data && (
            <details className="adm-panel daily-compare">
              <summary>{t('daily.compare')}</summary>
              <DailyBody content={comparison.data.content} corrected={comparison.data.stamp.origin === 'owner'} />
            </details>
          )}
          {plan && (
            <div className="adm-panel daily-sheet">
              <div className="daily-inline">
                <b>{plan.day}</b>
                <AdminBadge tone="signal">{t('daily.version', { version: plan.sourceVersion })}</AdminBadge>
                {plan.currentVersion !== null && (
                  <span className="adm-meta">{t('daily.currentVersion', { version: plan.currentVersion })}</span>
                )}
                {!issue && <output>{t('daily.actions.' + plan.action)}</output>}
              </div>
              {adjusted ? (
                <fieldset className="adm-stack" disabled={busy}>
                  <DailyEditFields
                    value={adjusted}
                    onChange={(next) => {
                      setAdjusted(next);
                      if (!conflicts.has(error) && error !== 'stale') setError('');
                    }}
                  />
                </fieldset>
              ) : (
                <DailyBody content={plan.content} />
              )}
              {!issue && !adjusted && plan.action !== 'reuse' && (
                <div>
                  <AdminButton disabled={busy} onClick={() => setAdjusted(plan.content)}>
                    {t('daily.adjust')}
                  </AdminButton>
                </div>
              )}
              <div className="adm-toolbar">
                <span className="adm-form-note">{t('daily.pasteOrigin')}</span>
                {!issue && (
                  <AdminButton
                    variant="primary"
                    loading={busy}
                    disabled={
                      busy || !!(adjusted && (!adjusted.body.trim() || (adjusted.note && !adjusted.note.text.trim())))
                    }
                    onClick={() => void save()}
                  >
                    {t(plan.action === 'reuse' ? 'daily.reuse' : 'daily.confirm')}
                  </AdminButton>
                )}
              </div>
            </div>
          )}
        </section>
      ) : edit ? (
        <section className="adm-stack" aria-labelledby="daily-edit">
          <SectionHead id="daily-edit">
            {t('daily.edit')} · {edit.stamp.day}
          </SectionHead>
          <p className="adm-form-note">{t('daily.protection')}</p>
          <fieldset disabled={busy} className="adm-stack">
            <DailyEditFields
              value={edit.content}
              onChange={(content) => {
                setEdit({ ...edit, content });
                if (error !== 'stale') setError('');
              }}
            />
          </fieldset>
          {issue && (
            <p className="daily-caution" role="alert">
              {t('daily.errors.' + issue)}
            </p>
          )}
          <div className="adm-toolbar">
            <AdminButton onClick={close} disabled={busy}>
              {t('tasks.cancel')}
            </AdminButton>
            <AdminButton
              variant="primary"
              disabled={
                busy ||
                !edit.content.body.trim() ||
                !!(edit.content.note && !edit.content.note.text.trim()) ||
                error === 'stale'
              }
              loading={busy}
              onClick={() => void save()}
            >
              {t('daily.saveEdit')}
            </AdminButton>
          </div>
        </section>
      ) : (
        <>
          <div className="daily-nav">
            <AdminDateField value={day} onChange={go} label={t('daily.pickDate')} />
            <AdminButton disabled={!latest || day === latest} onClick={() => go('')}>
              {t('daily.latest')}
            </AdminButton>
            <AdminButton disabled={day === index.today} onClick={() => go(index.today)}>
              {t('daily.today')}
            </AdminButton>
            {index.days.length > 0 && (
              <AdminSelect
                label={t('daily.archive')}
                value=""
                onChange={go}
                options={[
                  { value: '', label: t('daily.archiveCount', { count: index.days.length }), disabled: true },
                  ...index.days.map((row) => ({
                    value: row.day,
                    label:
                      row.day +
                      ' · ' +
                      t('daily.version', { version: row.sourceVersion }) +
                      (row.origin === 'owner' ? ' · ' + t('daily.editedLabel') : ''),
                  })),
                ]}
              />
            )}
          </div>
          {latest && day === latest && latest !== index.today && (
            <p className="adm-form-note">{t(index.pastCutoff ? 'daily.todayMissing' : 'daily.todayPending')}</p>
          )}
          {!stamp ? (
            <section className="adm-panel daily-sheet daily-empty">
              <h2>{t(pending ? 'daily.pending' : 'daily.missingReport')}</h2>
              <p>{t(pending ? 'daily.planned' : 'daily.notQuiet')}</p>
              <p className="adm-form-note">{t('daily.emptyHint')}</p>
            </section>
          ) : query.isPending ? (
            <AdminLoading />
          ) : query.isError || !review ? (
            <AdminLoadError title={t('nav.daily')} busy={query.isFetching} retry={() => query.refetch()} />
          ) : (
            <section className="adm-panel daily-sheet">
              <div className="adm-toolbar">
                <div className="daily-inline">
                  <time dateTime={day}>{day}</time>
                  <AdminBadge tone={isOld ? 'muted' : 'signal'}>
                    {t('daily.version', { version: review.stamp.sourceVersion })}
                  </AdminBadge>
                  {isOld && <AdminBadge tone="warning">{t('daily.history')}</AdminBadge>}
                  {review.stamp.origin === 'owner' && <AdminBadge>{t('daily.editedLabel')}</AdminBadge>}
                </div>
                {!isOld && !indexFailed && (
                  <AdminButton size="sm" onClick={() => {
                    rememberReview(review.stamp.day);
                    void navigate({ href: landscapeHref('saturn', 'private') + '&replay=moment' });
                  }}>
                    {t('daily.viewOnRing')}
                  </AdminButton>
                )}
                {isOld ? (
                  <AdminButton size="sm" onClick={() => setSelectedVersion(null)}>
                    {t('daily.back')}
                  </AdminButton>
                ) : (
                  <AdminButton
                    size="sm"
                    onClick={() => {
                      savedRef.current = false;
                      setEdit({ stamp: review.stamp, content: review.content });
                      setError('');
                    }}
                  >
                    {t('daily.edit')}
                  </AdminButton>
                )}
              </div>
              <DailyBody content={review.content} corrected={review.stamp.origin === 'owner'} />
              <footer className="daily-foot">
                <span>
                  {t('daily.source')} · {t('daily.origin.' + review.stamp.origin)} · {received(review.stamp)}
                </span>
                {review.history.length > 1 && (
                  <AdminSelect
                    label={t('daily.revisions')}
                    value={String(review.stamp.revision)}
                    size="sm"
                    onChange={(revision) => setSelectedVersion({ date: day, revision: Number(revision) })}
                    options={review.history.map((row) => ({
                      value: String(row.revision),
                      label:
                        t('daily.revision', { count: row.revision }) +
                        ' · ' +
                        t('daily.version', { version: row.sourceVersion }) +
                        ' · ' +
                        t('daily.origin.' + row.origin),
                    }))}
                  />
                )}
              </footer>
            </section>
          )}
          <div className="daily-foot">
            <span>{t('daily.manual')}</span>
            {sourceLink && (
              <a href={sourceLink} target="_blank" rel="noreferrer">
                {t('daily.openSource')} ↗
              </a>
            )}
          </div>
          {legacy.length > 0 && (
            <div className="daily-inline">
              {legacy.map((row) => (
                <AdminButton asChild key={row.postId}>
                  <Link to="/admin/posts/edit/$id" params={{ id: String(row.postId) }}>
                    {t('daily.legacyDay', { day: row.day })}
                  </Link>
                </AdminButton>
              ))}
            </div>
          )}
          {index.legacy.length > 0 && (
            <details className="daily-legacy" open={!latest}>
              <summary>{t('daily.legacy', { count: index.legacy.length })}</summary>
              <p className="adm-form-note">{t('daily.legacyHint')}</p>
              <div className="daily-inline">
                {index.legacy.map((row) => (
                  <Link key={row.postId} to="/admin/posts/edit/$id" params={{ id: String(row.postId) }}>
                    {row.day}
                  </Link>
                ))}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
