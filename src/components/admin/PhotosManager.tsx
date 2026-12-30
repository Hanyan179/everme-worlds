import { useState } from 'react';
import { useConfirm } from '@/hooks/useConfirm';
import { saveResource, invalidateResources } from '@/data/resources';
import { toast } from './adminToast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useAdminT } from '@/i18n/admin-i18n';
import { documentPhotosQuery } from '@/data/documentPhotos';
import { DocumentPhotoGrid } from '@/components/gallery/DocumentPhotos';
import { AdminButton, AdminSearchInput } from './AdminGlass';
import { PageHead } from './AdminPage';
import { ManuscriptImage } from './ManuscriptImage';
import AdminLoading from './AdminLoading';
export default function PhotosManager() {
  const { t } = useAdminT(),
    [page, setPage] = useState(1);
  const { confirm, confirmDialog } = useConfirm();
  const client = useQueryClient();
  const promote = async (url: string, title: string) => {
    if (
      !(await confirm({
        title: t('resources.promote'),
        confirmLabel: t('resources.promote'),
        cancelLabel: t('thoughts.cancel'),
        description: t('resources.promoteHint'),
      }))
    )
      return;
    try {
      await saveResource({ target: null, image_url: url, entry: null, title: title.slice(0, 180) });
      await invalidateResources(client);
      toast.success(t('resources.saved'));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t('resources.saveError'));
    }
  };
  const [search, setSearch] = useState('');
  const { data, isPending, error } = useQuery(documentPhotosQuery(page, true, search.trim()));
  return (
    <div className="adm-page adm-stack">
      {confirmDialog}
      <PageHead
        title={t('nav.photos')}
        latin=""
        meta={t('curation.photosHint')}
        actions={
          <Link className="adm-title-link" to="/admin/resources">
            {t('resources.back')}
          </Link>
        }
      />
      <div className="adm-toolbar">
        <AdminSearchInput
          label={t('curation.photoSearch')}
          placeholder={t('curation.photoSearch')}
          maxLength={200}
          value={search}
          onValueChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
        />
      </div>
      {isPending && <AdminLoading />}
      {error && <p role="alert">{t('profile.readError')}</p>}
      {data?.total === 0 && <p className="adm-empty">{t(search ? 'curation.noResults' : 'curation.emptyPhotos')}</p>}
      <DocumentPhotoGrid
        items={data?.items ?? []}
        render={(item) => (
          <>
            <Link to="/admin/posts/edit/$id" params={{ id: String(item.document_id) }}>
              <ManuscriptImage editing loading="lazy" src={item.url} alt={item.caption || item.document_title} />
            </Link>
            <figcaption>
              <Link className="adm-title-link" to="/admin/posts/edit/$id" params={{ id: String(item.document_id) }}>
                {item.document_title}
              </Link>
              <small>
                {t(item.status === 'published' ? 'curation.publicDoc' : 'curation.privateDoc')}
                {item.caption && ' · ' + item.caption}
              </small>
              <AdminButton size="sm" onClick={() => void promote(item.url, item.caption || item.document_title)}>
                {t('resources.promote')}
              </AdminButton>
            </figcaption>
          </>
        )}
      />
      {data && data.total > 24 && (
        <div className="adm-pager">
          <AdminButton disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t('curation.previous')}
          </AdminButton>
          <span>
            {page} / {Math.ceil(data.total / 24)}
          </span>
          <AdminButton disabled={page * 24 >= data.total} onClick={() => setPage(page + 1)}>
            {t('curation.next')}
          </AdminButton>
        </div>
      )}
    </div>
  );
}
