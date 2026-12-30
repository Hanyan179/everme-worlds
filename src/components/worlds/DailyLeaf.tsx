// SPDX-License-Identifier: AGPL-3.0-only
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight } from 'lucide-react';
import { useAuth } from '@/contexts/auth';
import { dailyReviewQuery } from '@/data/dailyReviews';
import { rememberReview } from '@/store/timeLens';

// Mount only after an owner chooses one day. The clock needs no private
// source URL, device coverage, previous versions or attachment previews.
export function DailyLeaf({ day, revision }: { day: string; revision: number }) {
  const { isOwner, loading } = useAuth();
  const { t } = useTranslation();
  const read = useQuery({ ...dailyReviewQuery(day, revision), enabled: isOwner && !loading });
  if (!isOwner || loading) return null;
  if (read.isPending) return <output>{t('worlds.loading')}</output>;
  if (read.isError || read.data.stamp.day !== day || read.data.stamp.revision !== revision)
    return (
      <button type="button" onClick={() => void read.refetch()}>
        {t('worlds.retry')}
      </button>
    );
  const { body, note } = read.data.content;
  return (
    <div className="era-daily" dir="auto">
      <p>{body}</p>
      {note?.author && (
        <aside>
          <small>
            {t('worlds.era.assisted')} · {note.author}
          </small>
          <p>{note.text}</p>
        </aside>
      )}
      <Link to="/admin/daily" search={{ from: 'clock' }} onClick={() => rememberReview(day)}>
        {t('worlds.era.reviewDesk')}
        <ArrowUpRight size={14} aria-hidden />
      </Link>
    </div>
  );
}
