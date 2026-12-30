import { describe, expect, it } from 'vite-plus/test';
import { pathsFrom } from './landscapeCollection';
import { trialCards, trialKey, trialLinks } from './sceneTrial';
import { COLLECTION_PLACES, isCollectionPlace, trialHref, trialSize, type CollectionPlace } from './worlds';

describe('owner rehearsal', () => {
  it('keeps an empty scene distinct from an invalid request, and only links to the owner view', () => {
    for (const sample of [0, '0', 1, '12', 100, '100']) expect(trialSize(sample)).toBe(Number(sample));
    for (const invalid of [-1, 101, '3.2', 3.2, '01', '', undefined, true, {}, [1]])
      expect(trialSize(invalid)).toBeUndefined();
    expect(trialHref('coast', 0, 'look-night-drift')).toBe(
      '/worlds/earth?place=coast&edition=private&look=look-night-drift&sample=0',
    );
    expect(() => trialHref('alpine', 101)).toThrow(RangeError);
  });
  it('threads the same numbered object through seven settings without any source URLs or real bookmarks', () => {
    const cards = trialCards('Light', 'From here');
    expect(cards).toHaveLength(100);
    expect(cards.every((card) => !card.url)).toBe(true);
    const visited = new Set<CollectionPlace>();
    let place: CollectionPlace = 'valley';
    const item = cards[94].reference;
    while (!visited.has(place)) {
      visited.add(place);
      expect(trialKey(place)).not.toBe(place + 'private');
      const route = pathsFrom(trialLinks(place, cards, 'Go'), { scene: place, reference: item });
      expect(route).toHaveLength(1);
      const dest = route[0].next;
      expect(dest.reference).toEqual(item);
      if (!isCollectionPlace(dest.scene)) throw Error('Unknown destination');
      place = dest.scene;
    }
    expect(place).toBe('valley');
    expect(visited).toEqual(new Set(COLLECTION_PLACES));
  });
});
