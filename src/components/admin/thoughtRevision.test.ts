import { expect, it } from 'vite-plus/test';
import { reconcileThought, signature, type Draft } from './thoughtRevision';

const draft: Draft = {
  content: 'First note',
  attach: { type: 'link', url: 'https://example.org/start' },
  category: 'Field notes',
  tags: ['A', 'B'],
  images: [
    { url: 'a', alt: 'A', width: null, height: null },
    { url: 'b', alt: 'B', width: null, height: null },
  ],
  origin: { platform: 'site', show_url: false, url: null },
};

it('keeps both disjoint edits without mutating either version', () => {
  const mine = { ...draft, content: 'New note', tags: ['X'] };
  const changed = {
    ...draft,
    images: [...draft.images].reverse(),
    origin: { platform: 'x' as const, url: null, show_url: false },
  };
  const result = reconcileThought(draft, mine, changed, {});
  expect(result.ready).toBe(true);
  expect(result.changes).toEqual([
    { field: 'images', overlap: false },
    { field: 'origin', overlap: false },
  ]);
  expect(result.next).toEqual({ ...mine, images: changed.images, origin: changed.origin });
  expect(mine.images[0].url).toBe('a');
  expect(changed.content).toBe('First note');
});
it('requires an explicit decision on each overlap, including image order, captions, and references', () => {
  const mine: Draft = {
    ...draft,
    content: 'typed here',
    attach: { type: 'none' },
    images: [...draft.images].reverse(),
  };
  const changed: Draft = {
    ...draft,
    content: 'typed there',
    attach: { type: 'link', url: 'https://example.org/end' },
    images: [{ ...draft.images[0], alt: 'another caption' }],
  };
  expect(reconcileThought(draft, mine, changed, {}).ready).toBe(false);
  expect(reconcileThought(draft, mine, changed, { content: 'mine', images: 'latest' }).ready).toBe(false);
  const result = reconcileThought(draft, mine, changed, { content: 'mine', images: 'latest', attach: 'mine' });
  expect(result.ready).toBe(true);
  expect(result.next).toEqual({ ...mine, images: changed.images });
});
it('skips identical edits, ignores tag ordering, and preserves a deliberate removal', () => {
  const edited = { ...draft, content: 'both sides', tags: ['B', 'A'] };
  const out = reconcileThought(draft, { ...edited, images: [] }, edited, {});
  expect(out.changes).toEqual([]);
  expect(out.next.images).toEqual([]);
  expect(signature(draft)).toBe(signature({ ...draft, tags: [...draft.tags].reverse() }));
});
