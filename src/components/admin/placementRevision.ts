import type { AdminWorld, WorldCard, WorldContentRef } from '@everme/api-types';
import { referenceId } from '@/lib/landscapeCollection';

export const placementLimit = 100;

// The original order belongs to the local edit. Only config is sent to the service.
export type PlacementDraft = AdminWorld & { basis?: WorldContentRef[] };

export function sameOrder(a: WorldContentRef[], b: WorldContentRef[]) {
  return a.length === b.length && a.every((ref, i) => referenceId(ref) === referenceId(b[i]));
}

export function reviseOrder(
  draft: PlacementDraft,
  items: WorldContentRef[],
  cards: WorldCard[] = draft.resolved,
): PlacementDraft {
  const current = new Map(cards.map((card) => [referenceId(card.reference), card]));
  return {
    basis: draft.basis ?? draft.config.items,
    config: { ...draft.config, items },
    resolved: items.flatMap((ref) => {
      const card = current.get(referenceId(ref));
      return card ? [card] : [];
    }),
  };
}

/** Only an unchanged prefix is safe to combine. A reason and proposal are
 * returned for review. Applying it never commits a write. */
export function comparePlacement(mine: PlacementDraft, saved: AdminWorld) {
  const { basis } = mine,
    changed = saved.config.items;
  if (saved.config.revision <= mine.config.revision || !basis || !sameOrder(basis, changed.slice(0, basis.length)))
    return { reason: 'changed' } as const;
  const known = new Set(mine.config.items.map(referenceId));
  const added = changed.slice(basis.length).filter((ref) => !known.has(referenceId(ref)));
  const items = [...mine.config.items, ...added];
  if (items.length > placementLimit) return { reason: 'full', excess: items.length - placementLimit } as const;
  // Respect source withdrawal. The older draft can contribute only local
  // additions that have no entry in the server's current selection.
  const onServer = new Set(changed.map(referenceId));
  const local = mine.resolved.filter((card) => !onServer.has(referenceId(card.reference)));
  const draft = reviseOrder(saved, items, [...saved.resolved, ...local]);
  return { reason: 'append', added: added.length, draft } as const;
}
