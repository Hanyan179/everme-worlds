import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AudioLines, RefreshCw } from 'lucide-react';
import type { Recording, ResourceItem } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { useConfirm } from '@/hooks/useConfirm';
import { analyzeRecording, enrollReference, forgetReference, referenceQuery } from '@/data/recordingAnalysis';
import { invalidateResources } from '@/data/resources';
import {
  AdminButton,
  AdminBadge,
  AdminDropdownMenu,
  AdminDropdownMenuTrigger,
  AdminDropdownMenuContent,
  AdminDropdownMenuItem,
} from './AdminGlass';
import { toast } from './adminToast';

type Operation = 'analyze' | 'enroll' | 'forget';
export default function RecordingAnalysis({ item, recording }: { item: ResourceItem; recording: Recording }) {
  const { t } = useAdminT();
  const profile = useQuery(referenceQuery);
  const client = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const [busy, setBusy] = useState<Operation | null>(null);
  const [error, setError] = useState('');
  const job = recording.analysis;
  const result = job?.result;
  const pending = job?.state === 'waiting' || job?.state === 'processing';
  const run = async (op: Operation) => {
    if (!profile.data || busy) return;
    if (op !== 'analyze') {
      const title = op === 'enroll' ? (profile.data.enrolled ? 'replaceVoice' : 'enrollVoice') : 'forgetVoice';
      if (
        !(await confirm({
          title: t('resources.' + title),
          description: t(op === 'enroll' ? 'resources.enrollHint' : 'resources.forgetHint'),
          confirmLabel: t(op === 'forget' ? 'resources.forgetVoice' : 'resources.confirmVoice'),
          cancelLabel: t('thoughts.cancel'),
          danger: op === 'forget',
        }))
      )
        return;
    }
    setError('');
    setBusy(op);
    try {
      if (op === 'analyze') await analyzeRecording(item.id, item.revision);
      else {
        const updated =
          op === 'enroll'
            ? await enrollReference(item.id, item.revision, profile.data.revision)
            : await forgetReference(profile.data.revision);
        client.setQueryData(referenceQuery.queryKey, updated);
        toast.success(t(op === 'enroll' ? 'resources.enrolledVoice' : 'resources.forgotVoice'));
      }
      await invalidateResources(client);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('resources.saveError'));
      await Promise.all([
        profile.refetch(),
        client.invalidateQueries({ queryKey: ['admin', 'resources', 'detail', item.key] }),
      ]);
    } finally {
      setBusy(null);
    }
  };
  if (!profile.data?.enabled && !profile.data?.enrolled && !job) return null;
  return (
    <section className="res-analysis">
      <div className="res-audio">
        {result && (
          <>
            <AdminBadge>{t('resources.sceneLabel.' + (result.scene || 'unknown'))}</AdminBadge>
            {!!result.speakers?.length && (
              <span className="adm-meta">{t('resources.speakersTotal', { count: result.speakers.length })}</span>
            )}
          </>
        )}
        {pending && (
          <output className="adm-meta">
            {t(
              job?.error
                ? 'resources.analysisRetrying'
                : job?.state === 'waiting'
                  ? 'resources.analysisWaiting'
                  : 'resources.analysisProcessing',
            )}
          </output>
        )}
        {job?.state === 'failed' && <span role="alert">{t('resources.analysisFailed')}</span>}
        {profile.data?.enabled && !pending && (
          <AdminButton
            size="sm"
            variant="ghost"
            loading={busy === 'analyze'}
            disabled={!!busy}
            onClick={() => void run('analyze')}
          >
            <RefreshCw size={14} />
            {t(result ? 'resources.analyzeAgain' : 'resources.analyze')}
          </AdminButton>
        )}
        {!!recording.audio_mime && profile.data && (
          <AdminDropdownMenu>
            <AdminDropdownMenuTrigger asChild>
              <AdminButton size="sm" variant="ghost" disabled={!!busy} loading={busy === 'enroll' || busy === 'forget'}>
                <AudioLines size={15} />
                {t(profile.data.enrolled ? 'resources.myVoice' : 'resources.enrollVoice')}
              </AdminButton>
            </AdminDropdownMenuTrigger>
            <AdminDropdownMenuContent align="end">
              {profile.data.enabled && (
                <AdminDropdownMenuItem disabled={pending} onSelect={() => void run('enroll')}>
                  {t(profile.data.enrolled ? 'resources.replaceVoice' : 'resources.useRecording')}
                </AdminDropdownMenuItem>
              )}
              {profile.data.enrolled && (
                <AdminDropdownMenuItem onSelect={() => void run('forget')}>
                  {t('resources.forgetVoice')}
                </AdminDropdownMenuItem>
              )}
            </AdminDropdownMenuContent>
          </AdminDropdownMenu>
        )}
      </div>
      {!!job?.automatic_tags.length && (
        <span className="adm-meta">
          {t('resources.automaticTags')} · {job.automatic_tags.join(' / ')}
        </span>
      )}
      {error && <span role="alert">{error}</span>}
      {confirmDialog}
    </section>
  );
}

// Revocation remains reachable even after the last audio file is trashed.
export function VoicePrivacy() {
  const { t } = useAdminT();
  const { confirm, confirmDialog } = useConfirm();
  const client = useQueryClient();
  const profile = useQuery(referenceQuery);
  const [busy, setBusy] = useState(false);
  if (!profile.data?.enrolled) return null;
  const forget = async () => {
    if (
      busy ||
      !profile.data ||
      !(await confirm({
        title: t('resources.forgetVoice'),
        description: t('resources.forgetHint'),
        confirmLabel: t('resources.forgetVoice'),
        cancelLabel: t('thoughts.cancel'),
        danger: true,
      }))
    )
      return;
    setBusy(true);
    try {
      client.setQueryData(referenceQuery.queryKey, await forgetReference(profile.data.revision));
      await invalidateResources(client);
      toast.success(t('resources.forgotVoice'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('resources.saveError'));
      await profile.refetch();
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <AdminButton variant="ghost" disabled={busy} loading={busy} onClick={() => void forget()}>
        {t('resources.forgetVoice')}
      </AdminButton>
      {confirmDialog}
    </>
  );
}
