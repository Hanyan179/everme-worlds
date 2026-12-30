import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronDown,
  SlidersHorizontal,
  CirclePlus,
  ExternalLink,
  FolderPlus,
  ListOrdered,
  Search,
  X,
} from 'lucide-react';
import type { AdminCategoryRow, AdminTagRow, SceneCard, SceneDetail, SceneRule, SceneSpec } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { mediaViews, resourceQuery, resourceTypes } from '@/data/resources';
import { AdminSelect } from './AdminFields';
import {
  AdminBadge,
  AdminButton,
  AdminCheckbox,
  AdminInput,
  AdminRowButton,
  AdminSearchInput,
  AdminTabs,
} from './AdminGlass';
import { ContentTagPicker } from './ContentTagPicker';
import AdminLoading from './AdminLoading';
import AdminPager from './AdminPager';
import { categoryChoices } from '@/lib/categoryTree';
import { CategoryCreate } from './ResourceDirectory';
import { emptyRule, moveSceneKey } from './sceneDraft';
import { toast } from './adminToast';

interface Sources {
  categories: AdminCategoryRow[];
  tags: AdminTagRow[];
}
export function RuleFields({
  rule,
  categories,
  tags,
  change,
}: Sources & { rule: SceneRule; change: (next: SceneRule) => void }) {
  const { t } = useAdminT();
  const [adding, setAdding] = useState(false);
  const patch = (changes: Partial<SceneRule>) => change({ ...rule, ...changes });
  const options = (all: string, values: readonly string[]) => [
    { value: '', label: t(all) },
    ...values.map((value) => ({ value, label: t('resources.' + value) })),
  ];
  const missing = !!rule.category_id && !categories.some((c) => c.id === rule.category_id);
  const list = tags.map((tag) => ({ value: String(tag.id), label: tag.name }));
  return (
    <div className="ps-rule">
      <div className="ps-category">
        <AdminSelect
          showLabel
          label={t('curation.category')}
          value={String(rule.category_id ?? '')}
          options={[
            { value: '', label: t('curation.allCategories') },
            { value: '0', label: t('curation.uncategorized') },
            ...categoryChoices(categories),
          ]}
          aria-invalid={missing || undefined}
          placeholder={missing ? t('studio.categoryMissing') : undefined}
          onChange={(v) => patch({ category_id: v ? Number(v) : null })}
        />
        <AdminButton
          iconOnly
          variant="ghost"
          title={t('taxonomy.categories.add')}
          aria-label={t('taxonomy.categories.add')}
          onClick={() => setAdding(true)}
        >
          <FolderPlus size={16} />
        </AdminButton>
      </div>
      <AdminSelect
        showLabel
        label={t('resources.type')}
        value={rule.kind}
        options={options('curation.allTypes', resourceTypes)}
        onChange={(kind) => patch({ kind })}
      />
      <AdminSelect
        showLabel
        label={t('resources.media')}
        value={rule.media}
        options={options('resources.anyMedia', mediaViews)}
        onChange={(media) => patch({ media })}
      />
      <AdminSelect
        showLabel
        label={t('console.status')}
        value={rule.status}
        options={options('resources.status', ['draft', 'published', 'modified', 'scheduled'])}
        onChange={(status) => patch({ status })}
      />
      <div className="ps-queries">
        <AdminSearchInput
          fullWidth
          value={rule.q}
          label={t('resources.search')}
          maxLength={200}
          placeholder={t('resources.searchShort')}
          onValueChange={(q) => patch({ q })}
        />
        <label className="ps-limit">
          <span>{t('studio.latest')}</span>
          <AdminInput
            type="number"
            aria-label={t('studio.limit')}
            inputMode="numeric"
            min={1}
            max={100}
            value={rule.limit || ''}
            onChange={(e) => patch({ limit: Number(e.target.value) })}
          />
        </label>
      </div>
      <div className="ps-tags">
        <ContentTagPicker
          options={list}
          label={t('resources.allTags')}
          disabled={rule.untagged}
          selected={rule.tag_ids.map(
            (id) =>
              list.find((tag) => tag.value === String(id)) ?? {
                value: String(id),
                label: t('studio.deletedTag', { id }),
              },
          )}
          onChange={(items) =>
            patch({ tag_ids: items.map((i) => Number(i.value)), match_any: items.length > 1 && rule.match_any })
          }
        />
        {rule.tag_ids.length > 1 ? (
          <AdminTabs
            size="sm"
            aria-label={t('resources.allTags')}
            value={rule.match_any ? 'any' : 'all'}
            options={[
              { value: 'all', label: t('resources.matchAll') },
              { value: 'any', label: t('resources.matchAny') },
            ]}
            onValueChange={(mode) => patch({ match_any: mode === 'any' })}
          />
        ) : null}
        <label className="res-inline">
          <AdminCheckbox
            checked={rule.untagged}
            onCheckedChange={(v) => patch({ untagged: !!v, tag_ids: [], match_any: false })}
          />
          {t('studio.untagged')}
        </label>
      </div>
      {!(Number.isInteger(rule.limit) && rule.limit >= 1 && rule.limit <= 100) && (
        <p className="ps-error" role="alert">
          {t('studio.limitHint')}
        </p>
      )}
      {adding && (
        <CategoryCreate
          nodes={categories}
          initial={String(rule.category_id ?? '')}
          onClose={() => setAdding(false)}
          onCreate={(id) => {
            patch({ category_id: Number(id) });
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}

function SearchResources({
  keys,
  change,
  done,
  categories,
  tags,
}: Sources & { keys: string[]; change: (keys: string[]) => void; done: () => void }) {
  const { t } = useAdminT();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('');
  const [category, setCategory] = useState('');
  const [keyword, setKeyword] = useState('');
  const [label, setLabel] = useState('');
  useEffect(() => {
    const id = setTimeout(() => {
      setKeyword(q.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(id);
  }, [q]);
  const params = new URLSearchParams({ page: String(page), page_size: '8' });
  if (keyword) params.set('q', keyword);
  if (kind) params.set('kind', kind);
  if (category) params.set('category', category);
  if (label) params.set('tag', label);
  const result = useQuery(resourceQuery(params));
  const rows = result.data?.items ?? [];
  function add(next: string[]) {
    if (next.length > 100) {
      toast.info(t('studio.limitHint'));
      return;
    }
    change(next);
  }
  return (
    <>
      <div className="ps-row ps-section-title">
        <AdminButton size="sm" variant="ghost" onClick={done}>
          <ChevronLeft size={16} />
          {t('studio.order')}
        </AdminButton>
        <AdminButton size="sm" variant="primary" onClick={done}>
          <Check size={15} />
          {t('studio.done', { count: keys.length })}
        </AdminButton>
      </div>
      <div className="ps-search">
        <AdminSearchInput
          fullWidth
          value={q}
          maxLength={200}
          label={t('resources.search')}
          placeholder={t('resources.searchShort')}
          onValueChange={setQ}
        />
        <AdminSelect
          label={t('resources.type')}
          value={kind}
          options={[
            { value: '', label: t('curation.allTypes') },
            ...resourceTypes.map((value) => ({ value, label: t('resources.' + value) })),
          ]}
          onChange={(v) => {
            setKind(v);
            setPage(1);
          }}
        />
        <AdminSelect
          value={category}
          label={t('curation.category')}
          options={[
            { value: '', label: t('curation.allCategories') },
            { value: '0', label: t('curation.uncategorized') },
            ...categoryChoices(categories),
          ]}
          onChange={(v) => {
            setCategory(v);
            setPage(1);
          }}
        />
        <AdminSelect
          value={label}
          label={t('resources.allTags')}
          options={[
            { value: '', label: t('resources.allTags') },
            ...tags.map((tag) => ({ value: tag.name, label: tag.name })),
          ]}
          onChange={(v) => {
            setLabel(v);
            setPage(1);
          }}
        />
      </div>
      {result.isPending ? (
        <AdminLoading />
      ) : result.isError ? (
        <p role="alert">{t('profile.readError')}</p>
      ) : rows.length ? (
        <>
          <div className="ps-row">
            <span className="adm-meta">{t('studio.matches', { count: result.data.total })}</span>
            <AdminButton
              size="sm"
              variant="ghost"
              onClick={() => add([...new Set([...keys, ...rows.map((row) => row.key)])])}
            >
              <CheckSquare size={15} />
              {t('studio.addPage')}
            </AdminButton>
          </div>
          <ul className="ps-results">
            {rows.map((row) => (
              <li key={row.key}>
                <AdminRowButton
                  type="button"
                  className="ps-pick"
                  aria-pressed={keys.includes(row.key)}
                  onClick={() =>
                    add(keys.includes(row.key) ? keys.filter((key) => key !== row.key) : [...keys, row.key])
                  }
                >
                  {keys.includes(row.key) ? <Check size={17} aria-hidden /> : <CirclePlus size={16} aria-hidden />}
                  <strong>{row.title}</strong>
                  <span>{t('resources.' + row.kind)}</span>
                </AdminRowButton>
              </li>
            ))}
          </ul>
          <AdminPager
            page={result.data.page}
            pages={Math.ceil(result.data.total / result.data.page_size)}
            onChange={setPage}
          />
        </>
      ) : (
        <p className="adm-empty">{t('resources.empty')}</p>
      )}
    </>
  );
}
export function SceneRows({
  keys,
  items,
  onChange,
  active,
  locate,
}: {
  keys: string[];
  items: SceneCard[];
  onChange?: (keys: string[]) => void;
  active?: string;
  locate?: (key: string) => void;
}) {
  const { t } = useAdminT();
  const rows = new Map(items.map((i) => [i.key, i]));
  return (
    <ol className="ps-results">
      {keys.map((key, i) => {
        const row = rows.get(key);
        const title = row?.title ?? key;
        const code = row ? row.kind + '/' + row.id : '';
        const content = (
          <>
            <small className="ps-rank">{String(i + 1).padStart(2, '0')}</small>
            <span className="ps-copy">
              <strong title={title}>{title}</strong>
              <small>
                {row
                  ? [t('resources.' + row.kind), row.category, ...row.tags.slice(0, 2).map((tag) => '#' + tag)]
                      .filter(Boolean)
                      .join(' · ')
                  : t('studio.missing')}
              </small>
            </span>
          </>
        );
        return (
          <li className="ps-row ps-entry" key={key} data-active={(!!active && active === code) || undefined}>
            {locate && row ? (
              <AdminRowButton type="button" className="ps-locate" onClick={() => locate(code)}>
                {content}
              </AdminRowButton>
            ) : (
              <div className="ps-locate">{content}</div>
            )}
            {row && (
              <a
                className="ps-original"
                target="_blank"
                rel="noreferrer"
                aria-label={t('studio.openOriginal', { name: title })}
                title={t('studio.openOriginal', { name: title })}
                href={'/admin/resources?item=' + encodeURIComponent(key)}
              >
                <ExternalLink size={14} />
              </a>
            )}
            {onChange && (
              <div className="ps-move">
                {([-1, 1] as const).map((step) => (
                  <AdminButton
                    key={step}
                    size="sm"
                    iconOnly
                    variant="ghost"
                    disabled={i + step < 0 || i + step >= keys.length}
                    aria-label={t(step === -1 ? 'studio.up' : 'studio.down', { name: title })}
                    title={t(step === -1 ? 'studio.up' : 'studio.down', { name: title })}
                    onClick={() => onChange(moveSceneKey(keys, i, i + step))}
                  >
                    {step === -1 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                  </AdminButton>
                ))}
                <AdminButton
                  size="sm"
                  iconOnly
                  variant="ghost"
                  aria-label={t('studio.remove', { name: title })}
                  title={t('studio.remove', { name: title })}
                  onClick={() => onChange(keys.filter((k) => k !== key))}
                >
                  <X size={15} />
                </AdminButton>
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
export function SceneSelection({
  scene,
  categories,
  tags,
  change,
  data,
  loading,
  problem,
  invalidSource,
}: Sources & {
  scene: SceneSpec;
  change: (next: Partial<SceneSpec>) => void;
  data?: SceneDetail;
  loading: boolean;
  problem?: string;
  invalidSource: boolean;
}) {
  const { t } = useAdminT();
  const [search, setSearch] = useState(false);
  const [lastManual, setLastManual] = useState(scene.keys);
  const [lastRule, setLastRule] = useState(scene.rule);
  const rule = scene.rule;
  const [filtersOpen, setFiltersOpen] = useState(!scene.revision || !!data?.source_missing);
  const filterText = rule
    ? [
        rule.category_id === 0
          ? t('curation.uncategorized')
          : categories.find((node) => node.id === rule.category_id)?.name,
        rule.kind && t('resources.' + rule.kind),
        rule.status && t('resources.' + rule.status),
        rule.media && t('resources.' + rule.media),
        ...rule.tag_ids
          .map((id) => tags.find((tag) => tag.id === id)?.name)
          .filter(Boolean)
          .map((name) => '#' + name),
        rule.untagged ? t('studio.untagged') : '',
        rule.q,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const showRule = filtersOpen || invalidSource;
  const items = data?.items ?? [];
  const keys = rule ? items.map((i) => i.key) : scene.keys;
  if (search && !rule)
    return (
      <SearchResources
        keys={keys}
        categories={categories}
        tags={tags}
        change={(next) => change({ keys: next })}
        done={() => setSearch(false)}
      />
    );
  return (
    <>
      <div className="ps-row ps-section-title">
        <h2>{t('studio.materials')}</h2>
        <AdminTabs
          aria-label={t('studio.mode')}
          value={rule ? 'auto' : 'manual'}
          options={[
            { value: 'manual', label: t('studio.manual') },
            { value: 'auto', label: t('studio.auto') },
          ]}
          onValueChange={(v) => {
            if (v === 'auto' && !rule) {
              setLastManual(keys);
              setFiltersOpen(true);
              change({ keys: [], rule: lastRule ?? emptyRule() });
            }
            if (v === 'manual' && rule) {
              setLastRule(rule);
              change({ keys: lastManual.length ? lastManual : keys, rule: null });
            }
          }}
        />
      </div>
      {rule && (
        <>
          <AdminRowButton
            className="ps-condition"
            type="button"
            aria-label={t('studio.conditions')}
            aria-expanded={showRule}
            disabled={invalidSource}
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <SlidersHorizontal size={15} aria-hidden />
            <span>
              <b>{t('studio.conditions')}</b>
              <small>
                {invalidSource ? t('studio.paused') : filterText || t('resources.all')} ·{' '}
                {t('studio.cap', { count: rule.limit })}
              </small>
            </span>
            <ChevronDown size={15} aria-hidden />
          </AdminRowButton>
          {invalidSource && (
            <p className="ps-error ps-rule-error" role="alert">
              {t('studio.sourceMissing')}
            </p>
          )}
          {showRule && (
            <RuleFields rule={rule} categories={categories} tags={tags} change={(rule) => change({ rule })} />
          )}
        </>
      )}
      <div className="ps-row ps-list-head">
        <div className="ps-line">
          <ListOrdered size={16} />
          <b>{t(rule ? 'studio.matched' : 'studio.order')}</b>
          {loading ? (
            <span className="adm-meta">{t('common.loading')}</span>
          ) : (
            !problem && (
              <AdminBadge>
                {rule && data && data.total > items.length ? items.length + ' / ' + data.total : keys.length}
              </AdminBadge>
            )
          )}
        </div>
        {!rule ? (
          <AdminButton size="sm" disabled={keys.length >= 100} onClick={() => setSearch(true)}>
            <Search size={15} />
            {t('studio.pick')}
          </AdminButton>
        ) : (
          <small className="adm-meta">{t('studio.dynamicNote')}</small>
        )}
      </div>
      {!!data?.missing.length && (
        <p className="ps-error" role="alert">
          {t('studio.gaps', { count: data.missing.length })}
        </p>
      )}
      {problem && (
        <p role="alert" className="ps-error">
          {problem}
        </p>
      )}
      {keys.length ? (
        <SceneRows keys={keys} items={items} onChange={rule ? undefined : (next) => change({ keys: next })} />
      ) : (
        !loading &&
        !invalidSource &&
        !problem && (
          <div className="ps-empty">
            <ListOrdered size={24} aria-hidden />
            <strong>{t(rule ? 'studio.noMatches' : 'studio.noSelection')}</strong>
            <p>{t(rule ? 'studio.noMatchesHint' : 'studio.noSelectionHint')}</p>
          </div>
        )
      )}
    </>
  );
}
