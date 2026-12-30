import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, ChevronRight, RefreshCw, Command } from 'lucide-react';
import type { ResourceInventory, SceneIndex } from '@everme/api-types';
import { adminCategoriesQueryOptions } from '@/data/adminData';
import { inventoryQuery, sceneIndexQuery } from '@/data/studio';
import { resourceTypes, type ResourceType } from '@/data/resources';
import { adminLang, useAdminT } from '@/i18n/admin-i18n';
import { AdminIcon } from './adminIcons';
import { AdminBadge, AdminButton, AdminTabs } from './AdminGlass';
import AdminLoading from './AdminLoading';
import { LibraryBrief } from './OwnerHandoff';
import { number } from './reportMetrics';
import './Reports.css';
import './ResourceInsights.css';

const icons = {
  document: 'posts',
  thought: 'thoughts',
  image: 'photos',
  resource: 'collection',
  recording: 'recordings',
} as const;
function sum(data: ResourceInventory) {
  const count = (
    field: 'total' | 'untagged' | 'uncategorized' | 'trashed' | 'published' | 'modified' | 'scheduled' | 'drafts',
  ) => data.kinds.reduce((n, row) => n + row[field], 0);
  return {
    total: count('total'),
    noTag: count('untagged'),
    noCategory: count('uncategorized'),
    trash: count('trashed'),
    published: count('published'),
    drafts: count('drafts'),
    scheduled: count('scheduled'),
    modified: count('modified'),
  };
}
function percent(count: number, whole: number) {
  return whole ? (count / whole).toLocaleString(adminLang(), { style: 'percent', maximumFractionDigits: 1 }) : '—';
}

