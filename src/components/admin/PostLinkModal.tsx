import { AdminRowButton } from './AdminGlass';
import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAdminT } from '@/i18n/admin-i18n';
import { resourceQuery } from '@/data/resources';
import {
  AdminDialog,
  AdminDialogContent,
  AdminDialogTitle,
  AdminSearchInput,
  AdminButton,
  AdminBadge,
} from './AdminGlass';
import { AdminSelect } from './AdminFields';
import AdminLoading from './AdminLoading';
import './AdminPicker.css';

interface Props {
  documentsOnly?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSelect: (link: { id: string; title: string; url: string }) => void;
}
export default function PostLinkModal({ isOpen, onClose, onSelect, documentsOnly = false }: Props) {
  const { t } = useAdminT();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [kind, setKind] = useState('');
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(id);
  }, [text]);
  const query = useQuery({
    ...resourceQuery(
      new URLSearchParams({
        scope: 'links',
        kind: documentsOnly ? 'document' : kind,
        ...(documentsOnly ? { status: 'published' } : {}),
        page: String(page),
        page_size: '10',
        q,
      }),
    ),
    enabled: isOpen,
  });
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / 10));
  return (
    <AdminDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AdminDialogContent size="lg" aria-describedby={undefined}>
        <AdminDialogTitle>{t('resources.choose')}</AdminDialogTitle>
        <AdminSearchInput
          fullWidth
          label={t('resources.search')}
          placeholder={t('resources.search')}
          value={text}
          maxLength={200}
          onValueChange={setText}
        />
        {!documentsOnly && (
          <AdminSelect
            label={t('resources.type')}
            value={kind}
            options={[
              { value: '', label: t('curation.allTypes') },
              ...['document', 'thought', 'resource'].map((value) => ({ value, label: t('resources.' + value) })),
            ]}
            onChange={(value) => {
              setKind(value);
              setPage(1);
            }}
          />
        )}
        {query.isPending ? (
          <AdminLoading />
        ) : query.isError ? (
          <p role="alert">{t('profile.readError')}</p>
        ) : query.data.items.length === 0 ? (
          <p>{t('resources.empty')}</p>
        ) : (
          <div className="adm-resource-links">
            {query.data.items.map((row) => (
              <AdminRowButton
                key={row.key}
                type="button"
                onClick={() =>
                  onSelect({
                    id: row.id,
                    title: row.title,
                    url: '/api/resources/' + row.kind + '/' + encodeURIComponent(row.id),
                  })
                }
              >
                <span>{row.title}</span>
                <small>{t('resources.' + row.kind)}</small>
                <AdminBadge tone={row.status === 'published' ? 'success' : 'neutral'}>
                  {t('resources.' + row.status)}
                </AdminBadge>
              </AdminRowButton>
            ))}
          </div>
        )}
        {pages > 1 && (
          <div className="adm-pager">
            <AdminButton size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              {t('curation.previous')}
            </AdminButton>
            {page} / {pages}
            <AdminButton size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              {t('curation.next')}
            </AdminButton>
          </div>
        )}
      </AdminDialogContent>
    </AdminDialog>
  );
}
