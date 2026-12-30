import type { UploadReceipt } from '@everme/api-types';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, CloudDownload } from 'lucide-react';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminBadge, AdminButton } from './AdminGlass';
import { formatWhen } from './adminFormat';
import './UploadOrigin.css';

export function UploadBadge({ state }: { state: UploadReceipt['state'] }) {
  const { t } = useAdminT();
  return (
    <AdminBadge size="sm" tone={state === 'current' ? 'success' : state === 'edited' ? 'warning' : 'muted'}>
      {t('studio.external.' + state)}
    </AdminBadge>
  );
}

export function UploadOrigin({ receipt: r }: { receipt: UploadReceipt }) {
  const { t } = useAdminT();
  return (
    <aside className="up-origin adm-sheet" aria-label={t('studio.external.origin')}>
      <div>
        <strong>
          <CloudDownload size={16} aria-hidden />
          {t('studio.external.origin')}
        </strong>
        <bdi>
          {r.scope} / {r.external_id}
        </bdi>
      </div>
      <div>
        <span>
          {t('studio.external.sourceVersion')} {r.source_version}
        </span>
        <span>
          {t('studio.external.localVersion')} {r.revision}
          {r.current_revision !== null && r.current_revision !== r.revision ? ' → ' + r.current_revision : ''}
        </span>
        <time>{formatWhen(r.received_at, 'yyyy.MM.dd HH:mm')}</time>
        <UploadBadge state={r.state} />
        <AdminButton asChild size="sm" variant="ghost">
          <Link to="/admin/integrations" search={{ view: 'uploads' }}>
            {t('studio.external.uploads')}
            <ArrowUpRight size={14} aria-hidden />
          </Link>
        </AdminButton>
      </div>
    </aside>
  );
}
