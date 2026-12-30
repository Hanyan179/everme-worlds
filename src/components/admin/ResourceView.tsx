import { lazy, Suspense, useRef, useState, useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Action, LibraryItem, ResourceDetail, ResourceItem, ResourceKind } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { useConfirm } from '@/hooks/useConfirm';
import { ResourceCategoryField } from './ResourceCategoryField';
import { ContentTagPicker } from './ContentTagPicker';
import { adminPostDetailQueryOptions, adminTagsQueryOptions } from '@/data/adminData';
import { uploadManuscriptImage } from '@/data/manuscriptImages';
import { resourceDetail, saveResource, versionOf, changeResources } from '@/data/resources';
import { AdminButton, AdminBadge, AdminInput, AdminTextarea } from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { PageHead, SectionHead } from './AdminPage';
import { ManuscriptImage } from './ManuscriptImage';
import AdminLoading from './AdminLoading';
import { toast } from './adminToast';
import { useAutoSave } from './useAutoSave';
import { RecordingEditor, RecordingPreview } from './RecordingResource';
import { UploadOrigin } from './UploadOrigin';
import { formatWhen } from './adminFormat';
import { thoughtCard } from '@/lib/thoughtRef';
import { isCollectionPlace } from '@/lib/worlds';
const PostPreview = lazy(() => import('./PostPreview').then((m) => ({ default: m.PostPreview })));
const ThoughtsManager = lazy(() => import('./ThoughtsManager'));
type Back = (changed?: boolean) => void;

export default function ResourceView({
  resourceKey,
  create,
  editing,
  back,
}: {
  resourceKey?: string;
  create?: string;
  editing: boolean;
  back: Back;
}) {
  const { t } = useAdminT();
  const query = useQuery({
    ...resourceDetail(resourceKey ?? ''),
    enabled: !!resourceKey,
    refetchInterval: (query) => {
      if (editing || !resourceKey?.startsWith('recording:')) return false;
      const phase = query.state.data?.recording?.analysis?.state;
      return phase === 'processing' || phase === 'waiting' ? 2500 : 15000;
    },
  });
  const detail = query.data;
  if (resourceKey && query.isPending) return <AdminLoading />;
  if (resourceKey && !detail) return <p role="alert">{t('profile.readError')}</p>;
  const kind = detail?.item.kind ?? create;
  if (!detail || (editing && detail.item.status !== 'trashed')) {
    if (kind === 'recording' && detail?.recording)
      return <RecordingEditor item={detail.item} recording={detail.recording} back={back} />;
    if (kind === 'thought')
      return (
        <Suspense fallback={<AdminLoading />}>
          <ThoughtsManager
            standalone
            initial={detail?.thought ?? undefined}
            revision={detail?.item.revision}
            onDone={back}
          />
        </Suspense>
      );
    if (kind === 'image' || kind === 'resource') return <AssetEditor kind={kind} detail={detail} back={back} />;
  }
  return detail ? <Inspector data={detail} back={back} /> : <p role="alert">{t('profile.readError')}</p>;
}

