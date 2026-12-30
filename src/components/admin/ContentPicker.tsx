import { AdminRowButton } from './AdminGlass';
import { type ReactNode, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type {
  ContentOption,
  ResourcePage,
  Selection,
  WorldCard,
  WorldContentRef,
  WorldContentOptions,
} from '@everme/api-types';
import { mediaViews } from '@/data/resources';
import { TagFilterField, type TagFilter } from './ContentTagPicker';
import { adminCategoriesQueryOptions, adminTagsQueryOptions } from '@/data/adminData';
import { useAdminT } from '@/i18n/admin-i18n';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { categoryTree } from '@/lib/categoryTree';
import { AdminSelect } from './AdminFields';
import { AdminButton, AdminCheckbox, AdminSearchInput } from './AdminGlass';

export type PickerScope = 'product' | 'perspectives';
// eslint-disable-next-line react/only-export-components -- Stable helper shared by the existing content editors.
export const selectionKey = (item: { kind: string; id: string | number }) => `${item.kind}/${item.id}`;
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', headers: authHeaders(), ...options });
  if (!res.ok) throw new Error(String(res.status));
  return res.json() as Promise<T>;
}
// eslint-disable-next-line react/only-export-components -- Shared query hook used by the existing content editors.
export function useSelectedContent(scope: PickerScope, items: Selection[]) {
  return useQuery({
    queryKey: ['admin', 'content-options', 'selected', scope, items],
    queryFn: () =>
      request<ContentOption[]>('/api/admin/pages/content-options/resolve', {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ scope, items }),
      }),
    enabled: items.length > 0,
    gcTime: 0,
  });
}

