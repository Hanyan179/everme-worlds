import { useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminWorld, WorldCard } from '@everme/api-types';
import { ids, looks, lookLabel } from '@/scenes/catalog';
import { whaleGroups } from '@/scenes/reading';
import { notebookHref } from '@/data/projectRegister';
import { useAdminT } from '@/i18n/admin-i18n';
import { placeDraftQuery, placeQuery, placeEditUrl, visibleLinkKeys, linksDraftQuery } from '@/data/worlds';
import { landscapeHref, trialHref, type CollectionEdition, type CollectionPlace } from '@/lib/worlds';
import { useConfirm } from '@/hooks/useConfirm';
import { moveTo, usePageDraft, useSectionPreviewing } from './pageDraft';
import SceneSourcePicker from './SceneSourcePicker';
import { selectionKey } from './ContentPicker';
import { AdminButton, AdminSearchInput } from './AdminGlass';
import { SaveBar } from './pageEditorKit';
import SceneOrder, { type SceneOrderHandle } from './SceneOrder';
import PlacementPreview, { type PreviewHandle } from './PlacementPreview';
import AdminLoading from './AdminLoading';
import PlacementReview from './PlacementReview';
import { reviseOrder, sameOrder, placementLimit, type PlacementDraft } from './placementRevision';
import './PlaceContents.css';

