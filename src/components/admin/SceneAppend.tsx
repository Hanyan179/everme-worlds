import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import type { Version } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { useAdminT } from '@/i18n/admin-i18n';
import { personalSceneQuery, sceneIndexQuery } from '@/data/studio';
import { draftKey } from '@/lib/adminDraftStorage';
import { useCreateScene, sceneDraftKey } from './sceneDraft';
import { AdminSelect } from './AdminFields';
import {
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminDialogDescription,
  AdminDialogFooter,
} from './AdminGlass';
import AdminLoading from './AdminLoading';

// This hand-off only stages a draft. The normal scene review still checks
// current membership, ordering and revisions on the server before saving.
export default function SceneAppend({ rows, onClose }: { rows: Version[]; onClose: () => void }) {
  const { t } = useAdminT();
  const { user } = useAuth();
  const navigate = useNavigate();
  const compose = useCreateScene();
  const index = useQuery(sceneIndexQuery);
  const [id, setId] = useState('');
  const choices = (index.data?.scenes ?? []).filter((s) => !s.automatic);
  const detail = useQuery({ ...personalSceneQuery(id), enabled: !!id });
  const scene = detail.data?.scene;
  const keys = [...new Set([...(scene?.keys ?? []), ...rows.map((r) => r.key)])];
  const added = keys.length - (scene?.keys.length ?? 0);
  const [draft, setDraft] = useState(false);
  function submit() {
    if (!scene || scene.rule || !user || scene.id !== id || !added || keys.length > 100) return;
    try {
      if (sessionStorage.getItem(draftKey(String(user.id), sceneDraftKey(id)))) {
        setDraft(true);
        return;
      }
    } catch {
      /* The editor keeps a memory-only handoff when storage is unavailable. */
    }
    onClose();
    compose({ ...scene, keys }, scene);
  }
  return (
    <AdminDialog
      open
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('studio.append')}</AdminDialogTitle>
          <AdminDialogDescription>{t('studio.appendHint')}</AdminDialogDescription>
        </AdminDialogHeader>
        {index.isError ? (
          <p role="alert">{t('profile.readError')}</p>
        ) : index.isPending ? (
          <AdminLoading />
        ) : !choices.length ? (
          <p className="adm-meta">{t('studio.noManual')}</p>
        ) : (
          <>
            <AdminSelect
              label={t('studio.target')}
              showLabel
              value={id}
              onChange={(v) => {
                setId(v);
                setDraft(false);
              }}
              options={choices.map((s) => ({
                value: s.id,
                label: s.name + ' · ' + t('studio.matches', { count: s.count }),
              }))}
            />
            {id &&
              (detail.isError ? (
                <p role="alert">{t('profile.readError')}</p>
              ) : detail.isPending ? (
                <AdminLoading />
              ) : draft ? (
                <p role="alert">{t('studio.pendingDraft')}</p>
              ) : scene?.rule ? (
                <p role="alert">{t('studio.conflict')}</p>
              ) : keys.length > 100 ? (
                <p role="alert">{t('studio.limitHint')}</p>
              ) : (
                <output className="adm-meta">
                  {t(added ? 'studio.appendCount' : 'studio.allAdded', {
                    added,
                    skipped: rows.length - added,
                    total: keys.length,
                  })}
                </output>
              ))}
          </>
        )}
        <AdminDialogFooter>
          <AdminButton variant="ghost" onClick={onClose}>
            {t('taxonomy.cancel')}
          </AdminButton>
          {draft || (scene && !added) ? (
            <AdminButton onClick={() => void navigate({ to: '/admin/scenes', search: { id } })}>
              {t('studio.openEditor')}
            </AdminButton>
          ) : !index.isPending && !index.isError && !choices.length ? (
            <AdminButton
              variant="primary"
              disabled={rows.length > 100}
              onClick={() => {
                onClose();
                compose({ keys: rows.map((r) => r.key) });
              }}
            >
              {t('studio.create')}
            </AdminButton>
          ) : (
            <AdminButton
              variant="primary"
              disabled={!scene || !!scene.rule || detail.isError || detail.isFetching || !added || keys.length > 100}
              onClick={submit}
            >
              {t('studio.stage')}
            </AdminButton>
          )}
        </AdminDialogFooter>
      </AdminDialogContent>
    </AdminDialog>
  );
}
