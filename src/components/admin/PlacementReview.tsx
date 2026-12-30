import { useEffect, useRef, useState } from 'react';
import type { AdminWorld } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { referenceId } from '@/lib/landscapeCollection';
import { AdminButton, AdminGlassCard } from './AdminGlass';
import { comparePlacement, type PlacementDraft } from './placementRevision';

interface Props {
  mine: PlacementDraft;
  saved: AdminWorld;
  preview: boolean;
  accept: (draft: PlacementDraft) => void;
}
export default function PlacementReview({ mine, saved, preview, accept }: Props) {
  const { t } = useAdminT();
  const noticeRef = useRef<HTMLDivElement>(null);
  const plan = comparePlacement(mine, saved);
  const titles = (data: AdminWorld) => {
    const cards = new Map(data.resolved.map((c) => [referenceId(c.reference), c.title]));
    return data.config.items.map((ref) => cards.get(referenceId(ref)) ?? t('profile.unavailable'));
  };
  const local = titles(mine),
    latest = titles(saved);
  const [all, setAll] = useState(false);
  const count = Math.max(local.length, latest.length);
  const changes = Array.from({ length: count }, (_, i) => {
    const a = mine.config.items.at(i),
      b = saved.config.items.at(i);
    const left = a ? referenceId(a) : '';
    const right = b ? referenceId(b) : '';
    return { key: left + '|' + right, differs: left !== right };
  });
  const changed = changes.filter((c) => c.differs).length;
  useEffect(() => {
    noticeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }, [saved.config.revision]);
  return (
    <AdminGlassCard>
      <div className="placement-review" ref={noticeRef}>
        <div role="alert">
          <b>{t('profile.worlds.review.title', { revision: saved.config.revision })}</b>
          <p className="adm-form-note">
            {plan.reason === 'changed'
              ? t('profile.worlds.review.changed')
              : plan.reason === 'full'
                ? t('profile.worlds.review.full', { count: plan.excess })
                : plan.added
                  ? t('profile.worlds.review.append', { count: plan.added })
                  : t('profile.worlds.review.none')}
          </p>
        </div>
        {count > 0 && (
          <details>
            <summary>{t('profile.worlds.review.compare', { count: changed })}</summary>
            {changed < count && (
              <AdminButton size="sm" variant="ghost" aria-pressed={all} onClick={() => setAll(!all)}>
                {t(all ? 'profile.worlds.review.only' : 'profile.worlds.review.all')}
              </AdminButton>
            )}
            <div className="placement-diff">
              <table>
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">{t('profile.worlds.review.local')}</th>
                    <th scope="col">{t('profile.worlds.review.saved')}</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map(({ key, differs }, i) => {
                    if (!all && !differs) return null;
                    return (
                      <tr key={key} data-change={differs}>
                        <th scope="row">{i + 1}</th>
                        <td>{local[i] ?? '—'}</td>
                        <td>{latest[i] ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </details>
        )}
        {plan.reason === 'append' && !preview && (
          <AdminButton size="sm" onClick={() => accept(plan.draft)}>
            {t('profile.worlds.review.keep')}
          </AdminButton>
        )}
      </div>
    </AdminGlassCard>
  );
}
