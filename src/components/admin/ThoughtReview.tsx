import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useAdminT } from '@/i18n/admin-i18n';
import { resourceDetail } from '@/data/resources';
import { AdminButton, AdminGlassCard } from './AdminGlass';
import { ManuscriptImage } from './ManuscriptImage';
import { draftOf, reconcileThought, type Choices, type Draft, type Field, type Reviewed } from './thoughtRevision';

interface Props {
  original: Reviewed;
  mine: Draft;
  apply: (revision: Reviewed, draft: Draft) => void;
  close: () => void;
}

const fieldLabels = {
  content: 'thoughts.content',
  images: 'thoughts.pictures.title',
  attach: 'thoughts.attach',
  origin: 'thoughts.sourceType',
  category: 'editor.side.category',
  tags: 'editor.side.tags',
};

function CompareValue({ field, draft }: { field: Field; draft: Draft }) {
  const { t } = useAdminT();
  if (field === 'images' && draft.images.length)
    return (
      <div className="adm-th-proof">
        {draft.images.map((image, i) => (
          <figure key={image.url}>
            <ManuscriptImage src={image.url} alt="" editing />
            <figcaption className="adm-meta">
              {i + 1} · {image.alt?.trim() ? image.alt : '—'}
            </figcaption>
          </figure>
        ))}
      </div>
    );
  let value = '';
  if (field === 'content' || field === 'category') value = draft[field];
  if (field === 'tags') value = draft.tags.join(' · ');
  if (field === 'origin' && draft.origin) {
    value = [
      t('origin.platform.' + draft.origin.platform),
      draft.origin.url,
      draft.origin.url ? t('thoughts.merge.' + (draft.origin.show_url ? 'visible' : 'hidden')) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (field === 'attach') {
    const a = draft.attach;
    if (a.type === 'record') value = [a.c.title, ...a.c.facts, a.c.ref.url].filter(Boolean).join(' · ');
    if (a.type === 'link') value = a.url;
    if (a.type === 'keep') value = [a.card.title, ...a.card.facts, a.card.href].filter(Boolean).join(' · ');
  }
  return <p className="adm-th-compare-value">{value || '—'}</p>;
}

function ReviewFields({ original, mine, apply, close, latest }: Props & { latest: Reviewed }) {
  const { t } = useAdminT();
  const [choices, setChoices] = useState<Choices>({});
  const saved = draftOf(latest);
  const { changes, next, ready } = reconcileThought(draftOf(original), mine, saved, choices);
  return (
    <>
      <h3>{t('thoughts.merge.title', { revision: latest.revision })}</h3>
      <p className="adm-meta">{t('thoughts.merge.hint')}</p>
      {changes.map(({ field, overlap }) => (
        <fieldset key={field} className="adm-th-compare-field">
          <legend>{t(fieldLabels[field])}</legend>
          <div className="adm-th-compare-pair">
            {(['mine', 'latest'] as const).map((side) => (
              <div key={side}>
                {overlap ? (
                  <AdminButton
                    size="sm"
                    type="button"
                    variant={choices[field] === side ? 'primary' : 'secondary'}
                    aria-pressed={choices[field] === side}
                    onClick={() => setChoices((old) => ({ ...old, [field]: side }))}
                  >
                    {t('thoughts.merge.' + side)}
                  </AdminButton>
                ) : (
                  <span className="adm-meta">{t('thoughts.merge.' + (side === 'mine' ? 'before' : 'adopt'))}</span>
                )}
                <CompareValue field={field} draft={side === 'mine' ? mine : saved} />
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      {!changes.length && <p className="adm-meta">{t('thoughts.merge.same')}</p>}
      <div className="adm-th-compare-actions">
        <AdminButton type="button" onClick={close}>
          {t('thoughts.merge.close')}
        </AdminButton>
        <AdminButton type="button" variant="primary" disabled={!ready} onClick={() => apply(latest, next)}>
          {t('thoughts.merge.apply')}
        </AdminButton>
      </div>
    </>
  );
}

export function ThoughtReview(props: Props) {
  const { t } = useAdminT();
  const panelRef = useRef<HTMLElement>(null);
  const query = useQuery({
    ...resourceDetail('thought:' + props.original.id),
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
  });
  const { data } = query;
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start' });
  }, [data?.item.revision]);
  return (
    <section className="adm-th-review" aria-label={t('thoughts.merge.region')} tabIndex={-1} ref={panelRef}>
      <AdminGlassCard>
        <div className="adm-th-compare">
          {query.isFetching ? (
            <output>{t('common.loading')}</output>
          ) : query.isError || !data?.thought || data.item.status === 'trashed' ? (
            <>
              <p role="alert">{t('thoughts.merge.failed')}</p>
              <div className="adm-th-compare-actions">
                <AdminButton type="button" onClick={props.close}>
                  {t('thoughts.merge.close')}
                </AdminButton>
                <AdminButton type="button" onClick={() => void query.refetch()}>
                  {t('thoughts.merge.retry')}
                </AdminButton>
              </div>
            </>
          ) : (
            <ReviewFields
              key={data.item.revision}
              {...props}
              latest={{ ...data.thought, revision: data.item.revision }}
            />
          )}
        </div>
      </AdminGlassCard>
    </section>
  );
}
