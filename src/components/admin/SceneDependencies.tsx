import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Layers } from 'lucide-react';
import type { SceneFilterUse } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import {
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogDescription,
  AdminDialogHeader,
  AdminDialogTitle,
} from './AdminGlass';
import './SceneDependencies.css';

type NamedScene = Pick<SceneFilterUse, 'id' | 'name'>;

export function SceneLinks({ scenes }: { scenes: NamedScene[] }) {
  const { t } = useAdminT();
  return (
    <nav className="scene-dependencies" aria-label={t('studio.boundScenes')}>
      {scenes.map((scene) => (
        <Link key={scene.id} to="/admin/scenes" search={{ id: scene.id }}>
          <Layers size={15} aria-hidden />
          <span>{scene.name}</span>
          <ArrowUpRight size={14} aria-hidden />
        </Link>
      ))}
    </nav>
  );
}

export function SceneCount({
  name,
  scenes,
  membership = false,
}: {
  name: string;
  scenes?: NamedScene[];
  membership?: boolean;
}) {
  const { t } = useAdminT();
  const [open, setOpen] = useState(false);
  const description = t(membership ? 'studio.external.inScenes' : 'studio.dependenciesFor', {
    name,
    count: scenes?.length ?? 0,
  });
  return (
    <td className="scene-count" data-label={membership ? t('studio.boundScenes') : undefined}>
      <span className="adm-column-caption">{t('studio.boundScenes')} </span>
      {scenes?.length ? (
        <>
          <AdminButton
            size="sm"
            variant="ghost"
            className="scene-count-open"
            aria-label={description}
            onClick={() => setOpen(true)}
          >
            <Layers size={14} aria-hidden />
            {scenes.length}
          </AdminButton>
          {open && (
            <AdminDialog open onOpenChange={setOpen}>
              <AdminDialogContent>
                <AdminDialogHeader>
                  <AdminDialogTitle>{name}</AdminDialogTitle>
                  <AdminDialogDescription>{description}</AdminDialogDescription>
                </AdminDialogHeader>
                <SceneLinks scenes={scenes} />
              </AdminDialogContent>
            </AdminDialog>
          )}
        </>
      ) : (
        <span className="adm-meta">0</span>
      )}
    </td>
  );
}
