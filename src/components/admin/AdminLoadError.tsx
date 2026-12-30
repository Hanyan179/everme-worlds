import { useAdminT } from '@/i18n/admin-i18n';
import { PageHead } from './AdminPage';
import { AdminButton } from './AdminGlass';

export default function AdminLoadError({ title, retry, busy }: { title: string; retry: () => unknown; busy: boolean }) {
  const { t } = useAdminT();
  return (
    <div className="adm-page adm-page-narrow">
      <PageHead title={title} latin="" />
      <section className="adm-panel adm-row" role="alert">
        <span className="adm-row-main">{t('profile.readError')}</span>
        <AdminButton loading={busy} onClick={() => void retry()}>
          {t('common.retryAuto')}
        </AdminButton>
      </section>
    </div>
  );
}
