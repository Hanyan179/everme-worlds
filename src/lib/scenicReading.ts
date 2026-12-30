// SPDX-License-Identifier: AGPL-3.0-only
import type { AtlasEntry, PersonalAtlas, WorldLink, WorldLinkEditor, WorldStop } from '@everme/api-types';
import { collectionScene, isCollectionPlace, type CollectionPlace } from './worlds';
import type { LookId } from '@/scenes/catalog';
import { cardKey, linkKey, referenceId, stopKey } from './landscapeCollection';

export interface ReadingRoom {
  place: CollectionPlace;
  look?: LookId;
}
interface Selection extends ReadingRoom {
  source: CollectionPlace;
  entry: AtlasEntry;
}
export const focusKey = (room: ReadingRoom, edition: string) => (room.look ?? room.place) + edition;
export function sameRoom(a: ReadingRoom, b: ReadingRoom) {
  return a.place === b.place && a.look === b.look;
}

// The owner's catalogue and edges are the existing editorial decisions.
// A document may be explicitly placed in several rooms. Count its source
// once, but preserve each placement and its links. A repeated product or
// song still has one primary room. Never infer a route from the prose.
export function readingPlan(catalog: WorldLinkEditor) {
  const links = catalog.config.links;
  const destinations = new Map<string, Selection>();
  const selected = new Set<string>();
  const outgoing = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  for (const group of catalog.choices)
    for (const item of group.items) selected.add(stopKey({ scene: group.scene, reference: item.reference }));
  const join = (index: Map<string, Set<string>>, from: WorldStop, to: WorldStop) => {
    const k = stopKey(from);
    if (!index.has(k)) index.set(k, new Set());
    index.get(k)?.add(to.scene);
  };
  for (const edge of links) {
    if (!selected.has(stopKey(edge.from)) || !selected.has(stopKey(edge.to))) continue;
    join(outgoing, edge.from, edge.to);
    join(incoming, edge.to, edge.from);
  }
  function assign(source: CollectionPlace, entry: AtlasEntry): ReadingRoom {
    const { reference } = entry;
    const key = stopKey({ scene: source, reference });
    const to = outgoing.get(key),
      from = incoming.get(key);
    // A project is a work wherever the author referred to it. The meadow
    // keeps brief ideas, not a second gallery of the same products.
    if (reference.kind === 'product') return { place: 'comet' };
    if (source === 'valley') {
      if (reference.kind === 'thought') return { place: 'prairie' };
      // Questions leading to a source form a separate reading path from
      // the starting points of a new work.
      if (to?.has('blackhole') && !to.has('comet')) return { place: 'saturn', look: 'look-stars' };
    }
    if (source === 'alpine' && reference.kind === 'document') {
      if (to?.has('coast')) return { place: 'coast' };
      if (from?.has('blackhole') && to?.has('comet')) return { place: 'prairie', look: 'look-daybreak' };
    }
    if (source === 'blackhole' && reference.kind === 'document' && from?.has('alpine'))
      return { place: 'alpine', look: 'look-ink-flight' };
    // The old archive is still an editorial source. A reader finds
    // reference material in the wood, leaving the lens for dated events.
    if (source === 'blackhole') return { place: 'valley', look: 'look-forest' };
    if (source === 'coast' && reference.kind === 'thought' && selected.has(stopKey({ scene: 'saturn', reference })))
      return { place: 'coast', look: 'look-night-drift' };
    if (source === 'saturn') {
      if (reference.kind === 'thought' && selected.has(stopKey({ scene: 'coast', reference })))
        return { place: 'coast', look: 'look-night-drift' };
      if (reference.kind === 'document' && (to?.has('saturn') || from?.has('saturn')))
        return { place: 'coast', look: 'look-sea-rail' };
      return { place: 'saturn', look: 'look-stars' };
    }
    return { place: source };
  }
  const rooms = new Map<string, Selection[]>();
  const sharedDocuments = new Set<string>();
  // The dive is also a lens on the editor's ordered coast selection.
  // Keep each source's original home and its connections intact.
  const dive = new Map<string, Selection>();
  const stops = new Map<string, Selection>();
  // Each stop keeps the order of its own editor. Two selections can point
  // at one physical room (e.g. the same song), where one object suffices.
  const groups = [...catalog.choices].sort((a, b) => Number(b.scene === 'comet') - Number(a.scene === 'comet'));
  for (const { scene, items } of groups) {
    if (!isCollectionPlace(scene)) continue;
    for (const entry of items) {
      const key = cardKey(entry);
      const stop = stopKey({ scene, reference: entry.reference });
      if (scene === 'coast' && !dive.has(key))
        dive.set(key, { source: scene, entry, place: scene, look: 'look-night-drift' });
      const primary = destinations.get(key);
      if (primary && entry.reference.kind === 'document' && primary.source !== scene) sharedDocuments.add(key);
      if (primary && entry.reference.kind !== 'document') {
        stops.set(stop, primary);
        continue;
      }
      const pick = { source: scene, entry, ...assign(scene, entry) };
      const id = collectionScene(pick.place, pick.look);
      const rows = rooms.get(id) ?? [];
      const same = rows.find((row) => cardKey(row.entry) === key);
      if (!same) {
        rows.push(pick);
        rooms.set(id, rows);
      }
      stops.set(stop, same ?? pick);
      if (!primary) destinations.set(key, pick);
    }
  }
  // Two paths can use the same document in the stream and on the shelf.
  // Keep the saved scene on document endpoints so those paths stay distinct.
  const address = (entry: Selection) => (entry.entry.reference.kind === 'document' ? entry.source : entry.place);
  // The editor bookmarks a saved endpoint. A reader can reach the same
  // item through a different landscape while the saved link remains intact.
  const projectedStops = new Map<string, string>();
  const paths: WorldLink[] = [];
  const seen = new Set<string>();
  for (const link of links) {
    const { from, to, caption } = link;
    if (!selected.has(stopKey(from)) || !selected.has(stopKey(to))) continue;
    const left = stops.get(stopKey(from)),
      right = stops.get(stopKey(to));
    if (!left || !right || referenceId(from.reference) === referenceId(to.reference)) continue;
    const named = { from: { ...from, scene: address(left) }, to: { ...to, scene: address(right) }, caption };
    projectedStops.set(stopKey(from), stopKey(named.from));
    projectedStops.set(stopKey(to), stopKey(named.to));
    const edge = linkKey(named);
    if (seen.has(edge)) continue;
    seen.add(edge);
    paths.push(named);
  }
  const atSea = Array.from(dive.values());
  const items = (location: ReadingRoom) => {
    if (location.place === 'coast' && location.look === 'look-night-drift') return atSea;
    // The bookmarked turntable is a listening lens, never a second set of songs.
    const key = location.look === 'look-side-b' ? 'look-night-drift' : collectionScene(location.place, location.look);
    // The sketchbook reopens selected coastal stories. Private selections
    // carry no activity verb, so never infer that a film was seen or a game played.
    if (key === 'look-crosswind') return rooms.get('mirror-bay') ?? [];
    if (key === 'archive-orbit') return rooms.get('look-forest') ?? [];
    if (key === 'saturn-orbit') return rooms.get('look-stars') ?? [];
    return rooms.get(key) ?? [];
  };
  const inRoom = (key: string, room: ReadingRoom) => items(room).find((row) => cardKey(row.entry) === key);
  const route = (key: string, room?: ReadingRoom) => {
    if (!room) return destinations.get(key);
    // Explicit looks are already projected. An editor link starts at the
    // authored place, before the visitor chooses a specific look.
    const authored = stops.get(room.place + '/' + key);
    const displayed = inRoom(key, room);
    return (room.look ? (displayed ?? authored) : (authored ?? displayed)) ?? destinations.get(key);
  };
  const linkScene = (key: string, room: ReadingRoom, fromStudio = false) => {
    // A named collection can frame the same original in another landscape.
    // Only inherit a different stop when the owner gave it one clear home.
    const pick = inRoom(key, room) ?? (fromStudio && !sharedDocuments.has(key) ? destinations.get(key) : undefined);
    return pick ? address(pick) : room.place;
  };
  const endpoint = (key: string) => projectedStops.get(key) ?? key;
  return { items, paths, route, endpoint, linkScene, distinct: destinations.size, rooms };
}
export type ReadingPlan = ReturnType<typeof readingPlan>;

export function projectedAtlas(atlas: PersonalAtlas, plan: ReadingPlan): PersonalAtlas {
  return {
    ...atlas,
    distinct: plan.distinct,
    links: plan.paths.length,
    places: atlas.places.map((row) => {
      if (!isCollectionPlace(row.scene)) return row;
      const place = row.scene;
      let first = plan.items({ place }).at(0)?.entry ?? null;
      const keys = new Set<string>();
      for (const values of plan.rooms.values()) {
        for (const pick of values) {
          // The archive shortcut and the shelf in the forest share a room.
          const shelf = pick.look === 'look-forest' ? 'blackhole' : pick.place;
          if (shelf !== place) continue;
          keys.add(cardKey(pick.entry));
          first ??= pick.entry;
        }
      }
      return { ...row, count: keys.size, first };
    }),
  };
}
