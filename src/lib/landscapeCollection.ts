import type { SceneCard, WorldCard, WorldContentRef, WorldLink, WorldStop } from '@everme/api-types';
import type { CollectionPlace } from './worlds';

// A private reader can also open its owner's standalone files. Keep those
// identifiers out of the visitor reference type and the publication API.
export type ReadingRef = WorldContentRef | { kind: 'image' | 'recording'; id: string };
export type ReadingCard = Omit<WorldCard, 'reference'> & { reference: ReadingRef };
export const isWorldReference = (ref: ReadingRef): ref is WorldContentRef =>
  ref.kind !== 'image' && ref.kind !== 'recording';
export function readingCard(row: SceneCard): ReadingCard {
  const { kind, id, title, summary } = row;
  let reference: ReadingRef;
  if (kind === 'document' || kind === 'thought') reference = { kind, id: Number(id) };
  else if (kind === 'image' || kind === 'recording' || kind === 'resource') reference = { kind, id };
  else throw new Error('Unknown scene resource');
  return { title, summary, reference, url: '/admin/resources?item=' + encodeURIComponent(row.key) };
}
export const placementCapacity: Record<CollectionPlace, { wide: number; portrait: number }> = {
  valley: { wide: 5, portrait: 3 },
  prairie: { wide: 6, portrait: 3 },
  coast: { wide: 5, portrait: 3 },
  alpine: { wide: 4, portrait: 3 },
  blackhole: { wide: 5, portrait: 3 },
  comet: { wide: 6, portrait: 3 },
  saturn: { wide: 5, portrait: 3 },
};
export const referenceId = (ref: ReadingRef) => ref.kind + ':' + String(ref.id);
export const stopKey = (stop: WorldStop) => stop.scene + '/' + referenceId(stop.reference);
export const linkKey = (link: WorldLink) => [stopKey(link.from), stopKey(link.to)].sort().join('|');
// A single visual hint is enough to recognise a destination before leaving the page.
const visualMotif: Record<CollectionPlace, number> = {
  coast: 1,
  comet: 2,
  alpine: 3,
  prairie: 4,
  valley: 5,
  saturn: 6,
  blackhole: 7,
};
export function destinationMotifs(
  place: CollectionPlace,
  cards: ReadingCard[],
  links: readonly WorldLink[],
  sceneFor?: (key: string) => CollectionPlace,
) {
  const marks = new Map<string, number>();
  for (const { from, to } of links) {
    if (!(to.scene in visualMotif)) continue;
    const key = referenceId(from.reference);
    if (from.scene !== (sceneFor?.(key) ?? place)) continue;
    if (!marks.has(key)) marks.set(key, visualMotif[to.scene as CollectionPlace]);
  }
  return cards.map((card) => marks.get(cardKey(card)) ?? 0);
}
export function pathsFrom(links: readonly WorldLink[], here: WorldStop) {
  const current = stopKey(here);
  return links
    .flatMap(({ from, to, caption }) => {
      if (stopKey(from) === current) return [{ next: to, caption, back: false }];
      if (stopKey(to) === current) return [{ next: from, caption, back: true }];
      return [];
    })
    .sort((a, b) => Number(a.back) - Number(b.back));
}
export const cardKey = (card: Pick<ReadingCard, 'reference'>) => referenceId(card.reference);

export { readingGroups } from '@/scenes/reading';
// Keep a whole thought in the scene whenever it fits. Long sources open in their own reading surface.
export function openingLines(source: string) {
  const text = source
    .trim()
    // The short preview of a document can begin with its Markdown
    // cover. Skip boilerplate alt text and keep the author's own words.
    .replace(/^!\[(?:封面|[Cc]over|(?:图片|圖片|[Ii]mage|[Pp]hoto|画像|이미지)\s*\d*)?\]\([^)]*(?:\)|$)\s*/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^> ?/gm, '')
    .replace(/\*\*/g, '')
    .trim();
  const first = text.split(/\n\s*\n/)[0] ?? '';
  if (Array.from(first).length <= 81) return first;
  const sentence = /^[\s\S]{12,82}?[。！？…](?:[”」])?(?=\s|$|[^。])/u.exec(first)?.[0];
  return sentence ?? Array.from(first).slice(0, 76).join('').trimEnd() + '…';
}
export function excerpt(card: ReadingCard) {
  const text = card.summary.trim();
  if (card.reference.kind === 'thought') return { title: '', body: openingLines(text || card.title) };
  const first = openingLines(text);
  const title = card.title.trim();
  const body = first.startsWith(title) ? openingLines(text.replace(/^#*\s*/, '').slice(title.length)) : first;
  return { title, body };
}