export default function PlaceContents({ place, edition }: { place: CollectionPlace; edition: CollectionEdition }) {
  const { t, i18n } = useAdminT(),
    qc = useQueryClient(),
    preview = useSectionPreviewing();
  const personal = edition === 'private';
  const { confirm, confirmDialog } = useConfirm();
  const [showStage, setShowStage] = useState(false);
  const stageOpen = preview || showStage;
  const panelRef = useRef<PreviewHandle>(null);
  const orderRef = useRef<SceneOrderHandle>(null);
  const highlight = useCallback((key: string) => orderRef.current?.reveal(key), []);
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState('');
  const query = placeDraftQuery(place, edition);
  const page = usePageDraft(
    query,
    placeEditUrl(place, edition),
    (result) => result as AdminWorld,
    t('profile.saved'),
    undefined,
    ({ config }) => config,
  );
  const data: PlacementDraft | undefined = page.draft;
  const cards = useMemo(
    () => new Map(data?.resolved.map((item) => [selectionKey(item.reference), item])),
    [data?.resolved],
  );
  const projections = useMemo(
    () =>
      data?.config.items.flatMap((ref, i) => {
        const card = cards.get(selectionKey(ref));
        return card ? [{ ...card, rank: i + 1 }] : [];
      }) ?? [],
    [data?.config.items, cards],
  );
  if (page.isPending) return <AdminLoading />;
  if (!data) return <p role="alert">{t('profile.readError')}</p>;
  const { config, resolved } = data;
  const references = config.items;
  const sea = place === 'coast';
  const sections = sea ? whaleGroups(projections.length) : [];
  const podLabel = (i: number) => t(i === 0 ? 'profile.worlds.mother' : 'profile.worlds.calf');
  const depthLabels = new Map<number, string>();
  if (sea)
    projections.forEach(({ rank }, i) => {
      const section = sections.findIndex((range) => i < range.end);
      depthLabels.set(rank, t('profile.worlds.bellAt', { whale: podLabel(section), index: i + 1 }));
    });
  const conflict = page.dirty && page.saved && page.saved.config.revision !== config.revision ? page.saved : undefined;
  const apply = (draft: PlacementDraft) => {
    if (page.saved && sameOrder(page.saved.config.items, draft.config.items)) page.reset();
    else page.set(draft);
  };
  const update = (items: typeof references, available: WorldCard[] = resolved) =>
    apply(reviseOrder(data, items, available));
  const needle = filter.trim().toLocaleLowerCase();
  const limit = placementLimit;
  const summary = t(personal ? 'profile.worlds.privateHint' : 'profile.worlds.publicHint');
  const rows = references
    .map((ref, i) => {
      const key = selectionKey(ref),
        card = cards.get(key);
      return {
        ref,
        i,
        key,
        card,
        label: card?.title ?? t('profile.unavailable'),
        start: card ? { scene: place, reference: ref } : undefined,
      };
    })
    .filter(({ key, ref, card }) => {
      if (preview && !card) return false;
      if (!needle) return true;
      return [card?.title, card?.summary, key, t('profile.kinds.' + ref.kind)].some((v) =>
        v?.toLocaleLowerCase().includes(needle),
      );
    });
  return (
    <>
      <fieldset className="profile-entries place-curation" disabled={page.saving}>
        <div className="adm-row">
          <div className="adm-row-main">
            <h2 className="sf-group-h">{t('profile.worlds.objects.' + place)}</h2>
            <p className="adm-meta">{t('profile.worlds.placed', { count: references.length })}</p>
          </div>
          {page.dirty ? (
            <span className="adm-meta">{t('profile.worlds.saveFirst')}</span>
          ) : (
            <AdminButton asChild>
              <a href={landscapeHref(place, edition)} target="_blank" rel="noreferrer">
                {t('profile.worlds.experience')}
              </a>
            </AdminButton>
          )}
        </div>
        <div className="place-curation-tools">
          {!preview && (
            <AdminButton
              variant="secondary"
              size="sm"
              aria-pressed={showStage}
              onClick={() => setShowStage(!showStage)}
            >
              {t(showStage ? 'profile.worlds.layout.hide' : 'profile.worlds.layout.watch')}
            </AdminButton>
          )}
          <AdminButton asChild variant="ghost" size="sm">
            <a
              href={sea ? trialHref(place, 7, 'look-night-drift') + '#dive-whale' : trialHref(place, 1)}
              target="_blank"
              rel="noreferrer"
            >
              {t('profile.worlds.trial')} ↗
            </a>
          </AdminButton>
          {!page.dirty &&
            ids
              .filter((id) => looks[id].place === place)
              .map((id) => (
                <AdminButton key={id} asChild variant="ghost" size="sm">
                  <a href={landscapeHref(place, edition, id)} target="_blank" rel="noreferrer">
                    {lookLabel(id, i18n.language, 'title')} ↗
                  </a>
                </AdminButton>
              ))}
        </div>
        <p className="adm-form-note">{summary}</p>
        {sea && (
          <p className="adm-form-note" aria-live="polite">
            {sections.length > 0 ? (
              <>
                {t('profile.worlds.seaOrder')}{' '}
                {sections
                  .map(({ start, end }, i) => podLabel(i) + ' · ' + (start === end - 1 ? end : start + 1 + '–' + end))
                  .join('　')}
              </>
            ) : (
              t(personal ? 'profile.worlds.emptySea' : 'profile.worlds.publicSea')
            )}
          </p>
        )}
        {conflict && (
          <PlacementReview
            mine={data}
            saved={conflict}
            preview={preview}
            accept={(draft) => {
              setFilter('');
              setOpen(false);
              apply(draft);
            }}
          />
        )}
        <div className="placement-area">
          {stageOpen && (
            <PlacementPreview
              onHighlight={highlight}
              ref={panelRef}
              place={place}
              edition={edition}
              order={projections}
              skipped={references.length - projections.length}
              dirty={page.dirty}
            />
          )}

          <div className="placement-editor">
            {!preview && (
              <div className="place-curation-tools">
                {references.length < limit && (
                  <AdminButton aria-expanded={open} onClick={() => setOpen(!open)}>
                    {t(open ? 'profile.worlds.cancel' : 'profile.worlds.choose')}
                  </AdminButton>
                )}
                {(references.length > 5 || filter) && (
                  <AdminSearchInput
                    label={t('profile.worlds.search')}
                    placeholder={t('profile.worlds.search')}
                    value={filter}
                    onValueChange={setFilter}
                  />
                )}
              </div>
            )}
            {!preview && open && references.length < limit && (
              <SceneSourcePicker
                place={place}
                edition={edition}
                excluded={references}
                max={limit - references.length}
                onAdd={(choices) => {
                  update([...references, ...choices.map((c) => c.reference)], [...resolved, ...choices]);
                  setFilter('');
                  setOpen(false);
                }}
              />
            )}
            {!rows.length && (
              <p className="adm-meta">
                {t(
                  needle
                    ? 'curation.noResults'
                    : personal
                      ? 'profile.worlds.paths.noPersonal'
                      : 'profile.worlds.unplaced',
                )}
              </p>
            )}
            {!!rows.length && (
              <SceneOrder
                ref={orderRef}
                id={place + edition}
                rows={rows}
                total={references.length}
                revision={config.revision}
                edition={edition}
                dirty={page.dirty}
                preview={preview}
                locate={stageOpen ? (key) => panelRef.current?.locate(key) : undefined}
                reorder={(from, to) => {
                  panelRef.current?.follow(selectionKey(references[from]));
                  update(moveTo(references, from, to));
                }}
                remove={({ i }) => update(references.filter((_, ix) => ix !== i))}
              >
                {({ ref, i, card, label }, move) => (
                  <>
                    <div className="adm-row-main">
                      {card ? (
                        <a
                          className="adm-title-link"
                          href={
                            ref.kind === 'product'
                              ? notebookHref(ref.id)
                              : '/admin/resources?item=' + encodeURIComponent(ref.kind + ':' + ref.id)
                          }
                          target="_blank"
                          rel="noreferrer"
                        >
                          <b>{label}</b>
                        </a>
                      ) : (
                        <b>{label}</b>
                      )}
                      <p className="adm-meta">
                        {t('profile.kinds.' + ref.kind)}
                        {sea && card && ' · ' + depthLabels.get(i + 1)}
                        {preview && card?.summary && card.summary !== label ? ' · ' + card.summary : ''}
                      </p>
                    </div>
                    {!preview && i > 1 && (
                      <AdminButton variant="ghost" size="sm" onClick={() => move(0)}>
                        {t('profile.worlds.first')}
                      </AdminButton>
                    )}
                  </>
                )}
              </SceneOrder>
            )}
          </div>
        </div>
      </fieldset>
      {!preview && (
        <SaveBar
          cleanLabel={t(edition === 'private' ? 'pages.privateSaved' : 'pages.visitorSaved')}
          dirty={page.dirty}
          saving={page.saving || page.saveState === 'saving'}
          pendingLabel={
            page.saveState ? t(page.saveState === 'failed' ? 'common.autoFailed' : 'common.saving') : undefined
          }
          saveDisabled={!!conflict}
          onReset={() => {
            setFilter('');
            setOpen(false);
            page.reset();
          }}
          onSave={async () => {
            if (
              !personal &&
              !(await confirm({
                title: t('profile.worlds.confirmPublic'),
                description: t('profile.worlds.publicHint'),
                confirmLabel: t('common.save'),
                cancelLabel: t('profile.worlds.cancel'),
              }))
            )
              return;
            await page.save();
            await qc.invalidateQueries({ queryKey: query.queryKey });
            await qc.invalidateQueries({ queryKey: ['admin', 'resources'] });
            await qc.invalidateQueries({ queryKey: linksDraftQuery(edition).queryKey });
            await qc.invalidateQueries({ queryKey: visibleLinkKeys(edition) });
            if (!personal) await qc.invalidateQueries({ queryKey: placeQuery(place).queryKey });
          }}
        />
      )}
      {confirmDialog}
    </>
  );
}
