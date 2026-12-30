import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import UnsavedGuard from './UnsavedGuard';
import { useConfirm } from '@/hooks/useConfirm';
import { useAutoSave } from './useAutoSave';
import { changeResources, publicationRequest, resourceError, resourceDetail } from '@/data/resources';
import PhotoSelectorModal from './PhotoSelectorModal';
import { useAuth } from '@/contexts/auth';
import { ThoughtPictures } from './ThoughtPictures';
import { useThoughtPictures } from '@/hooks/useThoughtPictures';
import { ThoughtReview } from './ThoughtReview';
import { draftOf, existingAttachment, signature, type Draft, type Attach, type Reviewed } from './thoughtRevision';
import type { ContentOrigin, ThoughtRef, ThoughtImage } from '@everme/api-types';
import { toast } from './adminToast';
import { Link2, NotebookPen } from 'lucide-react';
import ThoughtAttachment from './ThoughtAttachment';
import { THOUGHT_TYPE_ICONS } from '@/components/common/thoughtTypeIcons';

import {
  adminThoughtsKey,
  linkedThoughtRecordsQueryOptions,
  adminCategoriesQueryOptions,
  adminTagsQueryOptions,
  invalidateTaxonomyCounts,
  adminBooksQueryOptions,
  adminCollectionQueryOptions,
  adminStatsQueryOptions,
} from '@/data/adminData';
import { useSiteConfig } from '@/data/siteConfig';
import ContentOriginFields from './ContentOriginFields';
import ContentOriginBadge from '@/components/common/ContentOriginBadge';
import { siteOrigin } from '@/components/common/contentOrigins';
import { ThoughtsList } from './ThoughtsList';
import { at, useAdminT } from '@/i18n/admin-i18n';
import { apiErrorText } from '@/lib/apiError';
import { apiUrl } from '@/lib/api';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { defaultVerb, thoughtCard, type ThoughtCard, type ThoughtVerb } from '@/lib/thoughtRef';
import type { Thought } from '@/types/thought';
import AdminLoading from './AdminLoading';
import { ContentTagPicker, type TagOption } from './ContentTagPicker';
import { categoryOptions } from '@/lib/categoryTree';
import { AdminButton, AdminGlassInput, AdminTextarea } from './AdminGlass';
import { AdminSelect } from './AdminFields';
import { PageHead, SectionHead } from './AdminPage';
import { formatWhen } from './adminFormat';
import { candidates, type Candidate } from './thoughtCandidates';
import './ThoughtsManager.css';

// Attachment choices filter the library. An update's displayed type comes from its origin.
type Shelf = 'watch' | 'book' | 'track';
const SHELVES: { key: Shelf; verb: ThoughtVerb }[] = [
  { key: 'watch', verb: 'watched' },
  { key: 'book', verb: 'read' },
  { key: 'track', verb: 'listened' },
];
const EMPTY_REF: ThoughtRef = {
  title: null,
  desc: null,
  image: null,
  site: null,
  kind: null,
  url: null,
  source: null,
  overview: null,
  genres: null,
  poster: null,
  mediaType: null,
  rating: null,
  year: null,
  tmdbId: null,
  creator: null,
  progress: null,
  key: null,
};

/** 一筆紀錄先畫成前台的卡片（TMDb 的簡介、評分是送出後後端才補上的） */
const recordCard = (c: Candidate): ThoughtCard | null =>
  thoughtCard({ ref: { ...EMPTY_REF, ...c.ref.json }, ref_type: 'media', ref_url: c.ref.url ?? null });

class RevisionConflict extends Error {}

