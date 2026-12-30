import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  Download,
  FileInput,
  Copy,
  Eye,
  Layers,
  LockKeyhole,
  Pencil,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import type { SceneDetail, SceneIndex, SceneSpec } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { useAdminT } from '@/i18n/admin-i18n';
import { useConfirm } from '@/hooks/useConfirm';
import { adminCategoriesQueryOptions, adminTagsQueryOptions } from '@/data/adminData';
import { personalSceneQuery, previewScene, sceneIndexQuery, saveScene, removeScene } from '@/data/studio';
import { collectionScene, isCollectionPlace } from '@/lib/worlds';
import { readingCard } from '@/lib/landscapeCollection';
import { sceneNameIn } from '@/lib/evermeWorld';
import { hasCredential } from '@/lib/skillDocument';
import { ids, lookFor } from '@/scenes/catalog';
import { useTabDraft } from './useTabDraft';
import {
  AdminButton,
  AdminBadge,
  AdminInput,
  AdminTabs,
  AdminSearchInput,
  AdminRowButton,
  AdminTextarea,
} from './AdminGlass';
import { PageHead } from './AdminPage';
import AdminLoading from './AdminLoading';
import AdminLoadError from './AdminLoadError';
import { AdminSelect } from './AdminFields';
import UnsavedGuard from './UnsavedGuard';
import { toast } from './adminToast';
import { HandoffButton, SceneBrief } from './OwnerHandoff';
import { SceneRows, SceneSelection } from './SceneSelection';
import { ExportScene, ImportScene } from './SceneTransfer';
import {
  blankScene,
  emptyRule,
  useCreateScene,
  releaseTransfer,
  sceneHref,
  sceneDraftKey,
  takeSceneDraft,
} from './sceneDraft';
import type { PreviewHandle } from './PlacementPreview';
import './PersonalScenes.css';

const PlacementPreview = lazy(() => import('./PlacementPreview'));
type Coords = Pick<SceneSpec, 'place' | 'look'>;
const landscape = ({ place, look }: Coords) =>
  collectionScene(isCollectionPlace(place) ? place : 'valley', lookFor(place, look));
function Cover({ source }: { source: Coords }) {
  const id = landscape(source);
  return (
    <div className="ps-cover">
      <img
        key={id}
        src={'/worlds/low-power/' + id + '.webp'}
        alt=""
        loading="lazy"
        decoding="async"
        onError={(event) => {
          const base = landscape({ place: source.place, look: '' });
          const path = '/worlds/low-power/' + base + '.webp';
          if (id !== base && !event.currentTarget.src.endsWith(path)) event.currentTarget.src = path;
        }}
      />
    </div>
  );
}
const safeScene = (value: SceneSpec | null) =>
  !value || ![value.name, value.summary, value.rule?.q ?? ''].some(hasCredential);
interface Props {
  id?: string;
  create?: string;
}

export default function PersonalScenes(props: Props) {
  const { loading, user, isOwner } = useAuth();
  const { t } = useAdminT();
  if (loading) return <AdminLoading page />;
  if (!isOwner || !user)
    return (
      <div className="adm-page" role="alert">
        {t('projects.ownerOnly')}
      </div>
    );
  return <Studio key={String(user.id)} {...props} owner={String(user.id)} />;
}
function Studio({ id, create, owner }: Props & { owner: string }) {
  const { t } = useAdminT();
  const navigate = useNavigate();
  const catalog = useQuery(sceneIndexQuery);
  const record = useQuery({ ...personalSceneQuery(id ?? ''), enabled: !!id });
  if (catalog.isPending || (!!id && record.isPending)) return <AdminLoading page />;
  if (catalog.isError)
    return <AdminLoadError title={t('studio.title')} busy={catalog.isFetching} retry={() => catalog.refetch()} />;
  if (id && !record.data)
    return (
      <div className="adm-page">
        <PageHead title={t('studio.title')} latin="" />
        <p role="alert">{record.error?.message ?? t('studio.unavailable')}</p>
        <div>
          <AdminButton onClick={() => void navigate({ to: '/admin/scenes' })}>{t('studio.back')}</AdminButton>
        </div>
      </div>
    );
  const key = id ?? create;
  return key ? (
    <SceneEditor
      key={(id ? 'edit:' : 'new:') + key}
      owner={owner}
      id={key}
      current={id ? record.data : undefined}
      catalog={catalog.data}
    />
  ) : (
    <Gallery catalog={catalog.data} refreshing={catalog.isFetching} refresh={() => void catalog.refetch()} />
  );
}

