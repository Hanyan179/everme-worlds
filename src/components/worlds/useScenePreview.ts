// SPDX-License-Identifier: AGPL-3.0-only
import { useMemo } from 'react';
import { useAuth } from '@/contexts/auth';
import { useReadingPlan } from '@/data/readingPlan';
import type { ReadingRoom } from '@/lib/scenicReading';
import { cardKey, openingLines } from '@/lib/landscapeCollection';
import type { CollectionEdition } from '@/lib/worlds';
import { usePublicScenery, visitorKey } from './usePublicScenery';

export interface Invitation {
  key: string;
  title: string;
}

export function previewLine(title: string, fallback = '') {
  const line = openingLines(title).replace(/\s+/g, ' ');
  return line && !/^https?:\/\//i.test(line) ? line : fallback;
}

// Previews never bind a second set of objects to the canvas. The
// destination resolves the selected reference against its own edition.
export function useScenePreview(room: ReadingRoom, edition: CollectionEdition, enabled: boolean) {
  const { isOwner } = useAuth();
  const personal = enabled && edition === 'private' && isOwner;
  const publicView = usePublicScenery(room, enabled && edition === 'public');
  const plan = useReadingPlan(personal);
  const { place, look } = room;
  return useMemo(() => {
    if (!enabled) return;
    if (edition === 'private') {
      if (!personal || !plan.isSuccess || !plan.isFetchedAfterMount || plan.isFetching) return;
      return plan.data
        .items({ place, look })
        .map(({ entry }) => ({ key: cardKey(entry), title: previewLine(entry.title) }));
    }
    if (publicView.failed || publicView.pending || publicView.refreshing) return;
    return publicView.cards.map((card) => ({ key: visitorKey(card), title: previewLine(card.title, card.label) }));
  }, [
    place,
    look,
    enabled,
    edition,
    personal,
    plan.data,
    plan.isSuccess,
    plan.isFetchedAfterMount,
    plan.isFetching,
    publicView.refreshing,
    publicView.cards,
    publicView.failed,
    publicView.pending,
  ]);
}