async function send(method: string, path: string, body?: unknown, requestId?: string) {
  const res = await fetch(apiUrl(path), {
    method,
    headers:
      body === undefined
        ? authHeaders()
        : { ...jsonAuthHeaders(), ...(requestId ? { 'Idempotency-Key': requestId } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const problem = (await res.json().catch(() => ({}))) as { code?: string };
    if (res.status === 409 && problem.code === 'resource_changed') throw new RevisionConflict(at('resources.conflict'));
    throw new Error(apiErrorText(problem, at, 'errors', String(res.status)));
  }
  return res;
}

export default function ThoughtsManager({
  standalone = false,
  initial,
  revision,
  onDone,
}: { standalone?: boolean; initial?: Thought; revision?: number; onDone?: (changed?: boolean) => void } = {}) {
  const { confirm, confirmDialog } = useConfirm();
  const { isOwner } = useAuth();
  const [review, setReview] = useState(false);
  const [images, setImages] = useState<ThoughtImage[]>(initial?.images ?? []);
  const pictures = useThoughtPictures(images);
  const [choose, setChoose] = useState(false);
  const [manual, setManual] = useState(false);
  const { t } = useAdminT();
  const verbLabel = (v: ThoughtVerb) => t(`thoughts.verb.${v}`);
  const queryClient = useQueryClient();
  const { author } = useSiteConfig();
  const [listEpoch, setListEpoch] = useState(0);
  const { data: categories = [] } = useQuery(adminCategoriesQueryOptions);
  const { data: tags = [] } = useQuery(adminTagsQueryOptions);
  const [category, setCategory] = useState(initial?.category ?? '');
  const [selectedTags, setSelectedTags] = useState<TagOption[]>(
    () => initial?.tags.map((name) => ({ label: name, value: name })) ?? [],
  );
  const stats = useQuery(adminStatsQueryOptions);

  const [origin, setOrigin] = useState<ContentOrigin | null>(initial ? (initial.content_origin ?? null) : siteOrigin);
  const [content, setContent] = useState(initial?.content ?? '');
  const [attach, setAttach] = useState<Attach>(() => existingAttachment(initial));
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [editing, setEditing] = useState<Reviewed | null>(initial ? { ...initial, revision } : null);
  const [busy, setBusy] = useState(false);
  const submittedRef = useRef(false);
  const draft: Draft = { content, images, attach, origin, category, tags: selectedTags.map((tag) => tag.label) };
  const snapshot = signature(draft);
  const originalRef = useRef(snapshot);
  const hasChanges = () => !submittedRef.current && snapshot !== originalRef.current;
  const canReplace = () =>
    !hasChanges() ||
    confirm({
      title: t('common.unsaved.title'),
      description: t('common.unsaved.desc'),
      confirmLabel: t('common.unsaved.leave'),
      cancelLabel: t('common.unsaved.stay'),
      danger: true,
    });
  const textRef = useRef<HTMLTextAreaElement>(null);
  // 預覽裡新的那則的日期（render 裡不能直接 new Date()）
  const [today] = useState(() => new Date());

  const collection = useQuery({ ...adminCollectionQueryOptions, enabled: shelf === 'watch' || shelf === 'track' });
  const books = useQuery({ ...adminBooksQueryOptions, enabled: shelf === 'book' });
  const records = candidates(
    shelf === 'watch' ? (collection.data?.watch ?? []) : [],
    shelf === 'track' ? (collection.data?.tracks ?? []) : [],
    shelf === 'book' ? (books.data ?? []) : [],
  );
  const recordQuery = shelf === 'book' ? books : collection;
  const linked = useQuery(linkedThoughtRecordsQueryOptions(records.map((record) => record.key)));
  const written = new Set(linked.data);

  const card: ThoughtCard | null =
    attach.type === 'keep'
      ? attach.card
      : attach.type === 'record'
        ? recordCard(attach.c)
        : attach.type === 'link' && attach.url.trim()
          ? {
              type: 'link',
              kind: null,
              title: attach.url.trim().replace(/^https?:\/\//, ''),
              href: undefined,
              poster: undefined,
              facts: [t('thoughts.fetchOnSend')],
            }
          : null;

  const canSend = !busy && !review && (content.trim() !== '' || card !== null || images.length > 0);

  const reset = () => {
    originalRef.current = signature({
      content: '',
      images: [],
      attach: { type: 'none' },
      category: '',
      tags: [],
      origin: siteOrigin,
    });
    setReview(false);
    setOrigin(siteOrigin);
    setContent('');
    setCategory('');
    setSelectedTags([]);
    setAttach({ type: 'none' });
    setShelf(null);
    setEditing(null);
    setImages([]);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: adminThoughtsKey });
    void queryClient.invalidateQueries({ queryKey: ['thoughts'] });
    void queryClient.invalidateQueries({ queryKey: ['admin', 'stats'] });
    void queryClient.invalidateQueries({ queryKey: ['home'] });
    void invalidateTaxonomyCounts(queryClient);
  };

  const [createKey] = useState(() => crypto.randomUUID());
  const writingRef = useRef(false);
  const baselineRef = useRef(editing);
  const savedIdRef = useRef<number | undefined>(initial?.id);
  const [saveError, setSaveError] = useState('');
  const write = async (editing: Reviewed | null) => {
    const body: Record<string, unknown> = { content_origin: origin, content: content.trim() };
    if (JSON.stringify(images) !== JSON.stringify(editing?.images ?? [])) body.images = images;
    if (!editing || (editing.category ?? '') !== category) body.category = category || null;
    const tagNames = selectedTags.map((item) => item.label);
    if (!editing || tagNames.length !== editing.tags.length || tagNames.some((name) => !editing.tags.includes(name))) {
      body.tags = tagNames;
    }
    if (editing) {
      // Existing activity metadata belongs to the original record. Only write attachment changes.
      if (attach.type === 'none' && editing.ref_type) body.clearRef = true;
      if (attach.type === 'record') {
        body.ref = attach.c.ref;
        if (attach.c.ref.json.source === 'direct' && (!editing.verb || editing.ref?.source === 'direct'))
          body.verb = defaultVerb(attach.c.kind);
      }
      if (attach.type === 'link' && attach.url.trim() !== editing.ref_url) body.refUrl = attach.url.trim();
      if (editing.revision) body.expected_revision = editing.revision;
      body.save_working_copy = true;
      await send('PUT', '/api/admin/thoughts/' + editing.id, body);
      return editing.id;
    }
    body.status = 'draft';
    if (attach.type === 'record') {
      body.verb = defaultVerb(attach.c.kind);
      body.ref = attach.c.ref;
    }
    if (attach.type === 'link') {
      body.verb = defaultVerb('link');
      body.refUrl = attach.url.trim();
    }
    const res = await send('POST', '/api/admin/thoughts', body, standalone ? createKey : undefined);
    return ((await res.json()) as { id: number }).id;
  };
  const autoMode = standalone && isOwner;
  const autosave = useAutoSave(
    autoMode && (hasChanges() || writingRef.current) ? snapshot : null,
    async (submitted, current, manualSave) => {
      if (review || !canSend) {
        setSaveError(t('common.incomplete'));
        return false;
      }
      const previous = baselineRef.current;
      if (!manualSave && attach.type === 'link' && attach.url.trim() !== previous?.ref_url) {
        setSaveError(t('thoughts.fetchOnSend'));
        return false;
      }
      setSaveError('');
      try {
        if (savedIdRef.current && !previous) throw new RevisionConflict(t('resources.conflict'));
        writingRef.current = true;
        const savedId = await write(previous);
        if (!savedId) throw new Error(t('resources.saveError'));
        savedIdRef.current = savedId;
        const next = await queryClient.fetchQuery({ ...resourceDetail('thought:' + savedId), staleTime: 0 });
        const stored = next.thought;
        if (
          !stored ||
          stored.content.trim() !== content.trim() ||
          (!previous && next.item.status !== 'draft') ||
          stored.category !== (category || null) ||
          JSON.stringify([...stored.tags].sort()) !== JSON.stringify(selectedTags.map((x) => x.label).sort()) ||
          JSON.stringify((stored.images ?? []).map((i) => i.url)) !== JSON.stringify(images.map((i) => i.url))
        ) {
          throw new RevisionConflict(t('resources.conflict'));
        }
        const record = { ...stored, revision: next.item.revision };
        baselineRef.current = record;
        originalRef.current = submitted;
        if (current()) setEditing(record);
        refresh();
        void queryClient.invalidateQueries({ queryKey: ['admin', 'resources', 'list'] });
        return true;
      } catch (e) {
        if (e instanceof RevisionConflict && previous) setReview(true);
        setSaveError(e instanceof Error ? e.message : t('resources.saveError'));
        return false;
      } finally {
        writingRef.current = false;
      }
    },
    { includeSearch: true, delay: 1100, hold: autoMode && busy },
  );
  const submit = async () => {
    if (!canSend) return;
    if (autoMode) {
      if (hasChanges() && !(await autosave.flush(true))) return;
      submittedRef.current = true;
      onDone?.(true);
      return;
    }
    setBusy(true);
    try {
      await write(editing);
      if (!editing) setListEpoch((v) => v + 1);
      toast.success(
        t(
          editing
            ? editing.status === 'published'
              ? 'resources.pending'
              : 'thoughts.toast.updated'
            : 'thoughts.privateSaved',
        ),
      );
      submittedRef.current = standalone;
      reset();
      refresh();
      onDone?.(true);
    } catch (e) {
      if (e instanceof RevisionConflict && editing && isOwner) setReview(true);
      else toast.error(t('thoughts.toast.sendFailed', { error: e instanceof Error ? e.message : '' }));
    } finally {
      setBusy(false);
    }
  };

  const changePublication = async (th: Reviewed) => {
    if (busy) return false;
    setBusy(true);
    const status = th.status === 'published' ? 'draft' : 'published';
    try {
      const response = await publicationRequest(
        '/api/admin/thoughts/' + th.id,
        'PUT',
        { status, expected_revision: th.revision },
        confirm,
      );
      if (!response) return false;
      if (!response.ok) throw new Error(await resourceError(response));
      if (editing?.id === th.id) reset();
      refresh();
      toast.success(t(status === 'draft' ? 'thoughts.withdrawn' : 'thoughts.nowPublished'));
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('taxonomy.actionFailed'));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const loadDraft = (th: Reviewed, values = draftOf(th)) => {
    setReview(false);
    setEditing(th);
    setImages(values.images);
    setOrigin(values.origin);
    setContent(values.content);
    setCategory(values.category);
    setSelectedTags(values.tags.map((name) => ({ value: name, label: name })));
    setAttach(values.attach);
    setShelf(null);
    submittedRef.current = false;
    originalRef.current = signature(draftOf(th));
    baselineRef.current = th;
    savedIdRef.current = th.id;
    setSaveError('');
    textRef.current?.focus();
  };

  const switchDraft = async (th: Reviewed) => {
    if (th.id === editing?.id) {
      textRef.current?.focus();
      return true;
    }
    if (!(await canReplace())) return false;
    loadDraft(th);
    return true;
  };

  const cancelEdit = async () => {
    if (standalone) onDone?.();
    else if (await canReplace()) reset();
  };

  const pick = (c: Candidate) => {
    setAttach({ type: 'record', c });
    setShelf(null);
    textRef.current?.focus();
  };

  const remove = async (th: Reviewed) => {
    if (busy) return false;
    setBusy(true);
    try {
      if (isOwner) {
        if (!th.revision) throw new Error(t('resources.conflict'));
        if (!(await changeResources('trash', [{ key: 'thought:' + th.id, revision: th.revision }], confirm)))
          return false;
        toast.success(t('thoughts.trashed'));
      } else {
        await send('DELETE', `/api/admin/thoughts/${th.id}`);
        toast.success(t('thoughts.toast.deleted'));
      }
      if (editing?.id === th.id) reset();
      refresh();
      return true;
    } catch (e) {
      toast.error(t('thoughts.toast.deleteFailed', { error: e instanceof Error ? e.message : '' }));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const s = stats.data;
  const meta =
    s?.thoughts !== undefined ? t('thoughts.meta', { count: s.thoughts, month: s.thoughtsThisMonth ?? 0 }) : undefined;
  const linkOn = attach.type === 'link';
  const direct = attach.type === 'record' ? attach.c.ref.json : attach.type === 'keep' ? editing?.ref : undefined;

  return (
    <div className="adm-page">
      {!autoMode && <UnsavedGuard includeSearch dirty={hasChanges} />}
      {saveError && (
        <div role="alert" className="adm-row">
          {saveError}
          <AdminButton
            size="sm"
            onClick={() => {
              autosave.discard();
              submittedRef.current = true;
              reset();
              onDone?.(false);
            }}
          >
            {t('common.unsaved.leave')}
          </AdminButton>
        </div>
      )}
      {confirmDialog}
      {manual && <ThoughtAttachment source={direct} apply={pick} close={() => setManual(false)} />}
      {choose && (
        <PhotoSelectorModal
          isOpen
          onClose={() => setChoose(false)}
          onSelect={(photo) => {
            if (!images.some((i) => i.url === photo.url) && images.length < 4)
              setImages([
                ...images,
                { url: photo.url, alt: photo.caption || photo.document_title, width: null, height: null },
              ]);
            setChoose(false);
          }}
        />
      )}
      <PageHead title={t('nav.thoughts')} latin="Updates" meta={meta} />

      <div className="adm-th-main">
        {review && editing && (
          <ThoughtReview
            original={editing}
            mine={draft}
            apply={loadDraft}
            close={() => {
              setReview(false);
              textRef.current?.focus();
            }}
          />
        )}
        <form
          className="adm-th-compose"
          aria-label={editing ? t('thoughts.composeEdit') : t('thoughts.composeNew')}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <div className="adm-th-text">
            <AdminTextarea
              ref={textRef}
              rows={3}
              aria-label={t('thoughts.content')}
              value={content}
              placeholder={t('thoughts.placeholder')}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
          </div>

          {linkOn && (
            <div className="adm-th-url">
              <AdminGlassInput
                type="url"
                size="sm"
                clearable
                start={<Link2 size={14} aria-hidden="true" />}
                aria-label={t('thoughts.link')}
                value={attach.url}
                placeholder="https://"
                onValueChange={(url) => setAttach({ type: 'link', url })}
              />
            </div>
          )}

          {card && !linkOn && (
            <div className="adm-th-attached">
              <AttachedCard card={card} />
              <AdminButton
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t('thoughts.removeAttach')}
                onClick={() => setAttach({ type: 'none' })}
              >
                ×
              </AdminButton>
            </div>
          )}

          <ThoughtPictures
            pictures={pictures}
            busy={busy}
            setBusy={setBusy}
            change={setImages}
            choose={() => setChoose(true)}
          />
          <ContentOriginFields label={t('thoughts.sourceType')} value={origin} onChange={setOrigin} />
          <div className="adm-form-grid adm-th-taxonomy">
            <div className="adm-field">
              <AdminSelect
                showLabel
                label={t('editor.side.category')}
                value={category}
                onChange={setCategory}
                options={categoryOptions(categories, t('taxonomy.unassigned'))}
              />
            </div>
            <div className="adm-field">
              <span className="adm-select-field-label">{t('editor.side.tags')}</span>
              <ContentTagPicker
                options={tags.map(({ name }) => ({ value: name, label: name }))}
                selected={selectedTags}
                onChange={setSelectedTags}
              />
            </div>
          </div>
          <div className="adm-th-bar">
            <fieldset className="adm-th-attachments" aria-label={t('thoughts.attach')}>
              <span className="adm-th-attach-label">{t('thoughts.attach')}</span>
              <AdminButton
                size="sm"
                variant={linkOn ? 'primary' : 'secondary'}
                aria-pressed={linkOn}
                iconPosition="start"
                icon={<Link2 size={15} strokeWidth={1.65} aria-hidden="true" />}
                onClick={() => {
                  setShelf(null);
                  setAttach(linkOn ? { type: 'none' } : { type: 'link', url: '' });
                }}
              >
                {t('thoughts.link')}
              </AdminButton>
              <AdminButton
                type="button"
                size="sm"
                iconPosition="start"
                icon={<NotebookPen size={15} strokeWidth={1.65} aria-hidden />}
                aria-haspopup="dialog"
                onClick={() => {
                  setShelf(null);
                  setManual(true);
                }}
              >
                {t(direct?.source === 'direct' ? 'thoughts.manual.edit' : 'thoughts.manual.add')}
              </AdminButton>
              {SHELVES.map((sh) => {
                const Icon = THOUGHT_TYPE_ICONS[sh.verb];
                return (
                  <AdminButton
                    key={sh.key}
                    size="sm"
                    variant={shelf === sh.key ? 'primary' : 'secondary'}
                    aria-pressed={shelf === sh.key}
                    aria-expanded={shelf === sh.key}
                    aria-controls="adm-th-records"
                    iconPosition="start"
                    icon={<Icon size={15} strokeWidth={1.65} aria-hidden="true" />}
                    onClick={() => setShelf(shelf === sh.key ? null : sh.key)}
                  >
                    {verbLabel(sh.verb)}
                  </AdminButton>
                );
              })}
            </fieldset>
            <div id="adm-th-records" hidden={!shelf}>
              {shelf && (
                <section className="adm-th-picker" aria-labelledby="th-records-h">
                  <SectionHead id="th-records-h">{t('thoughts.recordsHead')}</SectionHead>
                  {recordQuery.isPending ? (
                    <AdminLoading label={t('thoughts.loadingRecords')} />
                  ) : recordQuery.isError ? (
                    <div role="alert" className="adm-th-list-controls">
                      {t('thoughts.recordsFailed')}
                      <AdminButton size="sm" onClick={() => void recordQuery.refetch()}>
                        {t('thoughts.batch.retry')}
                      </AdminButton>
                    </div>
                  ) : records.length === 0 ? (
                    <p className="adm-empty">{t('thoughts.shelfEmpty')}</p>
                  ) : (
                    <ul className="adm-th-records">
                      {records.map((c) => {
                        const done = written.has(c.key);
                        const picked = attach.type === 'record' && attach.c.key === c.key;
                        return (
                          <li key={c.key} className="adm-row" data-done={done || undefined}>
                            {c.cover ? (
                              <img
                                className="adm-th-thumb"
                                data-square={c.kind === 'track' || undefined}
                                src={c.cover}
                                alt=""
                                loading="lazy"
                              />
                            ) : (
                              <span
                                className="adm-th-thumb adm-cover-empty"
                                data-square={c.kind === 'track' || undefined}
                                aria-hidden="true"
                              />
                            )}
                            <span className="adm-row-main">
                              <span className="adm-row-title">{c.title}</span>
                              <span className="adm-meta">
                                {[...c.facts, formatWhen(c.when, 'MM.dd')].filter(Boolean).join(' · ')}
                              </span>
                            </span>
                            <AdminButton
                              size="sm"
                              variant={picked ? 'primary' : 'secondary'}
                              aria-pressed={picked}
                              aria-label={t('thoughts.writeRow', { title: c.title })}
                              onClick={() => pick(c)}
                            >
                              {picked ? t('thoughts.picked') : done ? t('thoughts.done') : t('thoughts.write')}
                            </AdminButton>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              )}
            </div>
            <div className="adm-th-actions">
              {autoMode && autosave.state !== 'idle' && (
                <output className="adm-meta">
                  {t(
                    saveError ? 'common.autoFailed' : autosave.state === 'saved' ? 'common.autoSaved' : 'common.saving',
                  )}
                </output>
              )}
              {editing && !autoMode && (
                <AdminButton type="button" disabled={busy} onClick={() => void cancelEdit()}>
                  {t('thoughts.cancel')}
                </AdminButton>
              )}
              <AdminButton type="submit" variant="primary" loading={busy} disabled={!canSend}>
                {busy
                  ? t('thoughts.sending')
                  : autoMode && editing && !hasChanges()
                    ? t('common.done')
                    : editing
                      ? t('thoughts.update')
                      : t('thoughts.savePrivate')}
                <kbd className="adm-kbd" aria-hidden="true">
                  ⌘↵
                </kbd>
              </AdminButton>
            </div>
          </div>
        </form>

        <section aria-labelledby="th-preview-h">
          <SectionHead id="th-preview-h">{t('thoughts.previewHead')}</SectionHead>
          <div className="adm-th-preview">
            <span className="adm-th-preview-head">
              <span className="adm-th-preview-author">{author}</span>
              {origin && <ContentOriginBadge origin={origin} label={t(`origin.platform.${origin.platform}`)} />}
              <span className="adm-meta">{formatWhen(editing?.created_at ?? today, 'MM.dd')}</span>
            </span>
            {content.trim() ? (
              <p className="adm-th-preview-text">{content.trim()}</p>
            ) : !card && !pictures.length ? (
              <p className="adm-th-preview-text adm-th-placeholder">{t('thoughts.previewEmpty')}</p>
            ) : null}
            {!!pictures.length && (
              <div className="adm-th-photo-preview" data-count={pictures.length}>
                {pictures.map(({ image, src }) =>
                  src ? (
                    <img key={image.url} src={src} alt={image.alt ?? ''} referrerPolicy="no-referrer" />
                  ) : (
                    <span key={image.url}>{image.alt}</span>
                  ),
                )}
              </div>
            )}
            {card && <AttachedCard card={card} compact />}
            <span className="adm-meta">
              {t('thoughts.previewStats', { likes: editing?.likes ?? 0, comments: editing?.comment_count ?? 0 })}
            </span>
          </div>
        </section>

        {!standalone && (
          <ThoughtsList
            key={listEpoch}
            editingId={editing?.id}
            busy={busy}
            recycle={isOwner}
            onEdit={switchDraft}
            onChangePublication={changePublication}
            onRemove={remove}
            onRefresh={refresh}
          />
        )}
      </div>
    </div>
  );
}

/** 附上的東西：海報、種類與小字、名字。compact 是預覽裡那張（小一號） */
function AttachedCard({ card, compact = false }: { card: ThoughtCard; compact?: boolean }) {
  const { t } = useAdminT();
  const Placeholder = THOUGHT_TYPE_ICONS[defaultVerb(card.kind ?? 'link')];
  const meta = [
    card.kind ? t(`thoughts.kind.${card.kind}`) : card.type === 'link' ? t('thoughts.link') : null,
    ...card.facts,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="adm-th-card" data-compact={compact || undefined}>
      {card.type === 'media' &&
        (card.poster ? (
          <img
            className="adm-th-poster"
            data-square={card.kind === 'track' || card.kind === 'playlist' || undefined}
            src={card.poster}
            alt=""
            loading="lazy"
          />
        ) : (
          <span
            className="adm-th-poster adm-cover-empty"
            data-square={card.kind === 'track' || card.kind === 'playlist' || undefined}
            aria-hidden="true"
          >
            <Placeholder size={compact ? 18 : 24} strokeWidth={1.35} />
          </span>
        ))}
      <span className="adm-th-card-text">
        {meta && <span className="adm-caps">{meta}</span>}
        <span className="adm-th-card-title">{card.title || t('thoughts.untitled')}</span>
        {card.links?.map((link) => (
          <a href={link.url} target="_blank" rel="noopener noreferrer" key={link.url}>
            {link.title}
          </a>
        ))}
      </span>
    </div>
  );
}
