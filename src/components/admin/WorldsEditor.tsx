import { useState } from 'react';
import { Link, useNavigate, useRouterState } from '@tanstack/react-router';

import PlaceContents from './PlaceContents';
import { COLLECTION_PLACES, isCollectionPlace, isLandscapePlace, isWorldId, type CollectionEdition } from '@/lib/worlds';
import WorldConnections from './WorldConnections';
import { useQueryClient } from '@tanstack/react-query';
import type { WorldConfig, WorldId, WorldScene } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { worldDraftQuery, type WorldDraft } from '@/data/worlds';
import { EXPRESSION_PLACES, SCENE_PRESETS, WORLD_IDS, sourceScene } from '@/lib/worlds';
import { usePageDraft, useSectionPreviewing } from './pageDraft';
import { AdminSelect } from './AdminFields';
import {
  AdminTabs,
  AdminInput,
  AdminAccordion,
  AdminAccordionContent,
  AdminAccordionItem,
  AdminAccordionTrigger,
  AdminButton,
} from './AdminGlass';
import { SaveBar } from './pageEditorKit';
import AdminLoading from './AdminLoading';
import ContentPicker, { selectionKey } from './ContentPicker';


function WorldEditor({ id }: { id: WorldId }) {
  const { t } = useAdminT();
  const qc = useQueryClient();
  const preview = useSectionPreviewing();
  const [picking, setPicking] = useState(false);
  const query = worldDraftQuery(id);
  const normalize = (result: unknown): WorldDraft => ({
    ...(result as WorldConfig),
    resolved: page.draft?.resolved ?? [],
  });
  const page = usePageDraft(
    query,
    `/api/admin/pages/worlds/${id}`,
    normalize,
    t('profile.saved'),
    undefined,
    ({ revision, title, summary, scene, items }) => ({
      revision,
      title,
      summary,
      scene,
      items,
    }),
  );
  if (page.isPending) return <AdminLoading />;
  if (!page.draft) return <p role="alert">{t('profile.readError')}</p>;
  const { items, resolved, scene, title } = page.draft;
  const ref = items.at(0);
  const card = ref && resolved.find((c) => selectionKey(c.reference) === selectionKey(ref));
  const label = !ref
    ? t('profile.worlds.empty')
    : !card
      ? t('profile.unavailable')
      : card.reference.kind === 'page'
        ? t('profile.worlds.profile')
        : card.title;
  const fixedScene = sourceScene(id, ref);
  const selectedScene = fixedScene ?? scene ?? (id === 'earth' ? 'home' : id);
  if (preview)
    return (
      <section className="adm-form pg-editor">
        <p className="adm-meta">{t(`profile.worlds.scenes.${selectedScene}`)}</p>
        <h2>{label}</h2>
        {card?.summary && <p>{card.summary}</p>}
      </section>
    );
  return (
    <div className="adm-form pg-editor">
      <fieldset className="profile-entries adm-sheet portal-settings" disabled={page.saving}>
        <h2>{t('console.portal')}</h2>
        <label className="adm-field">
          <span className="adm-caps">{t('profile.title')}</span>
          <AdminInput maxLength={80} value={title} onChange={(e) => page.set({ title: e.target.value })} />
        </label>
        {fixedScene ? (
          <div className="adm-row">
            <span>{t('profile.worlds.scene')}</span>
            <b>{t(`profile.worlds.scenes.${selectedScene}`)}</b>
          </div>
        ) : (
          <div className="adm-field">
            <AdminSelect
              label={t('profile.worlds.scene')}
              showLabel
              value={selectedScene}
              options={Object.keys(SCENE_PRESETS).map((key) => ({
                value: key,
                label: t(`profile.worlds.scenes.${key}`),
              }))}
              onChange={(value) => page.set({ scene: value as WorldScene })}
            />
          </div>
        )}
        {(id === 'earth' || id === 'comet') && (
          <AdminAccordion variant="tiles" defaultValue={[]} className="w-full">
            <AdminAccordionItem value="expressions">
              <AdminAccordionTrigger>{t('profile.worlds.expressionTypes')}</AdminAccordionTrigger>
              <AdminAccordionContent>
                <dl className="profile-entries">
                  {Object.entries(EXPRESSION_PLACES).map(([place, type]) => (
                    <div key={type} className="adm-row">
                      <div className="adm-row-main">
                        {isLandscapePlace(place) ? (
                          <>
                            <dt>
                              <b>{t(`profile.worlds.scenes.${place}`)}</b>
                            </dt>
                            <dd className="adm-meta">{t(`profile.worlds.objects.${place}`)}</dd>
                          </>
                        ) : (
                          <>
                            <dt>
                              <b>{t(`profile.worlds.expressions.${type}.name`)}</b> ·{' '}
                              {t(`profile.worlds.scenes.${place}`)}
                            </dt>
                            <dd className="adm-meta">{t(`profile.worlds.expressions.${type}.question`)}</dd>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </dl>
              </AdminAccordionContent>
            </AdminAccordionItem>
          </AdminAccordion>
        )}
        <h2>{t('console.binding')}</h2>
        <p className="adm-form-note">
          {t(
            id === 'comet' && ref?.kind === 'product' && items.length === 1
              ? 'profile.worlds.fleetHint'
              : 'profile.worlds.hint',
          )}
        </p>
        <div className="adm-row">
          <div className="adm-row-main">
            <b>{label}</b>
            {ref && ref.kind !== 'page' && <p className="adm-meta">{t(`profile.kinds.${ref.kind}`)}</p>}
          </div>
          <AdminButton aria-expanded={picking} onClick={() => setPicking(!picking)}>
            {t(picking ? 'profile.worlds.cancel' : ref ? 'profile.worlds.replace' : 'profile.worlds.choose')}
          </AdminButton>
          {ref && (
            <AdminButton
              onClick={() => {
                page.set({ items: [], resolved: [] });
                setPicking(false);
              }}
            >
              {t('profile.worlds.unbind')}
            </AdminButton>
          )}
        </div>
        {items.length > 1 && <p className="adm-form-note">{t('profile.worlds.legacy', { count: items.length })}</p>}
        {picking && (
          <ContentPicker
            scope="worlds"
            max={1}
            single
            excluded={ref ? [ref] : []}
            onAdd={(choices) => {
              const choice = choices.at(0);
              if (!choice) return;
              page.set({ items: [choice.reference], resolved: [choice] });
              setPicking(false);
            }}
          />
        )}
      </fieldset>
      <SaveBar
        dirty={page.dirty}
        saving={page.saving}
        onReset={page.reset}
        onSave={async () => {
          await page.save();
          await Promise.all([
            qc.invalidateQueries({ queryKey: ['worlds'] }),
            qc.invalidateQueries({ queryKey: query.queryKey }),
          ]);
        }}
      />
    </div>
  );
}
type Mode = 'places' | 'links' | 'portals';
export default function WorldsEditor() {
  const { t } = useAdminT();
  const navigate = useNavigate();
  const section = useRouterState({ select: (s) => s.location.hash });
  const preset = section.replace(/^(private|public)-/, '');
  const portal = section.replace(/^portal-/, '');
  const mode: Mode = preset === 'links' ? 'links' : isCollectionPlace(preset) ? 'places' : 'portals';
  const edition: CollectionEdition = section.startsWith('public-') ? 'public' : 'private';
  const place = isCollectionPlace(preset) ? preset : undefined;
  const id = isWorldId(portal) ? portal : 'earth';
  const show = (hash: string) =>
    void navigate({
      to: '/admin/pages',
      search: { tab: 'worlds' },
      hash,
      replace: true,
      resetScroll: false,
      hashScrollIntoView: false,
    });
  return (
    <div className="adm-form pg-editor">
      {place && (
        <AdminSelect
          showLabel
          label={t('profile.worlds.paths.places')}
          value={place}
          options={COLLECTION_PLACES.map((value) => ({ value, label: t('profile.worlds.scenes.' + value) }))}
          onChange={(value) => {
            if (isCollectionPlace(value)) show(edition + '-' + value);
          }}
        />
      )}
      {mode !== 'portals' && (
        <AdminTabs<CollectionEdition>
          value={edition}
          onValueChange={(value) => show(value + '-' + (place ?? 'links'))}
          aria-label={t('profile.worlds.edition')}
          options={(['private', 'public'] as const).map((value) => ({ value, label: t('profile.worlds.' + value) }))}
        />
      )}
      {mode === 'links' ? (
        <WorldConnections edition={edition} key={edition} />
      ) : place ? (
        <PlaceContents key={place + edition} place={place} edition={edition} />
      ) : (
        <>
          <AdminSelect
            showLabel
            label={t('profile.worlds.space')}
            value={id}
            onChange={(value) => {
              if (isWorldId(value)) show('portal-' + value);
            }}
            options={WORLD_IDS.map((value) => ({ value, label: t('profile.worlds.names.' + value) }))}
          />
          {id === 'earth' && (
            <div className="place-curation-tools">
              <AdminButton asChild size="sm">
                <Link to="/admin/pages" search={{ tab: 'about' }} hash="study">
                  {t('profile.worlds.room.title')}
                </Link>
              </AdminButton>
            </div>
          )}
          <WorldEditor key={id} id={id} />
        </>
      )}
    </div>
  );
}
