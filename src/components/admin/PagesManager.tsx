import { useTabDraft } from '@/components/admin/useTabDraft';
import { useState, type ComponentType } from 'react';
import { Link, useRouterState, useSearch } from '@tanstack/react-router';

import AboutEditor from './AboutEditor';
import ProjectNotebookEditor from './ProjectNotebookEditor';
import ProjectRegisterEditor from './ProjectRegisterEditor';
import WorldsEditor from './WorldsEditor';
import LibraryEditor from './LibraryEditor';
import PerspectivesEditor from './PerspectivesEditor';
import UnsavedGuard from './UnsavedGuard';
import { AdminButton } from './AdminGlass';
import { PageHead, TabPanel } from './AdminPage';
import { useAdminT } from '@/i18n/admin-i18n';
import { defaultLocale } from '@/lib/locales';
import { PagesContext } from './pageDraft';
import { sceneLink } from './sceneNavigation';
import { pageTabLabel } from './pageLabels';
import { PAGE_TABS, type PageTab } from './pageTabs';
import './PagesManager.css';

// The sidebar opens each editor. Preserve unsaved input across previews and section changes.

const EDITORS: Record<PageTab, ComponentType> = {
  worlds: WorldsEditor,
  about: AboutEditor,
  products: ProjectRegisterEditor,
  perspectives: PerspectivesEditor,
  library: LibraryEditor,
};

export default function PagesManager() {
  // 不綁定路由（strict: false）：元件掛載測試會在別的路由底下掛它；值照樣由路由的 validateSearch 驗過
  const search: { tab?: unknown } = useSearch({ strict: false });
  const [preview, setPreview] = useState<PageTab | null>(null);
  const { key: tab, section } = PAGE_TABS.find((t) => t.key === search.tab) ?? PAGE_TABS[0];
  const hash = useRouterState({ select: (s) => s.location.hash });
  const scene = sceneLink(tab, hash);
  const record = tab === 'products' ? /^record-([a-zA-Z0-9-]{1,64})$/.exec(hash)?.[1] : undefined;
  const Editor = EDITORS[tab];
  const { t } = useAdminT();
  const [drafts, setDrafts, draftUnavailable] = useTabDraft<Record<string, unknown>>('pages', {});
  const [lang, setLang] = useState<string>(defaultLocale);

  const setDraft = (url: string, draft: unknown) =>
    setDrafts((prev) => {
      const { [url]: _, ...rest } = prev;
      return draft === null ? rest : { ...rest, [url]: draft };
    });

  return (
    <PagesContext value={{ draftUnavailable, drafts, setDraft, lang, setLang, preview: preview === tab }}>
      <div
        className={
          tab === 'products' && !record && preview !== tab ? 'adm-page project-page' : 'adm-page adm-page-narrow'
        }
      >
        <PageHead
          title={
            scene
              ? t(scene.label)
              : record
                ? t('projects.record')
                : tab === 'products'
                  ? t('nav.projects')
                  : pageTabLabel(tab)
          }
          latin=""
          actions={
            <>
              {record ? (
                <AdminButton asChild variant="ghost">
                  <Link to="/admin/pages" search={{ tab: 'products' }} hash={'project-' + record}>
                    {t('projects.productPage')}
                  </Link>
                </AdminButton>
              ) : null}
              {section && !record && !scene && (
                <AdminButton asChild>
                  <Link to="/admin/site" hash={`sfs-copy-${section}`}>
                    {t('pages.editSectionCopy')}
                  </Link>
                </AdminButton>
              )}
              {!record && (
                <AdminButton
                  variant={preview === tab ? 'primary' : 'secondary'}
                  aria-pressed={preview === tab}
                  onClick={() => setPreview(preview === tab ? null : tab)}
                >
                  {t(preview === tab ? 'curation.backToEdit' : 'curation.preview')}
                </AdminButton>
              )}
            </>
          }
        />
        <TabPanel tab={tab}>{record ? <ProjectNotebookEditor key={record} id={record} /> : <Editor />}</TabPanel>
        <UnsavedGuard dirty={draftUnavailable && Object.keys(drafts).length > 0} />
      </div>
    </PagesContext>
  );
}
