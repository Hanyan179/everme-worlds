import { AdminButton } from './AdminGlass';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PublicProduct, Selection } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { useAdminT, loadAdminI18n } from '@/i18n/admin-i18n';
import { AboutView } from '@/components/about/AboutFall';
import { LibraryView, ProductsView, ProductPresentation } from '@/components/about/ShowcasePages';
import { adminPostDetailQueryOptions } from '@/data/adminData';
import { PostPreview } from './PostPreview';
import { selectionKey, useSelectedContent } from './ContentPicker';
import type { SectionSnapshot, ProductDraftCard } from './sectionPreviewData';

function PreviewBody({ id }: { id: number }) {
  const doc = useQuery({ ...adminPostDetailQueryOptions(id), gcTime: 0 }),
    { t } = useAdminT();
  if (!doc.data) return <p>{doc.isError ? t('profile.readError') : t('common.loading')}</p>;
  return (
    <>
      {doc.data.status !== 'published' && <p className="preview-state">{t('curation.draftIntro')}</p>}
      <PostPreview content={doc.data.content} format={doc.data.format ?? 'markdown'} />
    </>
  );
}
function DraftProduct({ card, onBack }: { card: ProductDraftCard; onBack: () => void }) {
  const { t } = useAdminT();
  const ids = (card.documents.related ?? []).map((id) => ({ kind: 'document' as const, id }));
  const related = useSelectedContent('product', ids);
  const product: PublicProduct = {
    ...card,
    introduction: null,
    related: (related.data ?? []).filter((d) => d.status === 'published').map((d) => ({ id: d.id, title: d.title })),
    links: card.links.filter((l) => /^https?:\/\//i.test(l.url)),
  };
  return (
    <ProductPresentation
      product={product}
      back={
        <AdminButton type="button" variant="ghost" onClick={onBack}>
          {t('curation.productList')}
        </AdminButton>
      }
    >
      {!card.published && <p>{t('curation.unlisted')}</p>}
      {card.documents.introduction && <PreviewBody id={card.documents.introduction} />}
    </ProductPresentation>
  );
}
function PreviewProducts({ snapshot }: { snapshot: Extract<SectionSnapshot, { section: 'products' }> }) {
  const [id, setId] = useState(snapshot.active);
  const card = snapshot.products.find((p) => p.id === id);
  const { t } = useAdminT();
  return card ? (
    <DraftProduct card={card} onBack={() => setId('')} />
  ) : (
    <ProductsView items={snapshot.products} onSelect={setId} empty={<p>{t('curation.emptyPreview')}</p>} />
  );
}
function Views({ items }: { items: Selection[] }) {
  const { t } = useAdminT(),
    rows = useSelectedContent('perspectives', items);
  const byId = new Map(rows.data?.map((i) => [selectionKey(i), i]));
  return (
    <div className="profile-public">
      <header className="profile-page-head">
        <h1>{t('pages.tab.perspectives')}</h1>
      </header>
      {items.length === 0 && <p>{t('curation.emptySelection')}</p>}
      {rows.isError && <p role="alert">{t('profile.readError')}</p>}
      <ol className="profile-public-list">
        {items.map((item) => {
          const info = byId.get(selectionKey(item));
          return (
            <li key={selectionKey(item)}>
              <small>
                {t('profile.kinds.' + item.kind)}
                {info?.category && ' · ' + info.category}
              </small>
              {info ? (
                <h2>
                  <a
                    href={(item.kind === 'document' ? '/blog/' : '/thinking/') + item.id}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {info.title}
                  </a>
                </h2>
              ) : (
                <p>{rows.isFetching ? t('common.loading') : t('profile.unavailable')}</p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
export default function SectionPreviewPage() {
  const { isAdmin, loading } = useAuth(),
    { t } = useAdminT();
  const [snapshot, setSnapshot] = useState<SectionSnapshot | null>(null);
  useEffect(() => {
    void loadAdminI18n();
  }, []);
  useEffect(() => {
    if (!isAdmin || window.parent === window) return;
    const receive = (e: MessageEvent<{ type?: string; value?: SectionSnapshot } | null>) => {
      if (
        e.source === window.parent &&
        e.origin === location.origin &&
        e.data?.type === 'everme-section-preview' &&
        e.data.value
      )
        setSnapshot(e.data.value);
    };
    window.addEventListener('message', receive);
    window.parent.postMessage('everme-section-ready', location.origin);
    return () => window.removeEventListener('message', receive);
  }, [isAdmin]);
  if (loading || !isAdmin || !snapshot) return <p className="profile-public">{t('curation.previewWaiting')}</p>;
  switch (snapshot.section) {
    case 'about':
      return <AboutView about={snapshot.about} preview />;
    case 'library':
      return <LibraryView items={snapshot.items} preview empty={<p>{t('curation.emptyPreview')}</p>} />;
    case 'products':
      return <PreviewProducts snapshot={snapshot} />;
    case 'perspectives':
      return <Views items={snapshot.items} />;
  }
}