function Inspector({ data, back }: { data: ResourceDetail; back: Back }) {
  const { item, thought, entry, used_by } = data;
  const navigate = useNavigate();
  const { t } = useAdminT();
  const { confirm, confirmDialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const trashed = item.status === 'trashed';
  const published = item.status === 'published';
  const edit = () => {
    if (item.kind === 'document') void navigate({ to: '/admin/posts/edit/$id', params: { id: item.id } });
    else void navigate({ to: '/admin/resources', search: { item: item.key, edit: true } });
  };
  const run = async (action: Action) => {
    if (
      !(await confirm({
        title: t('resources.confirm', { action: t('resources.' + action) }),
        confirmLabel: t('resources.' + action),
        cancelLabel: t('thoughts.cancel'),
        description: [
          item.title,
          item.usages ? t('resources.uses', { count: item.usages }) : '',
          action === 'trash' ? t('resources.trashHint') : '',
        ]
          .filter(Boolean)
          .join(' · '),
        danger: action === 'trash' || action === 'withdraw',
      }))
    )
      return;
    setBusy(true);
    try {
      if (await changeResources(action, [item], confirm)) {
        toast.success(t('resources.saved'));
        back(true);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('resources.saveError'));
    } finally {
      setBusy(false);
    }
  };
  const card = thought && thoughtCard(thought);
  return (
    <>
      <PageHead
        title={t('resources.' + item.kind)}
        latin=""
        meta={[item.category, ...item.tags.map((tag) => '#' + tag), formatWhen(item.updated_at, 'yyyy.MM.dd HH:mm')]
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            {trashed ? (
              <AdminButton disabled={busy} onClick={() => void run('restore')}>
                {t('resources.restore')}
              </AdminButton>
            ) : (
              <>
                <AdminButton variant="ghost" disabled={busy} onClick={() => void run('trash')}>
                  {t('resources.trash')}
                </AdminButton>
                {(published || item.status === 'scheduled') && (
                  <AdminButton disabled={busy} onClick={() => void run('withdraw')}>
                    {t('resources.withdraw')}
                  </AdminButton>
                )}
                <AdminButton disabled={busy} onClick={edit}>
                  {t('resources.edit')}
                </AdminButton>
                {item.kind !== 'recording' && (!published || item.modified) && (
                  <AdminButton variant="primary" disabled={busy} onClick={() => void run('publish')}>
                    {t('resources.publish')}
                  </AdminButton>
                )}
              </>
            )}
          </>
        }
      />
      <div className="res-summary">
        <AdminBadge tone={published ? 'success' : 'neutral'}>{t('resources.' + item.status)}</AdminBadge>
        {item.modified && <span>{t('resources.pending')}</span>}
      </div>
      {data.upload && <UploadOrigin receipt={data.upload} />}
      <section className="res-preview">
        {item.kind !== 'thought' && <h2>{item.title}</h2>}
        {item.kind === 'document' && <DocumentPreview item={item} />}
        {data.recording && <RecordingPreview item={item} recording={data.recording} />}
        {item.kind === 'image' && <ManuscriptImage editing src={item.url} alt={item.title} />}
        {thought && (
          <>
            <p>{thought.content}</p>
            {thought.images?.map((image) => (
              <ManuscriptImage key={image.url} editing src={image.url} alt={image.alt ?? ''} />
            ))}
            {card && (
              <p>
                {card.kind && <small className="adm-meta">{t('thoughts.kind.' + card.kind)} · </small>}
                {card.href ? (
                  <a className="adm-title-link" href={card.href} target="_blank" rel="noreferrer">
                    {card.title || card.href} ↗
                  </a>
                ) : (
                  card.title
                )}
                {card.facts.length > 0 && ' · ' + card.facts.join(' · ')}
              </p>
            )}
          </>
        )}
        {entry && (
          <>
            <small>
              {t('profile.kinds.' + entry.kind)} {entry.author}
            </small>
            <p>{entry.note}</p>
            {entry.url && (
              <a className="adm-title-link" href={entry.url} target="_blank" rel="noreferrer">
                {entry.url}
              </a>
            )}
          </>
        )}
      </section>
      {(item.kind !== 'recording' || used_by.length > 0) && (
        <section>
          <SectionHead id="resource-usage">{t('resources.usage')}</SectionHead>
          {!used_by.length && <p className="adm-meta">{t('resources.unused')}</p>}
          {used_by.map(({ source, label }) => {
            if (/^scene:[a-f0-9]{32}$/.test(source)) {
              return (
                <div key={source}>
                  <AdminButton
                    variant="ghost"
                    onClick={() => void navigate({ to: '/admin/scenes', search: { id: source.slice(6) } })}
                  >
                    {t('studio.title')} · {label}
                  </AdminButton>
                </div>
              );
            }
            const parent = source.split(':')[0];
            const personal = source.startsWith('world_draft_place_');
            const prefix = personal ? 'world_draft_place_' : 'world_place_';
            const place = source.startsWith(prefix) ? source.slice(prefix.length) : null;
            const landscape = isCollectionPlace(place) ? place : undefined;
            const isContent = parent === 'thought' || parent === 'document';
            const tab = parent === 'product' ? 'products' : parent === 'perspectives' ? 'perspectives' : 'worlds';
            const title = t(isContent ? 'resources.' + parent : 'nav.' + tab);
            return (
              <div key={source}>
                <AdminButton
                  variant="ghost"
                  onClick={() =>
                    void (isContent
                      ? navigate({ to: '/admin/resources', search: { item: source } })
                      : navigate({
                          to: '/admin/pages',
                          search: { tab },
                          hash: landscape ? (personal ? 'private-' : 'public-') + landscape : undefined,
                        }))
                  }
                >
                  {title}
                  {landscape
                    ? ' · ' +
                      t('profile.worlds.scenes.' + landscape) +
                      ' · ' +
                      t(personal ? 'profile.worlds.private' : 'profile.worlds.public')
                    : label && label !== source
                      ? ' · ' + label
                      : ''}
                </AdminButton>
              </div>
            );
          })}
        </section>
      )}
      {confirmDialog}
    </>
  );
}
function DocumentPreview({ item }: { item: ResourceItem }) {
  const { t } = useAdminT();
  const { data, isPending } = useQuery({
    ...adminPostDetailQueryOptions(item.id),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  if (isPending) return <AdminLoading />;
  if (!data) return <p role="alert">{t('profile.readError')}</p>;
  return (
    <Suspense fallback={<AdminLoading />}>
      <PostPreview content={data.content} format={data.format ?? 'markdown'} />
    </Suspense>
  );
}
function AssetEditor({ kind, detail, back }: { kind: 'resource' | 'image'; detail?: ResourceDetail; back: Back }) {
  const { t } = useAdminT();
  // A focus refetch must never attach a newer version to fields the user already began editing.
  const targetRef = useRef(detail ? versionOf(detail.item) : null);
  const cache = useQueryClient();
  const [createId] = useState(() => crypto.randomUUID());
  const fileUrlRef = useRef<string | null>(null);
  const [entry, setEntry] = useState<LibraryItem>(
    detail?.entry ?? {
      id: '',
      title: detail?.item.title ?? '',
      kind: 'link',
      author: '',
      url: '',
      note: '',
      published: false,
    },
  );
  const tagData = useQuery(adminTagsQueryOptions);
  const [tags, setTags] = useState(() => detail?.item.tags ?? []);
  const [category, setCategory] = useState(() => detail?.item.category ?? null);
  const [file, setFile] = useState<File>();
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(false);
  const image = kind === 'image';
  const patch = (values: Partial<LibraryItem>) => {
    setDirty(true);
    setError('');
    setEntry({ ...entry, ...values });
  };
  const pending = useMemo(() => (dirty ? { entry, tags, file, category } : null), [dirty, entry, tags, file, category]);
  const autosave = useAutoSave(
    pending,
    async (snapshot, current) => {
      if (
        !snapshot.entry.title.trim() ||
        (image && !snapshot.file && !targetRef.current) ||
        (!image &&
          !((snapshot.entry.kind === 'book' && !snapshot.entry.url) || /^https?:\/\/[^\s/]+/i.test(snapshot.entry.url)))
      ) {
        setError(t('common.incomplete'));
        return false;
      }
      setError('');
      try {
        if (!targetRef.current && snapshot.file && !fileUrlRef.current)
          fileUrlRef.current = await uploadManuscriptImage(snapshot.file);
        const saved = await saveResource(
          {
            target: targetRef.current,
            tags: snapshot.tags,
            category: snapshot.category,
            title: snapshot.entry.title,
            image_url: targetRef.current ? null : fileUrlRef.current,
            entry: image ? null : snapshot.entry,
          },
          createId,
        );
        targetRef.current = versionOf(saved);
        setCreated(true);
        if (current()) setDirty(false);
        void cache.invalidateQueries({ queryKey: ['admin', 'resources'] });
        void cache.invalidateQueries({ queryKey: adminTagsQueryOptions.queryKey });
        void cache.invalidateQueries({ queryKey: ['admin', 'studio'] });
        return true;
      } catch (cause) {
        setError(
          cause instanceof Error && cause.message !== 'image_upload_failed' ? cause.message : t('resources.saveError'),
        );
        return false;
      }
    },
    { includeSearch: true },
  );
  const busy = autosave.state === 'saving';
  const save = async () => {
    if (!dirty && !created) return;
    if (!dirty || (await autosave.flush(true))) back(true);
  };
  return (
    <form
      className="res-editor"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <PageHead
        title={t('resources.' + kind)}
        latin=""
        actions={
          <>
            <output className="adm-meta">
              {error
                ? t('common.autoFailed')
                : busy || dirty
                  ? t('common.saving')
                  : created
                    ? t('common.autoSaved')
                    : ''}
            </output>
            <AdminButton type="submit" variant="primary" loading={busy} disabled={!dirty && !created}>
              {t(error ? 'common.retryAuto' : created && !dirty ? 'common.done' : 'common.save')}
            </AdminButton>
          </>
        }
      />
      {error && (
        <div className="adm-row" role="alert">
          <span>{error}</span>
          <AdminButton
            size="sm"
            onClick={() => {
              autosave.discard();
              setDirty(false);
              setError('');
              back(created);
            }}
          >
            {t('common.unsaved.leave')}
          </AdminButton>
        </div>
      )}
      {image && !detail && !created && (
        <label>
          {t('resources.file')}
          <AdminInput
            type="file"
            disabled={busy}
            required
            accept="image/png,image/jpeg,image/gif,image/webp"
            onChange={(e) => {
              const next = e.target.files?.[0];
              if (!next) return;
              fileUrlRef.current = null;
              setDirty(true);
              setError('');
              setFile(next);
              if (!entry.title) patch({ title: next.name });
            }}
          />
        </label>
      )}
      <label>
        {t('resources.title')}
        <AdminInput required maxLength={180} value={entry.title} onChange={(e) => patch({ title: e.target.value })} />
      </label>
      <ResourceCategoryField
        value={category}
        onChange={(v) => {
          setCategory(v);
          setDirty(true);
          setError('');
        }}
      />
      <div className="adm-field">
        <span className="adm-caps">{t('editor.side.tags')}</span>
        <ContentTagPicker
          options={(tagData.data ?? []).map(({ name }) => ({ value: name, label: name }))}
          selected={tags.map((name) => ({ label: name, value: name }))}
          disabled={busy || !tagData.data}
          onChange={(items) => {
            setDirty(true);
            setError('');
            setTags(items.map((i) => i.value));
          }}
        />
        {tagData.isError && <p role="alert">{t('profile.readError')}</p>}
      </div>
      {image ? (
        (detail ?? fileUrlRef.current) && (
          <ManuscriptImage editing src={detail?.item.url ?? fileUrlRef.current ?? ''} alt={entry.title} />
        )
      ) : (
        <>
          <AdminSelect
            showLabel
            label={t('profile.type')}
            options={['article', 'book', 'link', 'resource'].map((value) => ({
              value,
              label: t('profile.kinds.' + value),
            }))}
            value={entry.kind}
            onChange={(value) => patch({ kind: value as ResourceKind })}
          />
          <label>
            {t('profile.author')}
            <AdminInput value={entry.author} maxLength={180} onChange={(e) => patch({ author: e.target.value })} />
          </label>
          <label>
            {t('profile.url')}
            <AdminInput
              type="url"
              required={entry.kind !== 'book'}
              value={entry.url}
              maxLength={2048}
              onChange={(e) => patch({ url: e.target.value })}
            />
          </label>
          <label>
            {t('profile.note')}
            <AdminTextarea
              rows={5}
              value={entry.note}
              maxLength={1500}
              onChange={(e) => patch({ note: e.target.value })}
            />
          </label>
        </>
      )}
    </form>
  );
}
