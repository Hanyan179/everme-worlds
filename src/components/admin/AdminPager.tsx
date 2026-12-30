import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminButton } from './AdminGlass';

interface Props {
  page: number;
  pages: number;
  onChange: (page: number) => void;
  /** For a table below another report, keep the next page in the same section. */
  scrollTarget?: { current: HTMLElement | null };
}

export default function AdminPager({ page, pages, onChange, scrollTarget }: Props) {
  const { t } = useAdminT();
  if (pages <= 1) return null;
  const change = (next: number) => {
    onChange(next);
    if (scrollTarget?.current) scrollTarget.current.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo(0, 0);
  };
  return (
    <div className="adm-pager">
      <AdminButton size="sm" disabled={page <= 1} onClick={() => change(page - 1)}>
        <ChevronLeft size={14} aria-hidden />
        {t('curation.previous')}
      </AdminButton>
      <span aria-live="polite">
        {page} / {pages}
      </span>
      <AdminButton size="sm" disabled={page >= pages} onClick={() => change(page + 1)}>
        {t('curation.next')}
        <ChevronRight size={14} aria-hidden />
      </AdminButton>
    </div>
  );
}
