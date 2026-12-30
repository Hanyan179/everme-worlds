import { useState } from 'react';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { TaskSource } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { useAdminT } from '@/i18n/admin-i18n';
import { changeSource, pairSource, taskSourcesQuery, TaskWriteError } from '@/data/taskInbox';
import { PageHead, SectionHead } from './AdminPage';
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
  AdminInput,
  AdminSwitch,
  AdminTabs,
} from './AdminGlass';
import AdminLoadError from './AdminLoadError';
import AdminLoading from './AdminLoading';
import { formatWhen } from './adminFormat';
import { toast } from './adminToast';
import { UploadHistoryPanel, OwnerGuide, OwnerSetup } from './OwnerGuide';
import './TaskInbox.css';

const codePattern = /^ep_[a-zA-Z0-9_-]{22,64}\.whpk_[A-Za-z0-9+/]{43}=$/;
type View = 'guide' | 'uploads' | 'tasks' | 'setup';
export default function TaskSources({ view }: { view?: View }) {
  const hash = useLocation({ select: (loc) => loc.hash });
  const activeView = view ?? (hash === 'owner-tools' ? 'setup' : 'guide');
  const navigate = useNavigate();
  const { t } = useAdminT();
  const { isOwner, loading } = useAuth();
  const query = useQuery({ ...taskSourcesQuery, enabled: isOwner && activeView === 'tasks' });
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [includeSuccess, setIncludeSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<TaskSource | null>(null);
  const [error, setError] = useState('');
  const invalid = !!code && !codePattern.test(code.trim());
  async function save(source?: TaskSource, revoke = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (source) await changeSource(source, revoke);
      else {
        await pairSource({ name: name.trim(), pairingCode: code.trim(), includeSuccess });
        setName('');
        setCode('');
        setIncludeSuccess(false);
      }
      await client.invalidateQueries({ queryKey: taskSourcesQuery.queryKey });
      toast.success(t(revoke ? 'tasks.revoked' : source ? 'tasks.preferenceSaved' : 'tasks.paired'));
      setConfirm(null);
    } catch (e) {
      const reason = e instanceof TaskWriteError ? e.code : 'writeError';
      setError(reason);
      if (reason === 'conflict') await client.invalidateQueries({ queryKey: taskSourcesQuery.queryKey });
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <AdminLoading page />;
  if (!isOwner)
    return (
      <div className="adm-page">
        <p role="alert">{t('tasks.ownerOnly')}</p>
      </div>
    );
  const active = query.data?.filter((s) => !s.revokedAt).length;
  const origin = window.location.origin;
  return (
    <div className="adm-page adm-sources">
      <PageHead
        title={t('nav.integrations')}
        latin=""
        meta={activeView === 'tasks' && active !== undefined ? t('tasks.sourcesCount', { count: active }) : undefined}
        actions={
          <AdminTabs<View>
            aria-label={t('nav.integrations')}
            value={activeView}
            className="og-tabs"
            options={(['guide', 'uploads', 'setup', 'tasks'] as const).map((value) => ({
              value,
              label: t('studio.external.' + value),
            }))}
            onValueChange={(next) =>
              void navigate({ to: '/admin/integrations', search: { view: next === 'guide' ? undefined : next } })
            }
          />
        }
      />
      {activeView === 'guide' ? (
        <OwnerGuide />
      ) : activeView === 'uploads' ? (
        <UploadHistoryPanel />
      ) : activeView === 'setup' ? (
        <OwnerSetup />
      ) : query.isPending ? (
        <AdminLoading />
      ) : query.isError ? (
        <AdminLoadError title={t('nav.integrations')} busy={query.isFetching} retry={() => query.refetch()} />
      ) : (
        <>
          <section className="adm-stack adm-sheet" aria-labelledby="task-sources-title">
            <SectionHead
              id="task-sources-title"
              action={
                <AdminButton asChild size="sm">
                  <Link to="/admin/inbox">{t('nav.inbox')}</Link>
                </AdminButton>
              }
            >
              {t('tasks.trusted')}
            </SectionHead>
            <p className="adm-form-note">{t('tasks.scope')}</p>
            {!query.data.length ? (
              <p className="adm-empty">{t('tasks.defaultDeny')}</p>
            ) : (
              <ul className="adm-list">
                {query.data.map((source) => (
                  <li className="adm-row task-row" key={source.id}>
                    <div className="adm-row-main">
                      <div className="task-meta">
                        <b>{source.name}</b>
                        <AdminBadge size="sm" tone={source.revokedAt ? 'muted' : 'success'}>
                          {t(source.revokedAt ? 'tasks.revoked' : 'tasks.active')}
                        </AdminBadge>
                      </div>
                      <div className="adm-meta task-reference">
                        {t('tasks.source')} <bdi>{source.id.slice(0, 10)}</bdi> ·{' '}
                        {source.lastReceivedAt
                          ? t('tasks.lastReceived', {
                              time: formatWhen(new Date(source.lastReceivedAt * 1000), 'yyyy.MM.dd HH:mm'),
                            })
                          : t('tasks.never')}
                      </div>
                    </div>
                    {!source.revokedAt && (
                      <div className="task-actions">
                        <label className="task-meta">
                          {t('tasks.includeSuccess')}
                          <AdminSwitch
                            aria-label={t('tasks.includeFor', { name: source.name })}
                            checked={source.includeSuccess}
                            disabled={busy}
                            onCheckedChange={() => void save(source)}
                          />
                        </label>
                        <AdminButton variant="destructive" size="sm" disabled={busy} onClick={() => setConfirm(source)}>
                          {t('tasks.revoke')}
                        </AdminButton>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <div className="task-setup-grid">
            <section className="adm-stack adm-sheet" aria-labelledby="task-pair-title">
              <SectionHead id="task-pair-title">{t('tasks.pair')}</SectionHead>
              <p className="adm-form-note">{t('tasks.pairNote')}</p>
              <form
                className="adm-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!invalid && code && name.trim()) void save();
                }}
              >
                <div className="task-pair">
                  <label className="adm-field">
                    <span className="adm-caps">{t('tasks.name')}</span>
                    <AdminInput
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        setError('');
                      }}
                      autoComplete="off"
                      disabled={busy}
                      required
                      maxLength={48}
                      placeholder={t('tasks.nameHint')}
                    />
                  </label>
                  <label className="adm-field">
                    <span className="adm-caps">{t('tasks.pairingCode')}</span>
                    <AdminInput
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value);
                        setError('');
                      }}
                      autoComplete="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      maxLength={116}
                      invalid={invalid}
                      disabled={busy}
                      placeholder="ep_….whpk_…"
                    />
                  </label>
                </div>
                <div className="adm-toolbar">
                  <label className="task-meta">
                    {t('tasks.includeSuccess')}
                    <AdminSwitch
                      checked={includeSuccess}
                      onCheckedChange={setIncludeSuccess}
                      disabled={busy}
                      aria-label={t('tasks.includeSuccess')}
                    />
                  </label>
                  <AdminButton
                    variant="primary"
                    type="submit"
                    loading={busy}
                    disabled={!name.trim() || !code || invalid || busy}
                  >
                    {t('tasks.pair')}
                  </AdminButton>
                </div>
                {(invalid || error) && (
                  <p role="alert" className="adm-form-note">
                    {t('tasks.' + (invalid ? 'invalid' : error))}
                  </p>
                )}
              </form>
            </section>
            <section className="adm-stack adm-sheet" aria-labelledby="task-setup">
              <SectionHead id="task-setup">{t('tasks.setup')}</SectionHead>
              <p className="adm-form-note">{t('tasks.build')}</p>
              <code className="task-command">pnpm --filter @everme/mcp-server build</code>
              <details>
                <summary>{t('tasks.senderGuide')}</summary>
                <p className="adm-form-note">{t('tasks.senderNote')}</p>
                <code className="task-command">
                  node packages/mcp-server/dist/harness.js init "$HOME/.config/everme/sender.json" {origin}
                </code>
                <p className="adm-form-note">{t('tasks.senderFollow')}</p>
              </details>
            </section>
          </div>
          <AdminAlertDialog
            open={!!confirm}
            onOpenChange={(open) => {
              if (!open) setConfirm(null);
            }}
          >
            <AdminAlertDialogContent>
              <AdminAlertDialogHeader>
                <AdminAlertDialogTitle>{t('tasks.revokeTitle', { name: confirm?.name ?? '' })}</AdminAlertDialogTitle>
                <AdminAlertDialogDescription>{t('tasks.revokeNote')}</AdminAlertDialogDescription>
              </AdminAlertDialogHeader>
              <AdminAlertDialogFooter>
                <AdminAlertDialogCancel>{t('tasks.cancel')}</AdminAlertDialogCancel>
                <AdminAlertDialogAction
                  variant="destructive"
                  action={() => (confirm ? save(confirm, true) : undefined)}
                >
                  {t('tasks.revoke')}
                </AdminAlertDialogAction>
              </AdminAlertDialogFooter>
            </AdminAlertDialogContent>
          </AdminAlertDialog>
        </>
      )}
    </div>
  );
}
