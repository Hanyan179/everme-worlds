import { useState } from 'react';
import type { SceneRule, Version } from '@everme/api-types';
import { ArrowUpRight, Check, Clipboard, Command, ListChecks, LockKeyhole } from 'lucide-react';
import { useAdminT } from '@/i18n/admin-i18n';
import {
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogFooter,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminTabs,
} from './AdminGlass';
import { toast } from './adminToast';
import { assistantScope, assistantFilter } from './sceneDraft';
import './ResourceDirectory.css';

interface Task {
  label: string;
  body: string;
  guide: 'everme-scenes' | 'everme-maintain';
}
interface Callbacks {
  onClose: () => void;
}

export function HandoffButton({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  const { t } = useAdminT();
  return (
    <AdminButton variant="ghost" className="rd-handoff" disabled={disabled} onClick={onClick}>
      <Command size={15} aria-hidden />
      {t('studio.assistant')}
    </AdminButton>
  );
}

export function FilmBrief({ id, revision, onClose }: Callbacks & { id: string; revision: number }) {
  const { t } = useAdminT();
  return (
    <Brief
      tasks={[
        { label: t('film.prepare'), body: t('film.prompt', { id, revision }), guide: 'everme-scenes' },
        { label: t('film.revise'), body: t('film.revisionPrompt', { id, revision }), guide: 'everme-scenes' },
      ]}
      onClose={onClose}
    />
  );
}

export function SceneBrief({ sceneId, onClose }: Callbacks & { sceneId?: string }) {
  const { t } = useAdminT();
  const tasks: Task[] = sceneId
    ? [
        { label: t('studio.reviewTask'), body: t('studio.editPrompt', { id: sceneId }), guide: 'everme-scenes' },
        { label: t('studio.ingestTask'), body: t('studio.ingestPrompt', { id: sceneId }), guide: 'everme-scenes' },
      ]
    : [{ label: t('studio.create'), body: t('studio.scenePrompt'), guide: 'everme-scenes' }];
  return <Brief tasks={tasks} onClose={onClose} />;
}

export function LibraryBrief({
  rule = null,
  checked = [],
  firstUse,
  filtered = false,
  onClose,
  pickPage,
  pageSize,
}: Callbacks & {
  rule?: SceneRule | null;
  checked?: Version[];
  firstUse: boolean;
  filtered?: boolean;
  pickPage?: () => void;
  pageSize?: number;
}) {
  const { t } = useAdminT();
  const organize = (body: string): Task => ({ label: t('studio.inspectTask'), body, guide: 'everme-maintain' });
  const preview = (body: string): Task => ({ label: t('studio.sceneTask'), body, guide: 'everme-scenes' });
  const receive = (id?: number): Task => ({
    label: t('studio.ingestTask'),
    body: t('studio.archivePrompt') + (id ? '\n' + t('studio.targetFolder', { id }) : ''),
    guide: 'everme-maintain',
  });
  if (checked.length) {
    const scope = assistantScope(checked);
    const tasks = [organize(t('studio.selectionPrompt', { scope }))];
    if (checked.length <= 100) tasks.push(preview(t('studio.selectionScene', { scope })));
    return <Brief tasks={tasks} scope={t('resources.selected', { count: checked.length })} onClose={onClose} />;
  }
  if (!filtered) {
    const tasks = firstUse
      ? [receive()]
      : [organize(t('studio.inventoryPrompt')), receive(), preview(t('studio.scenePrompt'))];
    return <Brief tasks={tasks} scope={t('resources.all')} onClose={onClose} />;
  }
  const scope = assistantFilter(rule);
  if (!scope || !rule) {
    return <Brief tasks={[]} onClose={onClose} pickPage={pageSize ? pickPage : undefined} pageSize={pageSize} />;
  }
  // The resource list takes category, while the scene endpoint takes category_id.
  const onlyUnfiledDrafts =
    rule.status === 'draft' &&
    rule.category_id === 0 &&
    !rule.kind &&
    !rule.media &&
    !rule.tag_ids.length &&
    !rule.untagged;
  const tasks = [
    organize(
      onlyUnfiledDrafts
        ? t('studio.reviewDrafts', { scope: JSON.stringify({ category: 0, status: 'draft' }) })
        : t('studio.filterPrompt', { scope }),
    ),
  ];
  if (rule.category_id && !rule.kind && !rule.status && !rule.media && !rule.untagged && !rule.tag_ids.length)
    tasks.push(receive(rule.category_id));
  tasks.push(preview(t('studio.filterScene', { scope })));
  return (
    <Brief
      tasks={tasks}
      scope={t(onlyUnfiledDrafts ? 'studio.draftQueue' : 'studio.currentFilter')}
      onClose={onClose}
    />
  );
}

function Brief({
  tasks,
  scope,
  onClose,
  pickPage,
  pageSize,
}: Callbacks & { tasks: Task[]; scope?: string; pickPage?: () => void; pageSize?: number }) {
  const { t } = useAdminT();
  const [topic, setTopic] = useState(0);
  const [copied, setCopied] = useState<string>();
  const active = tasks.at(topic) ?? tasks.at(0);
  return (
    <AdminDialog
      open
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('studio.assistant')}</AdminDialogTitle>
          <AdminDialogDescription>{t(active ? 'studio.copyHint' : 'studio.pickInstead')}</AdminDialogDescription>
        </AdminDialogHeader>
        {tasks.length > 1 && (
          <AdminTabs
            className="rd-topics"
            size="sm"
            value={String(topic)}
            aria-label={t('studio.requestType')}
            options={tasks.map((task, i) => ({ value: String(i), label: task.label }))}
            onValueChange={(v) => {
              setTopic(Number(v));
              setCopied(undefined);
            }}
          />
        )}
        {active && (
          <>
            {scope && (
              <div className="rd-scope">
                <LockKeyhole size={14} aria-hidden />
                {scope}
              </div>
            )}
            <pre className="rd-brief">{active.body}</pre>
            <div className="rd-links">
              <a href="/admin/integrations#owner-tools" target="_blank" rel="noreferrer" className="adm-title-link">
                {t('studio.ownerGuide')} <ArrowUpRight size={13} aria-hidden />
              </a>
              <a href={'/admin/skills?id=' + active.guide} target="_blank" rel="noreferrer" className="adm-title-link">
                {t('nav.writingSkills')} <ArrowUpRight size={13} aria-hidden />
              </a>
            </div>
          </>
        )}
        <AdminDialogFooter>
          <AdminButton variant="ghost" onClick={onClose}>
            {t('studio.close')}
          </AdminButton>
          {active ? (
            <AdminButton
              variant="primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(active.body);
                  setCopied(active.body);
                } catch {
                  toast.error(t('studio.copyError'));
                }
              }}
            >
              {copied === active.body ? <Check size={16} /> : <Clipboard size={16} />}
              {t(copied === active.body ? 'studio.copied' : 'studio.copy')}
            </AdminButton>
          ) : (
            pickPage && (
              <AdminButton variant="primary" onClick={pickPage}>
                <ListChecks size={16} />
                {t('studio.pickPage', { count: pageSize })}
              </AdminButton>
            )
          )}
        </AdminDialogFooter>
      </AdminDialogContent>
    </AdminDialog>
  );
}
