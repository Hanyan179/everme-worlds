import type { AdminWorld, WorldContentRef } from '@everme/api-types';
import { describe, expect, it } from 'vite-plus/test';
import { comparePlacement, reviseOrder } from './placementRevision';

const doc = (id: number): WorldContentRef => ({ kind: 'document', id });
function draft(revision: number, items: WorldContentRef[]): AdminWorld {
  return {
    config: { items, revision, title: '', summary: '' },
    resolved: items.map((reference, i) => ({ reference, title: 'sample ' + i, summary: '', url: '' })),
  };
}
describe('An editor and another client maintain one collection', () => {
  it('preserves local order and removals, appending only new references from a newer version', () => {
    const base = draft(3, [doc(1), doc(2), doc(3)]);
    const song: WorldContentRef = { kind: 'thought', id: 4 };
    const mine = reviseOrder(base, [doc(2), song, doc(1)], draft(3, [doc(2), song, doc(1)]).resolved);
    const change = reviseOrder(mine, [song, doc(2), doc(1)]);
    const remote = draft(4, [...base.config.items, doc(4), song, doc(5)]);
    remote.config.title = 'Edited elsewhere';
    const plan = comparePlacement(change, remote);
    expect(plan.reason).toBe('append');
    if (plan.reason !== 'append') throw Error('Expected an order to review');
    expect(plan.added).toBe(2);
    expect(plan.draft.config).toEqual({ ...remote.config, items: [song, doc(2), doc(1), doc(4), doc(5)] });
    expect(change.config.revision).toBe(3);
    expect(remote.config.items).toHaveLength(6);
    expect(comparePlacement(plan.draft, draft(5, [...remote.config.items, doc(6)]))).toMatchObject({
      reason: 'append',
      added: 1,
    });
  });
  it('does not restore withdrawn items from an old preview', () => {
    const base = draft(1, [doc(1), doc(2)]);
    const latest = draft(2, [doc(1), doc(2), doc(3)]);
    latest.resolved.shift();
    const plan = comparePlacement(reviseOrder(base, [doc(2), doc(1)]), latest);
    if (plan.reason !== 'append') throw Error('Expected an order to review');
    expect(plan.draft.resolved.map((c) => c.reference)).toEqual([doc(2), doc(3)]);
  });
  it('refuses to replay onto a removal, a reordered list or an older revision', () => {
    const base = draft(3, [doc(1), doc(2), doc(3)]);
    const mine = reviseOrder(base, [doc(2), doc(1), doc(3)]);
    for (const saved of [draft(4, [doc(1), doc(2)]), draft(4, [doc(3), doc(1), doc(2)]), draft(2, base.config.items)]) {
      expect(comparePlacement(mine, saved)).toEqual({ reason: 'changed' });
    }
    expect(comparePlacement(base, draft(4, [...base.config.items, doc(5)]))).toEqual({ reason: 'changed' });
  });
  it('never truncates an over-capacity proposal', () => {
    const all = Array.from({ length: 99 }, (_, i) => doc(i + 1));
    const mine = reviseOrder(draft(1, all), [...all, doc(101)]);
    expect(comparePlacement(mine, draft(2, [...all, doc(100)]))).toEqual({ reason: 'full', excess: 1 });
  });
});
