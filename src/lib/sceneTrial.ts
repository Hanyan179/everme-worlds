import type { WorldCard, WorldLink } from '@everme/api-types';
import type { CollectionPlace } from './worlds';

// One loop follows the same number through all seven settings. Samples never resolve a database record.
const next: Record<CollectionPlace, CollectionPlace> = {
  valley: 'comet',
  comet: 'prairie',
  prairie: 'coast',
  coast: 'saturn',
  saturn: 'alpine',
  alpine: 'blackhole',
  blackhole: 'valley',
};

export const trialKey = (place: CollectionPlace) => 'sample/' + place;

export function trialCards(carrier: string, story: string): WorldCard[] {
  return Array.from({ length: 100 }, (_, i) => ({
    reference: { kind: 'resource', id: 'trial-' + (i + 1) },
    title: carrier + ' · ' + String(i + 1).padStart(2, '0'),
    summary: story,
    url: '',
  }));
}

export function trialLinks(place: CollectionPlace, cards: WorldCard[], caption: string): WorldLink[] {
  return cards.map(({ reference }) => ({
    from: { scene: place, reference },
    to: { scene: next[place], reference },
    caption,
  }));
}
