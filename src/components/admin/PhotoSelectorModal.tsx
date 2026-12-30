import { AdminRowButton } from './AdminGlass';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { DocumentPhoto } from '@everme/api-types';
import { resourceQuery } from '@/data/resources';
import {
  AdminTabs,
  AdminButton,
  AdminDialog,
  AdminDialogContent,
  AdminDialogTitle,
  AdminSearchInput,
} from './AdminGlass';
import { useAdminT } from '@/i18n/admin-i18n';
import { documentPhotosQuery } from '@/data/documentPhotos';
import { ManuscriptImage } from './ManuscriptImage';
import AdminLoading from './AdminLoading';
import '@/components/gallery/DocumentPhotos.css';
export default function PhotoSelectorModal({
  isOpen,
  onClose,
  onSelect,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (photo: Pick<DocumentPhoto, 'url' | 'caption' | 'document_title'>) => void;
}) {
  const { t } = useAdminT(),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1);
  const [source, setSource] = useState<'resources' | 'attachments'>('resources');
  const resources = useQuery({
    ...resourceQuery(new URLSearchParams({ page: String(page), page_size: '24', scope: 'images', q: search.trim() })),
    enabled: isOpen && source === 'resources',
  });
  const attachments = useQuery({
    ...documentPhotosQuery(page, true, search.trim()),
    enabled: isOpen && source === 'attachments',
  });
  const query = source === 'resources' ? resources : attachments;
  const photos =
    source === 'resources'
      ? resources.data?.items.map(({ url, title }) => ({ url, caption: title, document_title: title }))
      : attachments.data?.items;
  return (
    <AdminDialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AdminDialogContent size="lg" aria-describedby={undefined}>
        <AdminDialogTitle>{t('resources.file')}</AdminDialogTitle>
        <AdminTabs
          aria-label={t('resources.choose')}
          value={source}
          options={[
            { value: 'resources', label: t('resources.library') },
            { value: 'attachments', label: t('resources.attachments') },
          ]}
          onValueChange={(value) => {
            setSource(value);
            setPage(1);
          }}
        />
        <AdminSearchInput
          fullWidth
          label={t('curation.photoSearch')}
          placeholder={t('curation.photoSearch')}
          maxLength={200}
          value={search}
          onValueChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
        />
        {query.isPending && <AdminLoading />}
        {query.isError && <p role="alert">{t('profile.readError')}</p>}
        {query.data?.total === 0 && <p>{t('curation.noResults')}</p>}
        <div className="doc-photos-grid">
          {photos?.map((photo) => (
            <AdminRowButton
              type="button"
              key={photo.url}
              onClick={() => onSelect(photo)}
              aria-label={photo.caption || photo.document_title}
            >
              <ManuscriptImage editing loading="lazy" src={photo.url} alt="" />
              <span>{photo.caption || photo.document_title}</span>
            </AdminRowButton>
          ))}
        </div>
        {query.data && query.data.total > 24 && (
          <div className="adm-pager">
            <AdminButton disabled={page === 1} onClick={() => setPage(page - 1)}>
              {t('curation.previous')}
            </AdminButton>
            <span>
              {page} / {Math.ceil(query.data.total / 24)}
            </span>
            <AdminButton disabled={page * 24 >= query.data.total} onClick={() => setPage(page + 1)}>
              {t('curation.next')}
            </AdminButton>
          </div>
        )}
      </AdminDialogContent>
    </AdminDialog>
  );
}
