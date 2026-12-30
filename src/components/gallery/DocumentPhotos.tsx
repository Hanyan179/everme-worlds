import { BackToWorld } from '@/components/worlds/SceneNavigation';
import { useRef, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import type { DocumentPhoto } from '@everme/api-types';
import EvermeCompanion from '@/components/common/EvermeCompanion';
import { LocaleLink } from '@/i18n/locale-link';
import { useSiteConfig, useSectionCopy } from '@/data/siteConfig';
import { englishSectionTitle } from '@/data/siteSections';
import { documentPhotosQuery } from '@/data/documentPhotos';
import { usePageTransition } from '@/hooks/usePageTransition';
import { after, type Pt } from '@/store/pageTransition';
import './DocumentPhotos.css';

function centerOf(el: HTMLElement | null): Pt | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (!r.width && !r.height) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

export function DocumentPhotoGrid({
  items,
  render,
}: {
  items: DocumentPhoto[];
  render?: (item: DocumentPhoto) => ReactNode;
}) {
  return (
    <div className="doc-photos-grid">
      {items.map((item) => (
        <figure key={item.url}>
          {render ? (
            render(item)
          ) : (
            <>
              <LocaleLink to={`/blog/${item.document_id}`}>
                <img loading="lazy" src={item.url} alt={item.caption ? item.caption : item.document_title} />
              </LocaleLink>
              <figcaption>
                <LocaleLink to={`/blog/${item.document_id}`}>{item.document_title}</LocaleLink>
                {item.caption && <small>{item.caption}</small>}
              </figcaption>
            </>
          )}
        </figure>
      ))}
    </div>
  );
}

export default function DocumentPhotos() {
  const { t } = useTranslation();
  const site = useSiteConfig();
  const section = useSectionCopy('photos');
  const english = englishSectionTitle('photos', site.page_titles);
  const [page, setPage] = useState(1);
  const { data, error } = useQuery(documentPhotosQuery(page));
  const pageRef = useRef<HTMLElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);

  usePageTransition({
    anchor: () => centerOf(dotRef.current),
    leave: () => {
      const point = centerOf(dotRef.current);
      if (!point) return null;
      pageRef.current?.classList.add('is-leaving');
      return { point, velocity: { x: -0.2, y: -0.26 }, done: after(240) };
    },
  });

  return (
    <section className="profile-public" ref={pageRef}>
      <header className="profile-page-head">
          <BackToWorld />
        <div className="profile-page-titles">
          <span className="ev-realm-dot" ref={dotRef} aria-hidden="true" />
          <h1>{section.title}</h1>
          {section.title.toLowerCase() !== english.toLowerCase() && (
            <span className="profile-page-latin" lang="en">
              {english}
            </span>
          )}
        </div>
        {section.summary && <p>{section.summary}</p>}
      </header>
      {error && <p role="alert">{t('profile.loadError')}</p>}
      {data?.total === 0 && (
        <div className="ev-showcase-empty">
          <EvermeCompanion pose="curious" state="idle" material="mist" size={56} decorative />
          <div className="ev-showcase-empty-copy">
            <p>{t('profile.emptyPhotos')}</p>
          </div>
        </div>
      )}
      <DocumentPhotoGrid items={data?.items ?? []} />
      {data && data.total > 24 && (
        <nav className="profile-links">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
            ←
          </button>
          <span>
            {page} / {Math.ceil(data.total / 24)}
          </span>
          <button type="button" disabled={page * 24 >= data.total} onClick={() => setPage(page + 1)}>
            →
          </button>
        </nav>
      )}
    </section>
  );
}