function Gallery({ catalog, refreshing, refresh }: { catalog: SceneIndex; refreshing: boolean; refresh: () => void }) {
  const { t, i18n } = useAdminT();
  const navigate = useNavigate();
  const compose = useCreateScene();
  const [brief, setBrief] = useState(false);
  const [term, setTerm] = useState('');
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState('');
  const [mode, setMode] = useState<'all' | 'auto' | 'manual'>('all');
  const { scenes } = catalog;
  const list = scenes.filter(
    (scene) =>
      (mode === 'all' || (scene.automatic ? 'auto' : 'manual') === mode) &&
      [scene.name, scene.summary, sceneNameIn(landscape(scene), i18n.language)]
        .join(' ')
        .toLowerCase()
        .includes(term.trim().toLowerCase()),
  );
  const [showPlaces, setShowPlaces] = useState(false);
  const choosing = !scenes.length || showPlaces;
  const [placeView, setPlaceView] = useState<'places' | 'looks'>('places');
  const locations = catalog.places.filter(isCollectionPlace);
  const plates =
    placeView === 'places'
      ? locations.map((place) => ({ place, look: '' }))
      : ids
          .filter((key) => Object.hasOwn(catalog.looks, key))
          .map((look) => ({ look, place: catalog.looks[look].place }));
  return (
    <div className="adm-page ps">
      <PageHead
        title={t('studio.title')}
        latin=""
        meta={
          <span className="ps-line">
            <LockKeyhole size={13} />
            {t('studio.galleryMeta', { count: scenes.length })}
          </span>
        }
        actions={
          <>
            <HandoffButton onClick={() => setBrief(true)} />
            <AdminButton onClick={() => setImporting(true)}>
              <FileInput size={15} aria-hidden />
              {t('studio.external.import')}
            </AdminButton>
            {scenes.length > 0 ? (
              <AdminButton variant="primary" onClick={() => setShowPlaces(!showPlaces)}>
                {showPlaces ? <ArrowLeft size={16} /> : <Plus size={16} />}
                {t(showPlaces ? 'studio.back' : 'studio.create')}
              </AdminButton>
            ) : (
              <AdminButton variant="primary" onClick={() => compose({ rule: emptyRule() })}>
                <SlidersHorizontal size={16} />
                {t('studio.createAuto')}
              </AdminButton>
            )}
          </>
        }
      />
      <div className="ps-row ps-views">
        {choosing ? (
          <>
            <h2>{t('studio.chooseSetting')}</h2>
            <AdminTabs
              aria-label={t('studio.setting')}
              value={placeView}
              options={[
                { value: 'places', label: t('studio.place') },
                { value: 'looks', label: t('studio.look') },
              ]}
              onValueChange={setPlaceView}
            />
          </>
        ) : (
          <>
            <AdminTabs
              size="sm"
              aria-label={t('studio.mode')}
              value={mode}
              onValueChange={setMode}
              options={(['all', 'manual', 'auto'] as const).map((value) => ({ value, label: t('studio.' + value) }))}
            />
            <div className="ps-find">
              <AdminSearchInput
                fullWidth
                value={term}
                onValueChange={setTerm}
                label={t('studio.search')}
                placeholder={t('studio.search')}
              />
              <AdminButton
                iconOnly
                size="sm"
                variant="ghost"
                loading={refreshing}
                aria-label={t('studio.refreshScenes')}
                title={t('studio.refreshScenes')}
                onClick={refresh}
              >
                <RefreshCw size={15} />
              </AdminButton>
            </div>
          </>
        )}
      </div>
      {choosing ? (
        <div className="ps-grid">
          {plates.map((view) => (
            <AdminRowButton
              type="button"
              key={view.place + view.look}
              className="ps-tile ps-location adm-sheet"
              onClick={() => compose(view)}
            >
              <Cover source={view} />
              <div className="ps-info ps-row">
                <span>
                  <strong>{sceneNameIn(landscape(view), i18n.language)}</strong>
                  <small>{t('profile.worlds.scenes.' + view.place)}</small>
                </span>
                <ArrowRight size={17} />
              </div>
            </AdminRowButton>
          ))}
        </div>
      ) : list.length ? (
        <div className="ps-grid">
          {list.map((scene) => (
            <article className="ps-tile adm-sheet" key={scene.id}>
              <a className="ps-open" href={sceneHref(scene)} aria-label={t('studio.enterNamed', { name: scene.name })}>
                <Cover source={scene} />
              </a>
              <div className="ps-info">
                <div className="ps-row">
                  <h2 title={scene.name}>{scene.name}</h2>
                  <AdminBadge tone={scene.incomplete ? 'warning' : scene.automatic ? 'signal' : 'neutral'}>
                    {t(
                      scene.incomplete
                        ? 'studio.check'
                        : scene.automatic
                          ? scene.count
                            ? 'studio.auto'
                            : 'studio.waiting'
                          : 'studio.manual',
                    )}
                  </AdminBadge>
                </div>
                <small>
                  {sceneNameIn(landscape(scene), i18n.language)} · {t('studio.matches', { count: scene.count })}
                </small>
                {scene.summary && <p>{scene.summary}</p>}
              </div>
              <div className="ps-row ps-tile-footer">
                <AdminButton
                  variant="ghost"
                  size="sm"
                  onClick={() => void navigate({ to: '/admin/scenes', search: { id: scene.id } })}
                >
                  <Pencil size={14} />
                  {t('taxonomy.edit')}
                </AdminButton>
                <AdminButton
                  size="sm"
                  variant="ghost"
                  aria-label={t('studio.external.exportNamed', { name: scene.name })}
                  onClick={() => setExporting(scene.id)}
                >
                  <Download size={14} aria-hidden />
                  {t('studio.external.template')}
                </AdminButton>
                <a className="ps-visit" href={sceneHref(scene)}>
                  {t('studio.enter')}
                  <ArrowUpRight size={15} />
                </a>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="adm-empty">{t('studio.noResults')}</p>
      )}
      {brief && <SceneBrief onClose={() => setBrief(false)} />}
      {importing && <ImportScene catalog={catalog} onClose={() => setImporting(false)} />}
      {exporting && <ExportScene id={exporting} onClose={() => setExporting('')} />}
    </div>
  );
}

function SceneEditor({
  id,
  current,
  catalog,
  owner,
}: {
  id: string;
  current?: SceneDetail;
  catalog: SceneIndex;
  owner: string;
}) {
  const { t, i18n } = useAdminT();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { confirm, confirmDialog } = useConfirm();
  const compose = useCreateScene();
  const categories = useQuery({ ...adminCategoriesQueryOptions, staleTime: 0 });
  const tags = useQuery({ ...adminTagsQueryOptions, staleTime: 0 });
  const [staged, setStaged, blocked] = useTabDraft<SceneSpec | null>(
    sceneDraftKey(id),
    takeSceneDraft(owner, id),
    safeScene,
  );
  useEffect(() => {
    releaseTransfer(owner, id);
  }, [owner, id]);
  const base = current?.scene ?? blankScene(id);
  const draft = staged?.id === id ? staged : null;
  const scene = draft ?? base;
  const dirty = !!draft && JSON.stringify(base) !== JSON.stringify(draft);
  const [review, setReview] = useState<SceneDetail>();
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState('');
  const [brief, setBrief] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [section, setSection] = useState<'settings' | 'contents'>(
    current?.source_missing || current?.missing.length ? 'contents' : 'settings',
  );
  const [retry, setRetry] = useState(0);
  const [latest, setLatest] = useState<{ key: string; data?: SceneDetail; error?: string }>();
  const bypassRef = useRef(false);
  const [lastManualItems, setLastManualItems] = useState(current?.items ?? []);
  const key = JSON.stringify(scene);
  const stale = scene.revision !== base.revision;
  const safe = safeScene(scene);
  const validLimit =
    !scene.rule || (Number.isInteger(scene.rule.limit) && scene.rule.limit > 0 && scene.rule.limit <= 100);
  const invalidSource =
    !!scene.rule &&
    ((!draft && !!current?.source_missing) ||
      (!!scene.rule.category_id &&
        !!categories.data &&
        !categories.data.some((node) => node.id === scene.rule?.category_id)) ||
      (!!tags.data && scene.rule.tag_ids.some((id) => !tags.data.some((tag) => tag.id === id))));
  const shouldRead = !!draft && safe && validLimit && !stale && !invalidSource;
  const loading = shouldRead && latest?.key !== key;
  const problem = !safe
    ? t('studio.sensitive')
    : stale
      ? t('studio.conflict')
      : latest?.key === key
        ? latest.error
        : undefined;
  const result = !draft ? current : latest?.key === key ? latest.data : undefined;
  const fallbackName = t('studio.untitled');
  useEffect(() => {
    if (!shouldRead || review) return;
    const stop = new AbortController();
    const timer = setTimeout(() => {
      const spec = JSON.parse(key) as SceneSpec;
      void previewScene({ ...spec, name: spec.name.trim() || fallbackName }, stop.signal)
        .then((data) => {
          if (stop.signal.aborted) return;
          setLatest({ key, data });
          if (!spec.rule) setLastManualItems(data.items);
        })
        .catch((e) => {
          if (!stop.signal.aborted) setLatest({ key, error: e instanceof Error ? e.message : t('studio.failed') });
        });
    }, 260);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [key, shouldRead, retry, review, fallbackName, t]);
  const change = (next: Partial<SceneSpec>) => {
    setStaged({ ...scene, ...next });
    setReview(undefined);
    setWarning('');
  };
  const returnToList = () => void navigate({ to: '/admin/scenes', search: {} });
  function discard() {
    setStaged(null);
    setReview(undefined);
    setWarning('');
    setLatest(undefined);
    if (!current) {
      bypassRef.current = true;
      returnToList();
    }
  }
  async function refresh() {
    setWarning('');
    await Promise.all([
      client.invalidateQueries({ queryKey: sceneIndexQuery.queryKey }),
      client.invalidateQueries({ queryKey: personalSceneQuery(id).queryKey }),
      categories.refetch(),
      tags.refetch(),
    ]);
    setLatest(undefined);
    setRetry((v) => v + 1);
  }
  async function enterReview() {
    if (!scene.name.trim() || !validLimit || busy || !safe || invalidSource) return;
    setBusy(true);
    setWarning('');
    try {
      setReview(await previewScene(scene));
    } catch (e) {
      setWarning(e instanceof Error ? e.message : t('studio.failed'));
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!review || busy || invalidSource) return;
    setBusy(true);
    try {
      const saved = await saveScene(review);
      const query = personalSceneQuery(id);
      const check = await client.fetchQuery(query);
      if (check.scene.revision !== saved.scene.revision || JSON.stringify(check.scene) !== JSON.stringify(saved.scene))
        throw Error(t('studio.conflict'));
      setStaged(null);
      setReview(undefined);
      setWarning('');
      void client.invalidateQueries({ queryKey: sceneIndexQuery.queryKey });
      void client.invalidateQueries({ queryKey: ['admin', 'resources'] });
      toast.success(t('studio.saved'));
      if (!current) {
        bypassRef.current = true;
        await navigate({ to: '/admin/scenes', search: { id }, replace: true });
      }
    } catch (e) {
      setWarning(e instanceof Error ? e.message : t('studio.failed'));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (
      !current ||
      busy ||
      !(await confirm({
        title: t('studio.deleteTitle', { name: base.name }),
        description: t('studio.deleteHint'),
        danger: true,
        confirmLabel: t('studio.delete'),
        cancelLabel: t('taxonomy.cancel'),
      }))
    )
      return;
    setBusy(true);
    try {
      await removeScene(base);
      setStaged(null);
      void client.invalidateQueries({ queryKey: sceneIndexQuery.queryKey });
      void client.invalidateQueries({ queryKey: ['admin', 'resources'] });
      bypassRef.current = true;
      returnToList();
      toast.success(t('studio.deleted'));
    } catch (e) {
      setWarning(e instanceof Error ? e.message : t('studio.failed'));
    } finally {
      setBusy(false);
    }
  }
  const pending = categories.isPending || tags.isPending;
  const failed = categories.isError || tags.isError;
  const editorLink = current && !dirty ? sceneHref(base) : undefined;
  const place = scene.place;
  const visuals = ids.filter((look) => catalog.looks[look]?.place === place && lookFor(place, look));
  const title = review ? t('studio.review') : current ? base.name : t('studio.create');
  const view =
    result ??
    (!scene.rule
      ? {
          ...base,
          scene,
          items: lastManualItems,
          missing: [],
          source_missing: false,
          total: lastManualItems.length,
          applied: false,
        }
      : undefined);
  return (
    <div className="adm-page ps">
      <UnsavedGuard includeSearch dirty={() => !bypassRef.current && (dirty || busy)} />
      <PageHead
        title={title}
        latin=""
        meta={
          <span className="ps-line">
            <LockKeyhole size={13} />
            {t('studio.onlyMe')}
            {current ? ' · ' + t('studio.version', { count: base.revision }) : ''}
            {(invalidSource || !!result?.missing.length) && <AdminBadge tone="warning">{t('studio.check')}</AdminBadge>}
          </span>
        }
        actions={
          <>
            <AdminButton
              variant="ghost"
              disabled={busy}
              aria-label={t(review ? 'studio.backToEdit' : 'studio.back')}
              onClick={
                review
                  ? () => {
                      setReview(undefined);
                      setWarning('');
                    }
                  : returnToList
              }
            >
              <ArrowLeft size={15} />
              <span className="ps-return-label">{t(review ? 'studio.backToEdit' : 'studio.back')}</span>
            </AdminButton>
            {editorLink && !review && (
              <a className="ps-visit" href={editorLink}>
                {t('studio.enter')}
                <ArrowUpRight size={15} />
              </a>
            )}
            {!review && <HandoffButton disabled={busy} onClick={() => setBrief(true)} />}
          </>
        }
      />
      {pending ? (
        <AdminLoading />
      ) : failed ? (
        <div className="ps-row" role="alert">
          <p>{t('profile.readError')}</p>
          <AdminButton onClick={() => void refresh()}>{t('common.retryAuto')}</AdminButton>
        </div>
      ) : review ? (
        <Review review={review} />
      ) : (
        <div className="ps-work" data-section={section}>
          <div className="ps-section-tabs">
            <AdminTabs
              aria-label={t('studio.editSection')}
              size="sm"
              options={[
                { value: 'settings', label: t('studio.details') },
                {
                  value: 'contents',
                  label: t('studio.materials') + ' · ' + (result?.items.length ?? scene.keys.length),
                },
              ]}
              value={section}
              onValueChange={setSection}
            />
          </div>
          <section className="adm-sheet ps-details">
            <Cover source={scene} />
            <fieldset disabled={busy} className="ps-form">
              <label className="ps-field">
                <span>{t('studio.name')}</span>
                <AdminInput
                  maxLength={80}
                  value={scene.name}
                  placeholder={t('studio.example')}
                  onChange={(e) => change({ name: e.target.value })}
                />
              </label>
              <AdminSelect
                label={t('studio.place')}
                showLabel
                value={place}
                disabled={busy}
                options={catalog.places
                  .filter(isCollectionPlace)
                  .map((value) => ({ value, label: t('profile.worlds.scenes.' + value) }))}
                onChange={(value) => {
                  if (isCollectionPlace(value)) change({ place: value, look: '' });
                }}
              />
              {isCollectionPlace(place) && (
                <AdminSelect
                  label={t('studio.look')}
                  showLabel
                  value={scene.look}
                  disabled={busy || !visuals.length}
                  options={['', ...visuals].map((value) => ({
                    value,
                    label: sceneNameIn(collectionScene(place, lookFor(place, value)), i18n.language),
                  }))}
                  onChange={(look) => change({ look })}
                />
              )}
              <label className="ps-field">
                <span>{t('studio.summary')}</span>
                <AdminTextarea
                  value={scene.summary}
                  rows={2}
                  maxLength={280}
                  onChange={(e) => change({ summary: e.target.value.replace(/[\r\n]+/g, ' ') })}
                />
              </label>
              {current && (
                <AdminButton
                  variant="ghost"
                  size="sm"
                  disabled={dirty || busy}
                  title={dirty ? t('studio.copyHintUnsaved') : t('studio.external.export')}
                  onClick={() => setExportOpen(true)}
                >
                  <Download size={15} aria-hidden />
                  {t('studio.external.export')}
                </AdminButton>
              )}
            </fieldset>
          </section>
          <fieldset className="adm-sheet ps-sources" disabled={busy}>
            <SceneSelection
              categories={categories.data}
              tags={tags.data}
              data={view}
              loading={loading}
              scene={scene}
              change={change}
              problem={problem}
              invalidSource={invalidSource}
            />
          </fieldset>
        </div>
      )}
      {warning && (
        <p className="ps-error" role="alert">
          {warning}
        </p>
      )}
      <footer className="adm-sheet ps-row ps-tools">
        <div className="ps-line">
          {current && !review && (
            <AdminButton
              size="sm"
              iconOnly
              variant="ghost"
              disabled={busy || dirty}
              aria-label={t('studio.delete')}
              title={t('studio.delete')}
              onClick={() => void remove()}
            >
              <Trash2 size={15} />
            </AdminButton>
          )}
          {current && !review && (
            <AdminButton
              size="sm"
              variant="ghost"
              aria-label={t('studio.duplicate')}
              title={t('studio.duplicate')}
              disabled={busy || !safe}
              onClick={() => {
                const { name, summary, place, look, keys, rule } = scene;
                // A stale editor can fork its exact work into a new, unsaved scene.
                bypassRef.current = true;
                compose({ name: t('studio.copyName', { name }).slice(0, 80), summary, place, look, keys, rule });
              }}
            >
              <Copy size={14} />
              <span className="rd-caption">{t('studio.duplicate')}</span>
            </AdminButton>
          )}
          <output className="adm-meta">
            {blocked
              ? t('skillLibrary.memoryOnly')
              : dirty
                ? t('studio.unsaved')
                : invalidSource
                  ? t('studio.paused')
                  : current
                    ? t('studio.saved')
                    : t('studio.new')}
          </output>
        </div>
        <div className="ps-line">
          {(warning || !!problem || (current && !dirty)) && (
            <AdminButton
              size="sm"
              variant="ghost"
              aria-label={t('studio.refresh')}
              title={t('studio.refresh')}
              disabled={busy}
              onClick={() => {
                setReview(undefined);
                void refresh();
              }}
            >
              <RefreshCw size={14} />
              <span className="rd-caption">{t('studio.refresh')}</span>
            </AdminButton>
          )}
          {!review && (dirty || !current) && (
            <AdminButton
              variant="ghost"
              disabled={busy}
              onClick={async () => {
                if (
                  !dirty ||
                  (await confirm({
                    title: t('studio.discard'),
                    description: t('studio.discardHint'),
                    confirmLabel: t('studio.discardAction'),
                    cancelLabel: t('taxonomy.cancel'),
                  }))
                )
                  discard();
              }}
            >
              {t(current ? 'common.revert' : 'taxonomy.cancel')}
            </AdminButton>
          )}
          {review && (!current || dirty) ? (
            <AdminButton variant="primary" loading={busy} disabled={stale || invalidSource} onClick={() => void save()}>
              <Check size={16} />
              {t('studio.confirmSave')}
            </AdminButton>
          ) : !review ? (
            <AdminButton
              variant="primary"
              disabled={pending || failed || !scene.name.trim() || !safe || stale || !validLimit || invalidSource}
              loading={busy}
              onClick={() => void enterReview()}
            >
              <Eye size={16} />
              {t('studio.review')}
            </AdminButton>
          ) : (
            <AdminButton onClick={() => setReview(undefined)}>{t('studio.backToEdit')}</AdminButton>
          )}
        </div>
      </footer>
      {brief && <SceneBrief sceneId={current?.scene.id} onClose={() => setBrief(false)} />}
      {exportOpen && current && <ExportScene id={current.scene.id} onClose={() => setExportOpen(false)} />}
      {confirmDialog}
    </div>
  );
}

function Review({ review }: { review: SceneDetail }) {
  const { t } = useAdminT();
  const [active, setActive] = useState('');
  const previewRef = useRef<PreviewHandle>(null);
  const { scene, items, missing, total } = review;
  const order = useMemo(() => items.map((item, i) => ({ ...readingCard(item), rank: i + 1 })), [items]);
  if (!isCollectionPlace(scene.place)) return null;
  return (
    <div className="ps-review">
      <section className="adm-sheet ps-stage">
        <Suspense fallback={<AdminLoading />}>
          <PlacementPreview
            ref={previewRef}
            place={scene.place}
            edition="private"
            fixedLook={lookFor(scene.place, scene.look) ?? null}
            order={order}
            skipped={missing.length}
            dirty
            onHighlight={setActive}
          />
        </Suspense>
      </section>
      <section className="adm-sheet ps-sources">
        <div className="ps-line">
          <Layers size={17} />
          <h2>{scene.name}</h2>
        </div>
        {scene.summary && <p className="adm-meta">{scene.summary}</p>}
        <div className="ps-line">
          <AdminBadge>{t(scene.rule ? 'studio.auto' : 'studio.manual')}</AdminBadge>
          <span className="adm-meta">
            {t('studio.matches', { count: items.length })}
            {total > items.length ? ' / ' + total : ''}
          </span>
        </div>
        {!!missing.length && <p className="ps-error">{t('studio.gaps', { count: missing.length })}</p>}
        {items.length ? (
          <SceneRows
            keys={items.map((row) => row.key)}
            items={items}
            locate={(key) => previewRef.current?.locate(key)}
            active={active}
          />
        ) : (
          <p className="adm-meta">{t(scene.rule ? 'studio.noMatchesHint' : 'studio.noSelectionHint')}</p>
        )}
      </section>
    </div>
  );
}
