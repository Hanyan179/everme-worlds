import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AdminWorldLinks, AtlasEntry, WorldLink, WorldStop } from '@everme/api-types';
import { ArrowRight } from 'lucide-react';
import { useAdminT } from '@/i18n/admin-i18n';
import { useConfirm } from '@/hooks/useConfirm';
import { linksDraftQuery, linksEditUrl, visibleLinkKeys } from '@/data/worlds';
import { COLLECTION_PLACES, isCollectionPlace, type CollectionEdition, type CollectionPlace } from '@/lib/worlds';
import { cardKey, linkKey, referenceId, stopKey } from '@/lib/landscapeCollection';
import { moveTo, usePageDraft, useSectionPreviewing } from './pageDraft';
import { AdminSelect } from './AdminFields';
import {
  AdminButton,
  AdminSearchInput,
  AdminInput,
  AdminDialog,
  AdminDialogContent,
  AdminDialogHeader,
  AdminDialogTitle,
  AdminDialogDescription,
  AdminDialogFooter,
} from './AdminGlass';
import { SaveBar } from './pageEditorKit';
import SceneOrder from './SceneOrder';
import AdminLoading from './AdminLoading';
import './PlaceContents.css';

interface Chosen {
  scene: CollectionPlace;
  item: string;
}
type Inventory = Map<CollectionPlace, AtlasEntry[]>;
function End({
  label,
  value,
  onChange,
  inventory,
}: {
  label: string;
  value: Chosen;
  onChange: (v: Chosen) => void;
  inventory: Inventory;
}) {
  const { t } = useAdminT();
  const [needle, setNeedle] = useState('');
  const available = inventory.get(value.scene) ?? [];
  const match = needle.trim().toLocaleLowerCase();
  const filtered = available.filter(
    (c) => !match || cardKey(c) === value.item || c.title.toLocaleLowerCase().includes(match),
  );
  const ready = available.length > 0;
  return (
    <div className="path-end">
      <AdminSelect
        showLabel
        label={label}
        value={value.scene}
        options={COLLECTION_PLACES.map((p) => ({
          value: p,
          label: t('profile.worlds.scenes.' + p) + ' · ' + (inventory.get(p)?.length ?? 0),
        }))}
        onChange={(scene) => {
          if (isCollectionPlace(scene)) {
            setNeedle('');
            onChange({ scene, item: '' });
          }
        }}
      />
      {available.length > 8 && (
        <AdminSearchInput
          fullWidth
          placeholder={t('profile.worlds.search')}
          value={needle}
          onValueChange={setNeedle}
          label={t('profile.worlds.search')}
        />
      )}
      <AdminSelect
        label={label + ' · ' + t('profile.worlds.choose')}
        value={value.item}
        disabled={!ready || filtered.length === 0}
        placeholder={t(
          !ready ? 'profile.worlds.paths.empty' : !filtered.length ? 'curation.noResults' : 'profile.worlds.choose',
        )}
        options={filtered.map((c) => ({ value: cardKey(c), label: c.title }))}
        onChange={(item) => onChange({ ...value, item })}
      />
    </div>
  );
}
function getStop(inventory: Inventory, choice: Chosen): WorldStop | undefined {
  const ref = inventory.get(choice.scene)?.find((c) => cardKey(c) === choice.item)?.reference;
  if (ref) return { scene: choice.scene, reference: ref };
}
export default function WorldConnections({ edition }: { edition: CollectionEdition }) {
  const { t } = useAdminT();
  const qc = useQueryClient(),
    preview = useSectionPreviewing();
  const { confirm, confirmDialog } = useConfirm();
  const query = linksDraftQuery(edition);
  const page = usePageDraft(
    query,
    linksEditUrl(edition),
    (v) => ({ config: (v as AdminWorldLinks).config, choices: qc.getQueryData(query.queryKey)?.choices ?? [] }),
    t('profile.saved'),
    undefined,
    (v) => v.config,
  );
  const [from, setFrom] = useState<Chosen>({ scene: 'valley', item: '' });
  const [to, setTo] = useState<Chosen>({ scene: 'comet', item: '' });
  const [caption, setCaption] = useState('');
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [openedAt, setOpenedAt] = useState(0);
  const choices = page.draft?.choices;
  const { inventory, labels } = useMemo(() => {
    const inventory: Inventory = new Map(),
      labels = new Map<string, string>();
    for (const { scene, items } of choices ?? []) {
      if (!isCollectionPlace(scene)) continue;
      inventory.set(scene, items);
      const name = t('profile.worlds.scenes.' + scene);
      for (const { reference, title } of items) labels.set(stopKey({ scene, reference }), name + ' · ' + title);
    }
    return { inventory, labels };
  }, [choices, t]);
  const savedPaths = page.draft?.config.links;
  const index = useMemo(
    () =>
      (savedPaths ?? []).map((link, i) => {
        const a = labels.get(stopKey(link.from)),
          b = labels.get(stopKey(link.to));
        return {
          link,
          i,
          a,
          b,
          key: linkKey(link),
          label: link.caption,
          start: a && b ? link.from : undefined,
          next: link.to,
          terms: [link.caption, a, b].join('\n').toLocaleLowerCase(),
        };
      }),
    [savedPaths, labels],
  );
  if (page.isPending) return <AdminLoading />;
  if (!page.draft) return <p role="alert">{t('profile.readError')}</p>;
  const { config } = page.draft;
  const { links } = config;
  const left = getStop(inventory, from),
    right = getStop(inventory, to);
  const current = left && right ? { from: left, to: right, caption: caption.trim() } : null;
  const selectedPair = current ? linkKey(current) : null;
  const duplicate = selectedPair && index.some((row) => row.i !== editing && row.key === selectedPair);
  const stale = editing !== null && openedAt !== config.revision;
  const valid =
    !stale &&
    current &&
    stopKey(current.from) !== stopKey(current.to) &&
    current.caption &&
    current.caption.length <= 120 &&
    !duplicate;
  const update = (next: WorldLink[]) => page.set({ config: { ...config, links: next } });
  const clear = () => {
    setEditing(null);
    setCaption('');
    setFrom({ ...from, item: '' });
    setTo({ ...to, item: '' });
  };
  const change = (link: WorldLink, i: number) => {
    if (!isCollectionPlace(link.from.scene) || !isCollectionPlace(link.to.scene)) return;
    setFrom({ scene: link.from.scene, item: referenceId(link.from.reference) });
    setTo({ scene: link.to.scene, item: referenceId(link.to.reference) });
    setCaption(link.caption);
    setOpenedAt(config.revision);
    setEditing(i);
  };
  const needle = filter.trim().toLocaleLowerCase();
  const rows = index.filter(({ start, terms }) => (!preview || !!start) && (!needle || terms.includes(needle)));
  return (
    <>
      <fieldset className="profile-entries place-curation" disabled={page.saving}>
        <p className="adm-form-note">{t('profile.worlds.paths.' + edition)}</p>
        <div className="place-curation-tools">
          <span className="adm-meta">{t('profile.worlds.paths.count', { count: links.length })}</span>
          {!preview && (
            <AdminButton
              disabled={links.length >= 700}
              onClick={() => {
                setOpenedAt(config.revision);
                setEditing('new');
              }}
            >
              {t('profile.worlds.paths.new')}
            </AdminButton>
          )}
          {(links.length > 5 || filter) && (
            <AdminSearchInput
              label={t('profile.worlds.paths.lookup')}
              placeholder={t('profile.worlds.paths.lookup')}
              value={filter}
              onValueChange={setFilter}
            />
          )}
        </div>
        {!preview && (
          <AdminDialog
            open={editing !== null}
            onOpenChange={(open) => {
              if (!open) clear();
            }}
          >
            <AdminDialogContent size="lg">
              <AdminDialogHeader>
                <AdminDialogTitle>
                  {t(editing === 'new' ? 'profile.worlds.paths.new' : 'profile.worlds.paths.edit')}
                </AdminDialogTitle>
                <AdminDialogDescription>
                  {t('profile.worlds.' + edition)} · {t('profile.worlds.paths.stage')}
                </AdminDialogDescription>
              </AdminDialogHeader>
              <div className="path-setup">
                <div className="path-ends">
                  <End label={t('profile.worlds.paths.from')} inventory={inventory} value={from} onChange={setFrom} />
                  <ArrowRight size={16} aria-hidden />
                  <End label={t('profile.worlds.paths.to')} inventory={inventory} value={to} onChange={setTo} />
                </div>
                <label className="adm-field">
                  <span className="adm-caps">{t('profile.worlds.paths.caption')}</span>
                  <AdminInput
                    value={caption}
                    maxLength={120}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder={t('profile.worlds.paths.example')}
                  />
                </label>
                {duplicate && (
                  <span className="adm-meta" role="alert">
                    {t('profile.worlds.paths.duplicate')}
                  </span>
                )}
                {stale && (
                  <span className="adm-meta" role="alert">
                    {t('profile.worlds.paths.stale')}
                  </span>
                )}
              </div>
              <AdminDialogFooter>
                <AdminButton variant="ghost" onClick={clear}>
                  {t('profile.worlds.cancel')}
                </AdminButton>
                <AdminButton
                  variant="primary"
                  disabled={!valid}
                  onClick={() => {
                    if (!current || !valid) return;
                    update(
                      editing === 'new'
                        ? [...links, current]
                        : links.map((link, i) => (editing === i ? current : link)),
                    );
                    clear();
                    setFilter('');
                  }}
                >
                  {t(editing === 'new' ? 'profile.worlds.paths.add' : 'profile.worlds.paths.update')}
                </AdminButton>
              </AdminDialogFooter>
            </AdminDialogContent>
          </AdminDialog>
        )}
        <SceneOrder
          id={'links' + edition}
          rows={rows}
          total={links.length}
          revision={config.revision}
          edition={edition}
          dirty={page.dirty}
          preview={preview}
          reorder={(from, to) => update(moveTo(links, from, to))}
          remove={({ i }) => update(links.filter((_, index) => index !== i))}
        >
          {({ link, i, a, b }) => (
            <>
              <div className="adm-row-main">
                <b>{link.caption}</b>
                <p className="adm-meta">
                  {a ?? t('profile.unavailable')} → {b ?? t('profile.unavailable')}
                </p>
                {(!a || !b) && <p className="adm-meta">{t('profile.worlds.paths.inactive')}</p>}
              </div>
              {!preview && (
                <AdminButton size="sm" variant="ghost" onClick={() => change(link, i)}>
                  {t('profile.worlds.paths.edit')}
                </AdminButton>
              )}
            </>
          )}
        </SceneOrder>
        {!rows.length && filter && <p className="adm-meta">{t('curation.noResults')}</p>}
      </fieldset>
      {!preview && (
        <SaveBar
          cleanLabel={t(edition === 'private' ? 'pages.privateSaved' : 'pages.visitorSaved')}
          dirty={page.dirty && editing === null}
          saving={page.saving || page.saveState === 'saving'}
          pendingLabel={
            page.saveState ? t(page.saveState === 'failed' ? 'common.autoFailed' : 'common.saving') : undefined
          }
          onReset={() => {
            page.reset();
            clear();
            setFilter('');
          }}
          onSave={async () => {
            if (
              edition === 'public' &&
              !(await confirm({
                title: t('profile.worlds.confirmPublic'),
                description: t('profile.worlds.paths.public'),
                confirmLabel: t('common.save'),
                cancelLabel: t('profile.worlds.cancel'),
              }))
            )
              return;
            await page.save();
            await Promise.all([
              qc.invalidateQueries({ queryKey: query.queryKey }),
              qc.invalidateQueries({ queryKey: visibleLinkKeys(edition) }),
            ]);
          }}
        />
      )}
      {confirmDialog}
    </>
  );
}