interface Choice {
  kind: string;
  id: number | string;
  title: string;
  category: string | null;
  status: string;
  source: WorldCard | ContentOption;
}
type SourceFilter = TagFilter & { kind: string; media: string };
type PickerProps = {
  defaults?: SourceFilter;
  sourceActions?: (filter: SourceFilter, reset: () => void) => ReactNode;
  max: number;
  single?: boolean;
  omitProfile?: boolean;
} & (
  | { scope: PickerScope; excluded: Selection[]; onAdd: (items: ContentOption[]) => void }
  | { scope: 'worlds'; privateSelection?: boolean; excluded: WorldContentRef[]; onAdd: (items: WorldCard[]) => void }
);
export default function ContentPicker(props: PickerProps) {
  const { scope, excluded, max, single = false } = props;
  const onAdd = (rows: Choice[]) => {
    if (props.scope === 'worlds') props.onAdd(rows.map((row) => row.source as WorldCard));
    else props.onAdd(rows.map((row) => row.source as ContentOption));
  };
  const { t } = useAdminT();
  const [term, setTerm] = useState(''),
    [kind, setKind] = useState(props.defaults?.kind ?? ''),
    [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const [checked, setChecked] = useState<Choice[]>([]);
  const [media, setMedia] = useState(props.defaults?.media ?? '');
  const [filter, setFilter] = useState<TagFilter>({
    tags: props.defaults?.tags ?? [],
    tag_mode: props.defaults?.tag_mode ?? 'all',
  });
  const tagData = useQuery(adminTagsQueryOptions);
  const categories = useQuery({ ...adminCategoriesQueryOptions, enabled: scope !== 'worlds' });
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(term.trim()), 220);
    return () => window.clearTimeout(timeout);
  }, [term]);
  const params = new URLSearchParams({ scope, page: String(page) });
  if (filter.tags.length) {
    params.set('tags', JSON.stringify(filter.tags));
    params.set('tag_mode', filter.tag_mode);
  }
  if (search) params.set('q', search);
  if (media) params.set('media', media);
  if (kind) params.set('kind', kind);
  if (category) params.set('category', category);
  const personal = props.scope === 'worlds' && props.privateSelection === true;
  const query = useQuery({
    queryKey: ['admin', 'content-options', personal ? 'private' : 'normal', params.toString()],
    queryFn: async ({ signal }) => {
      if (scope === 'worlds') {
        const data = await request<WorldContentOptions>(
          (personal ? '/api/admin/pages/place-options?' : '/api/admin/pages/world-content-options?') +
            params.toString(),
          {
            signal,
          },
        );
        return {
          total: data.total,
          items: data.items.map((item) => ({
            ...item.reference,
            title: item.title,
            status: personal ? 'personal' : 'published',
            category: null,
            source: item,
          })),
        };
      }
      const data = await request<ResourcePage>('/api/admin/resources?' + params.toString(), { signal });
      return {
        total: data.total,
        items: data.items.map(({ kind, id, title, category, status }) => {
          const source: ContentOption = {
            kind: kind === 'document' ? 'document' : 'thought',
            id: Number(id),
            title,
            category,
            status,
          };
          return { ...source, source };
        }),
      };
    },
    gcTime: 0,
  });
  const unavailable = new Set(excluded.map(selectionKey));
  const pending = checked.filter((item) => !unavailable.has(selectionKey(item))).slice(0, max);
  const marks = new Set(pending.map(selectionKey));
  const items = (query.data?.items ?? []).filter((item) => !(props.omitProfile && item.kind === 'page'));
  const available = items.filter((item) => !unavailable.has(selectionKey(item)));
  const allPage = available.length > 0 && available.every((item) => marks.has(selectionKey(item)));

  const partialPage = !allPage && available.some((item) => marks.has(selectionKey(item)));
  const limited = pending.length >= max;
  const selectedHere = available.filter((item) => marks.has(selectionKey(item))).length;
  function toggle(itemsToChange: Choice[], remove: boolean) {
    const keys = new Set(itemsToChange.map(selectionKey));
    setChecked(
      remove
        ? pending.filter((item) => !keys.has(selectionKey(item)))
        : [...pending, ...itemsToChange.filter((item) => !marks.has(selectionKey(item)))].slice(0, max),
    );
  }
  const total = query.data?.total ?? 0;
  return (
    <div className="selection-browser">
      <div className="selection-filters">
        <div className="adm-field">
          <span className="adm-caps">{t('curation.search')}</span>
          <AdminSearchInput
            fullWidth
            label={t('curation.search')}
            value={term}
            maxLength={200}
            onValueChange={(next) => {
              setTerm(next);
              setPage(1);
            }}
          />
        </div>
        {scope !== 'product' && (
          <div className="adm-field">
            <AdminSelect
              showLabel
              label={t('profile.type')}
              value={kind}
              onChange={(v) => {
                setKind(v);
                setPage(1);
              }}
              options={[
                { value: '', label: t('curation.allTypes') },
                ...(scope === 'worlds'
                  ? [...(props.omitProfile ? [] : ['page']), 'document', 'thought', 'product', 'resource']
                  : ['document', 'thought']
                ).map((v) => ({ value: v, label: t('profile.kinds.' + v) })),
              ]}
            />
          </div>
        )}
        {scope === 'worlds' && (
          <AdminSelect
            showLabel
            label={t('resources.media')}
            value={media}
            options={[
              { value: '', label: t('resources.anyMedia') },
              ...mediaViews.map((value) => ({ value, label: t('resources.' + value) })),
            ]}
            onChange={(value) => {
              setMedia(value);
              setPage(1);
            }}
          />
        )}
        {scope !== 'worlds' && (
          <div className="adm-field">
            <AdminSelect
              showLabel
              label={t('curation.category')}
              value={category}
              onChange={(v) => {
                setCategory(v);
                setPage(1);
              }}
              options={[
                { value: '', label: t('curation.allCategories') },
                { value: '0', label: t('curation.uncategorized') },
                ...categoryTree(categories.data ?? []).map(({ node, path }) => ({
                  value: String(node.id),
                  label: path.map((x) => x.name).join(' / '),
                })),
              ]}
            />
          </div>
        )}
      </div>
      <TagFilterField
        options={tagData.data ?? []}
        value={filter}
        onChange={(next) => {
          setFilter(next);
          setPage(1);
        }}
      />
      {props.sourceActions?.({ ...filter, kind, media }, () => {
        setMedia('');
        setKind('');
        setTerm('');
        setSearch('');
        setPage(1);
        setFilter({ tags: [], tag_mode: 'all' });
      })}
      {query.isError || categories.isError || tagData.isError ? <p role="alert">{t('profile.readError')}</p> : null}
      {query.isPending ? (
        <output>{t('common.loading')}</output>
      ) : (
        <>
          <div className="selection-actions">
            {!single && available.length > 0 && (
              <label className="selection-check">
                <AdminCheckbox
                  checked={allPage}
                  indeterminate={partialPage}
                  disabled={limited && !selectedHere}
                  onCheckedChange={() => toggle(available, allPage || limited)}
                />
                {t(limited && partialPage ? 'curation.clearPage' : 'curation.selectPage')}
              </label>
            )}
            {!single && pending.length > 0 && (
              <>
                <output className="adm-meta">{t('curation.capacity', { count: pending.length, max })}</output>
                <AdminButton size="sm" variant="ghost" onClick={() => setChecked([])}>
                  {t('resources.clear')}
                </AdminButton>
              </>
            )}
            {!single && (
              <AdminButton
                variant="primary"
                disabled={!pending.length}
                onClick={() => {
                  onAdd(pending);
                  setChecked([]);
                }}
              >
                {t('curation.addSelected', { count: pending.length })}
              </AdminButton>
            )}
          </div>
          <ul className="selection-list">
            {items.map((item) => {
              const key = selectionKey(item);
              const used = unavailable.has(key);
              const label = (
                <span>
                  <b>{scope === 'worlds' && item.kind === 'page' ? t('profile.worlds.profile') : item.title}</b>
                  <small>
                    {t('profile.kinds.' + item.kind)}
                    {scope !== 'worlds' && ` · ${item.category ?? t('curation.uncategorized')}`}
                    {scope === 'product' && item.status !== 'published' ? ' · ' + t('curation.privateDoc') : ''}
                  </small>
                </span>
              );
              return (
                <li key={key}>
                  {single ? (
                    <AdminRowButton
                      type="button"
                      className="selection-choice"
                      disabled={used}
                      onClick={() => onAdd([item])}
                    >
                      {label}
                    </AdminRowButton>
                  ) : (
                    <label className="selection-choice">
                      <AdminCheckbox
                        size="sm"
                        checked={used || marks.has(key)}
                        disabled={used || (!marks.has(key) && pending.length >= max)}
                        onCheckedChange={() => toggle([item], marks.has(key))}
                      />
                      {label}
                      {used && <small>{t('curation.alreadyAdded')}</small>}
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          {items.length === 0 && !query.isError && <p className="adm-empty">{t('curation.noResults')}</p>}
          <div className="selection-footer">
            <span className="adm-meta">
              {t('curation.page', { page, total, pages: Math.max(1, Math.ceil(total / 20)) })}
            </span>
            {total > 20 && (
              <>
                <AdminButton disabled={page === 1} onClick={() => setPage(page - 1)}>
                  {t('curation.previous')}
                </AdminButton>
                <AdminButton disabled={page * 20 >= total} onClick={() => setPage(page + 1)}>
                  {t('curation.next')}
                </AdminButton>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
