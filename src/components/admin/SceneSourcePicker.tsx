import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { SceneSource, WorldCard, WorldContentRef } from '@everme/api-types';
import type { CollectionPlace, CollectionEdition } from '@/lib/worlds';
import { adminTagsQueryOptions } from '@/data/adminData';
import { sourceQuery, saveSource } from '@/data/sceneSource';
import { useAdminT } from '@/i18n/admin-i18n';
import ContentPicker from './ContentPicker';
import { AdminButton } from './AdminGlass';
import { toast } from './adminToast';

interface Props {
  place: CollectionPlace;
  edition: CollectionEdition;
  max: number;
  excluded: WorldContentRef[];
  onAdd: (items: WorldCard[]) => void;
}

export default function SceneSourcePicker(props: Props) {
  const { t } = useAdminT();
  const source = useQuery(sourceQuery(props.place, props.edition));
  const tags = useQuery(adminTagsQueryOptions);
  if (source.isPending || tags.isPending) return <output>{t('common.loading')}</output>;
  if (!source.data || !tags.data)
    return (
      <div role="alert">
        {t('profile.readError')}{' '}
        <AdminButton
          size="sm"
          onClick={() => {
            void source.refetch();
            void tags.refetch();
          }}
        >
          {t('resources.reloadSource')}
        </AdminButton>
      </div>
    );
  return <Loaded {...props} initial={source.data} options={tags.data} />;
}

function Loaded({
  place,
  edition,
  initial,
  options,
  ...picker
}: Props & { initial: SceneSource; options: { id: number; name: string }[] }) {
  const { t } = useAdminT();
  const client = useQueryClient();
  // Keep the revision paired with what was loaded, even after a focus refetch.
  const [saved, setSaved] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const names = new Map(options.map((tag) => [tag.id, tag.name]));
  const ids = new Map(options.map((tag) => [tag.name, tag.id]));
  const selected = saved.tag_ids.flatMap((id) => names.get(id) ?? []);
  const missing = selected.length !== saved.tag_ids.length;
  const persist = async (next: SceneSource) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const value = await saveSource(place, edition, next);
      client.setQueryData(sourceQuery(place, edition).queryKey, value);
      setSaved(value);
      toast.success(t('resources.saved'));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('resources.saveError'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <ContentPicker
      scope="worlds"
      omitProfile
      privateSelection={edition === 'private'}
      {...picker}
      defaults={{ kind: saved.kind, media: saved.media, tags: selected, tag_mode: saved.match_any ? 'any' : 'all' }}
      sourceActions={({ kind, media, tags, tag_mode }, reset) => {
        const next = {
          kind,
          media,
          revision: saved.revision,
          tag_ids: tags.map((name) => ids.get(name) ?? -1),
          match_any: tag_mode === 'any',
        };
        const same =
          kind === saved.kind &&
          media === saved.media &&
          next.match_any === saved.match_any &&
          JSON.stringify(next.tag_ids) === JSON.stringify(saved.tag_ids);
        return (
          <>
            <div className="selection-tools">
              <span className="adm-meta">{t('resources.sourceHint')}</span>
              <AdminButton
                size="sm"
                variant="ghost"
                disabled={busy || (!kind && !media && !tags.length)}
                onClick={reset}
              >
                {t('resources.reset')}
              </AdminButton>
              <AdminButton
                size="sm"
                loading={busy}
                disabled={same || next.tag_ids.includes(-1)}
                onClick={() => void persist(next)}
              >
                {t('resources.saveSource')}
              </AdminButton>
            </div>
            {missing && <p role="alert">{t('resources.missingTag')}</p>}
            {error && <p role="alert">{error}</p>}
          </>
        );
      }}
    />
  );
}