export function ResourceSnapshot({ data, scenes }: { data: ResourceInventory; scenes?: SceneIndex }) {
  const { t } = useAdminT();
  const { total, noCategory, trash } = sum(data);
  const [brief, setBrief] = useState(false);
  return (
    <section className="report-panel ri-snapshot">
      <div className="report-heading">
        <h2>{t('studio.snapshot')}</h2>
        <Link to="/admin/analytics" search={{ view: 'resources' }} className="report-open">
          {t('desk.details')}
          <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <div className="ri-counters">
        <Link to="/admin/resources" search={{ status: 'all' }}>
          <span>{t('resources.all')}</span>
          <strong>{number(total)}</strong>
        </Link>
        <Link to="/admin/resources" search={{ category: 0 }}>
          <span>{t('curation.uncategorized')}</span>
          <strong>{number(noCategory)}</strong>
        </Link>
        <Link to="/admin/scenes">
          <span>{t('studio.title')}</span>
          <strong>{scenes ? number(scenes.scenes.length) : '—'}</strong>
        </Link>
      </div>
      <div className="ri-actions">
        <AdminButton size="sm" onClick={() => setBrief(true)}>
          <Command size={14} />
          {t('studio.assistant')}
        </AdminButton>
        <a className="report-open" href="/admin/integrations#owner-tools">
          {t('studio.ownerGuide')}
          <ChevronRight size={14} aria-hidden />
        </a>
      </div>
      {brief && <LibraryBrief firstUse={!total && !trash} onClose={() => setBrief(false)} />}
    </section>
  );
}
function SceneReport({ catalog }: { catalog: SceneIndex }) {
  const { t } = useAdminT();
  const [onlyGaps, setOnlyGaps] = useState(false);
  const flagged = catalog.scenes.filter((s) => s.incomplete);
  const rows = onlyGaps ? flagged : catalog.scenes;
  return (
    <section className="report-panel ri-scene">
      <div className="report-heading">
        <h2>{t('studio.title')}</h2>
        {catalog.scenes.length > 0 && (
          <Link to="/admin/scenes" className="report-open">
            {t('console.more')}
            <ArrowRight size={14} aria-hidden />
          </Link>
        )}
      </div>
      {catalog.scenes.length > 0 ? (
        <AdminTabs
          size="sm"
          aria-label={t('studio.scope')}
          value={onlyGaps ? 'repair' : 'all'}
          options={[
            { value: 'all', label: t('studio.all') + ' ' + number(catalog.scenes.length) },
            { value: 'repair', label: t('studio.check') + ' ' + number(flagged.length) },
          ]}
          onValueChange={(v) => setOnlyGaps(v === 'repair')}
        />
      ) : null}
      {rows.length ? (
        <ul className="ri-scene-list">
          {rows.map((s) => (
            <li key={s.id}>
              <Link to="/admin/scenes" search={{ id: s.id }}>
                <span>
                  <strong>{s.name}</strong>
                  <small>
                    {t('profile.worlds.scenes.' + s.place)} ·{' '}
                    {t(s.automatic ? (!s.incomplete && !s.count ? 'studio.waiting' : 'studio.auto') : 'studio.manual')}
                  </small>
                </span>
                {s.incomplete ? (
                  <AdminBadge tone="warning">{t('studio.check')}</AdminBadge>
                ) : (
                  <span className="ri-item-count">{t('studio.matches', { count: s.count })}</span>
                )}
                <ChevronRight size={15} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : onlyGaps ? (
        <div className="report-empty">{t('studio.clear')}</div>
      ) : (
        <Link className="ri-starter" to="/admin/scenes">
          <div aria-hidden>
            {['look-forest', 'look-sea-rail', 'look-night-drift'].map((look) => (
              <img key={look} alt="" loading="lazy" src={'/worlds/low-power/' + look + '-phone.webp'} />
            ))}
          </div>
          <strong>
            {t('studio.chooseSetting')}
            <ArrowRight size={15} aria-hidden />
          </strong>
          <span>{t('studio.setupHint')}</span>
        </Link>
      )}
    </section>
  );
}
function Breakdown({ data }: { data: ResourceInventory }) {
  const { t } = useAdminT();
  const [focus, setFocus] = useState<ResourceType>();
  const { total, noTag, noCategory, trash, published, modified, drafts, scheduled } = sum(data);
  const parts = resourceTypes.map((kind) => ({ kind, row: data.kinds.find((k) => k.kind === kind) }));
  return (
    <section className="report-panel ri-mix">
      <div className="report-heading">
        <h2>{t('studio.composition')}</h2>
        <Link className="report-open" to="/admin/resources" search={{ status: 'all' }}>
          {t('resources.library')}
          <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      <div className="ri-mix-head">
        <div>
          <span>{t('studio.activeCount')}</span>
          <strong>{number(total)}</strong>
        </div>
        <div>
          <span>{t('studio.classified')}</span>
          <strong>{percent(total - noCategory, total)}</strong>
        </div>
        <div>
          <span>{t('studio.tagged')}</span>
          <strong>{percent(total - noTag, total)}</strong>
        </div>
      </div>
      <div className="ri-bar" aria-hidden>
        {parts.map(({ kind, row }) =>
          row?.total ? (
            <i
              key={kind}
              data-kind={kind}
              style={{ flex: row.total }}
              data-muted={(!!focus && focus !== kind) || undefined}
            />
          ) : null,
        )}
      </div>
      <table className="ri-table" aria-label={t('studio.composition')}>
        <thead>
          <tr>
            <th scope="col">{t('resources.type')}</th>
            <th scope="col">{t('studio.resourceCount')}</th>
            <th scope="col">{t('studio.share')}</th>
            <th scope="col">{t('curation.uncategorized')}</th>
            <th scope="col">{t('studio.untagged')}</th>
          </tr>
        </thead>
        <tbody>
          {parts.map(({ kind, row }) => {
            const name = t('resources.' + kind);
            return (
              <tr
                key={kind}
                data-kind={kind}
                onPointerEnter={() => setFocus(kind)}
                onPointerLeave={() => setFocus(undefined)}
                onFocus={() => setFocus(kind)}
                onBlur={() => setFocus(undefined)}
              >
                <th scope="row">
                  <Link to="/admin/resources" search={{ kind }}>
                    <AdminIcon name={icons[kind]} />
                    {name}
                  </Link>
                </th>
                <td>{number(row?.total ?? 0)}</td>
                <td>{percent(row?.total ?? 0, total)}</td>
                <td className="ri-gap">
                  <span aria-hidden>{t('curation.uncategorized')}</span>
                  {row?.uncategorized ? (
                    <Link
                      to="/admin/resources"
                      search={{ kind, category: 0 }}
                      aria-label={name + ' · ' + t('curation.uncategorized') + ' ' + number(row.uncategorized)}
                    >
                      {number(row.uncategorized)}
                      <ChevronRight size={12} aria-hidden />
                    </Link>
                  ) : (
                    0
                  )}
                </td>
                <td className="ri-gap">
                  <span aria-hidden>{t('studio.untagged')}</span>
                  {row?.untagged ? (
                    <Link
                      to="/admin/resources"
                      search={{ kind, untagged: true }}
                      aria-label={name + ' · ' + t('studio.untagged') + ' ' + number(row.untagged)}
                    >
                      {number(row.untagged)}
                      <ChevronRight size={12} aria-hidden />
                    </Link>
                  ) : (
                    0
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="ri-foot">
        <Link to="/admin/resources" search={{ status: 'published' }}>
          {t('resources.published')} <strong>{number(published)}</strong>
        </Link>
        <Link to="/admin/resources" search={{ status: 'draft' }}>
          {t('resources.draft')} <strong>{number(drafts)}</strong>
        </Link>
        <Link to="/admin/resources" search={{ status: 'scheduled' }}>
          {t('resources.scheduled')} <strong>{number(scheduled)}</strong>
        </Link>
        <Link to="/admin/resources" search={{ status: 'modified' }}>
          {t('resources.modified')} <strong>{number(modified)}</strong>
        </Link>
        <Link to="/admin/resources" search={{ status: 'trashed' }}>
          {t('resources.trashed')} <strong>{number(trash)}</strong>
        </Link>
      </div>
    </section>
  );
}
function Branches({ data }: { data: ResourceInventory }) {
  const { t } = useAdminT();
  const categories = useQuery({ ...adminCategoriesQueryOptions, staleTime: 0 });
  const nodes = new Map(categories.data?.map((node) => [node.id, node]));
  const roots = data.categories
    .filter((node) => nodes.get(node.id)?.parent_id === null && node.total > 0)
    .sort((a, b) => b.total - a.total);
  const { total, noCategory, noTag } = sum(data);
  const boundTags = new Set(data.scene_filters.flatMap((row) => row.tag_ids));
  return (
    <section className="report-panel ri-branches">
      <div className="report-heading">
        <h2>{t('studio.byCategory')}</h2>
        <Link to="/admin/categories" className="report-open">
          {t('console.taxonomy')}
          <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
      {categories.isError ? (
        <p role="alert">{t('profile.readError')}</p>
      ) : categories.isPending ? (
        <AdminLoading />
      ) : (
        <div className="ri-roots">
          {!roots.length && <p className="adm-meta">{t('studio.noBranches')}</p>}
          {roots.map((node) => (
            <Link key={node.id} to="/admin/resources" search={{ category: node.id }}>
              <span>{nodes.get(node.id)?.name}</span>
              <i aria-hidden>
                <b style={{ width: (100 * node.total) / Math.max(1, total) + '%' }} />
              </i>
              <strong>{number(node.total)}</strong>
            </Link>
          ))}
        </div>
      )}
      <div className="ri-foot">
        <Link to="/admin/resources" search={{ category: 0 }}>
          {t('curation.uncategorized')} <strong>{number(noCategory)}</strong>
        </Link>
        <Link to="/admin/resources" search={{ untagged: true }}>
          {t('studio.untagged')} <strong>{number(noTag)}</strong>
        </Link>
        <Link to="/admin/tags">
          {t('studio.usedTags')}{' '}
          <strong>
            {number(data.tags.filter((r) => r.total > 0 || r.projects > 0 || boundTags.has(r.id)).length)}
          </strong>
        </Link>
      </div>
    </section>
  );
}

export function ResourceReport() {
  const { t } = useAdminT();
  const inventory = useQuery(inventoryQuery);
  const drafts = inventory.data?.kinds.reduce((count, k) => count + k.uncategorized_drafts, 0) ?? 0;
  const scenes = useQuery(sceneIndexQuery);
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      inventory.refetch(),
      scenes.refetch(),
      client.invalidateQueries({ queryKey: adminCategoriesQueryOptions.queryKey }),
    ]);
  return (
    <div className="ri-report" lang={adminLang()}>
      <div className="report-heading">
        <span className="adm-meta">{t('studio.inventoryScope')}</span>
        {drafts > 0 && (
          <Link className="report-open ri-draft-link" to="/admin/resources" search={{ category: 0, status: 'draft' }}>
            {t('studio.draftQueue')} <strong>{number(drafts)}</strong>
            <ArrowRight size={14} aria-hidden />
          </Link>
        )}
        <AdminButton size="sm" loading={inventory.isFetching || scenes.isFetching} onClick={() => void refresh()}>
          <RefreshCw size={15} />
          {t('studio.refreshList')}
        </AdminButton>
      </div>
      <div className="ri-frame">
        {inventory.isError ? (
          <p role="alert">{t('studio.inventoryError')}</p>
        ) : inventory.isPending ? (
          <AdminLoading />
        ) : (
          <div className="ri-main">
            <Breakdown data={inventory.data} />
            <Branches data={inventory.data} />
          </div>
        )}
        {scenes.isError ? (
          <p role="alert">{t('profile.readError')}</p>
        ) : scenes.isPending ? (
          <AdminLoading />
        ) : (
          <SceneReport catalog={scenes.data} />
        )}
      </div>
    </div>
  );
}
