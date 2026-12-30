// SPDX-License-Identifier: AGPL-3.0-only
import type { EvermeSceneId } from './evermeWorld';
import { isLook, type LookId } from '@/scenes/catalog';
import seasonShots from '@/scenes/seasonShots.json';
import { ascentAt, lookTravel, reefPassEnd, seaDepthAt } from '@/scenes/gesture';
import {
  collectionScene,
  landscapeHref,
  roomHref,
  universeHref,
  skylineHref,
  railOrigin,
  trainHref,
  boatHref,
  isLandscapePlace,
  type RailDestination,
  type RailOrigin,
  type CollectionEdition,
  type CollectionPlace,
} from './worlds';

function view(place: CollectionPlace, look?: LookId) {
  return { id: collectionScene(place, look), place, look };
}

// The opening is travelled once. Only a deliberate trip back through
// the front door goes to the globe. The other three arrivals have their
// own landing points on this same house.
const sky = { id: 'orbital-cosmos', place: 'sky' } as const;
const house = { id: 'hearth-ridge', place: 'home' } as const;
const inlet = { id: 'tidal-inlet', place: 'coast', look: undefined } as const;
const railway = view('coast', 'look-sea-rail');
const underWater = view('coast', 'look-night-drift');
export const voyage = [sky, house, view('comet'), view('saturn'), view('blackhole')] as const;
export const outdoors = [
  view('alpine'),
  view('valley'),
  view('prairie'),
  view('prairie', 'look-daybreak'),
  view('coast'),
] as const;
export const routes = {
  arrival: [sky, house],
  sky: voyage.slice(2),
  seasons: [railway, ...outdoors],
  water: [inlet, underWater],
} as const;
export const itinerary = [...voyage, ...routes.seasons, ...routes.water];
type Stop = (typeof itinerary)[number];

export const excursions = {
  'look-forest': { before: view('valley'), after: view('valley') },
  'look-stars': { before: view('saturn'), after: view('saturn') },
  'look-crosswind': { before: house, after: house },
  'look-ink-flight': { before: house, after: house },
  'look-side-b': { before: house, after: house },
} as const;
export function detour(id: EvermeSceneId) {
  return Object.hasOwn(excursions, id) ? excursions[id as keyof typeof excursions] : undefined;
}

export function adjacent(scene: EvermeSceneId, direction: 1 | -1, home = true): Stop | undefined {
  const side = detour(scene);
  if (side) {
    if (!home && scene === 'look-crosswind') return view('coast');
    if (!home && scene === 'look-ink-flight') return view('valley');
    if (!home && scene === 'look-side-b') return view('saturn');
    return direction === 1 ? side.after : side.before;
  }
  if (scene === inlet.id) return direction === 1 ? underWater : home ? house : undefined;
  if (scene === underWater.id) return direction === -1 ? inlet : home ? house : undefined;
  const station = outdoors.findIndex((s) => s.id === scene);
  if (station !== -1) return outdoors[station + direction] ?? railway;
  const i = voyage.findIndex((s) => s.id === scene);
  if (i < 0) return;
  if (scene === 'archive-orbit' && direction === 1) return home ? house : undefined;
  if (i + direction < 0) return;
  const next = voyage[i + direction];
  return next.place === 'home' && !home ? (direction === 1 ? voyage[2] : sky) : next;
}

export function stopHref(stop: Stop, edition: CollectionEdition, reverse = false) {
  if (stop.place === 'sky') return universeHref(edition);
  if (stop.place === 'home') return roomHref('/about?space=earth' + (reverse ? '#home-outlook' : ''), edition);
  if (stop.id === inlet.id) return boatHref(edition);
  return landscapeHref(stop.place, edition, stop.look);
}

export function returnFromRail(origin: RailOrigin | undefined, edition: CollectionEdition) {
  if (origin === 'desk') return roomHref('/about?space=earth#home-present', edition);
  if (origin === 'port' || !origin) return skylineHref('harbor', edition);
  if (origin === 'cloud') return landscapeHref('prairie', edition, 'look-daybreak');
  return landscapeHref('coast', edition);
}

export const railStops = {
  valley: view('valley'),
  prairie: view('prairie'),
  coast: view('coast'),
  alpine: view('alpine'),
  forest: view('valley', 'look-forest'),
} satisfies Record<Exclude<RailDestination, 'home'>, Stop>;
const stations = Object.keys(railStops) as (keyof typeof railStops)[];

// The forest has a path to the stream and back. Its branch meets the main
// walk at the same point, regardless of which side the reader came from.
function outdoorStep(id: EvermeSceneId) {
  const point = id === 'look-forest' ? railStops.valley.id : id;
  return outdoors.findIndex((item) => item.id === point);
}

// No destination is chosen on a new journey. In particular the data
// slot "coast" used by the train does not imply a coastal ticket.
export function railStop(query: string): RailDestination | undefined {
  const stop = new URLSearchParams(query).get('stop');
  return isLandscapePlace(stop) || stop === 'forest' || stop === 'home' ? stop : undefined;
}

// Only navigation facts pass from stop to stop. A change of edition
// cannot carry a selected record, a private month or an owner's trial.
export function connections(scene: EvermeSceneId, query: string, home: boolean) {
  const args = new URLSearchParams(query);
  const train = scene === railway.id;
  const ticket = train ? railStop(query) : undefined;
  const destination = !home && ticket === 'home' ? undefined : ticket;
  const via = train ? railOrigin(query) : undefined;
  const context = args.get('via');
  const at = outdoorStep(scene);
  const boat = scene === inlet.id;
  const deep = scene === underWater.id;
  const well = scene === 'archive-orbit';
  const forest = scene === 'look-forest';
  const garden = home && scene === 'look-stars' && context === 'garden';
  const shelf = home && forest && context === 'shelf';
  const player = home && scene === 'look-side-b';
  const picture = home && scene === 'look-ink-flight';
  const sketch = home && scene === 'look-crosswind';
  const side = sketch
    ? 'present'
    : shelf
      ? 'shelf'
      : garden
        ? 'outlook'
        : player
          ? 'player'
          : picture
            ? 'painting'
            : undefined;
  const origin: 'desk' | 'port' | undefined =
    home && (boat || (train && (!via || via === 'port' || via === 'desk')))
      ? via === 'desk'
        ? 'desk'
        : 'port'
      : undefined;
  // A ticket marks the first station, even after an excursion to the
  // forest or a return train at the cape. Only a small allowed set travels.
  const arrival = args.get('rail');
  const from =
    arrival === 'desk' || arrival === 'port' || arrival === 'cloud' || arrival === 'coast' ? arrival : undefined;
  const backed = !!from || arrival === 'direct';
  const returningTrain = train && via === 'coast' && destination === 'home';
  const boarded = args.get('board');
  const start =
    backed && !side
      ? returningTrain
        ? stations.find((k) => k === boarded)
        : args.has('stop')
          ? railStop(query)
          : stations.find((k) => railStops[k].id === scene)
      : undefined;
  const ride =
    start && start !== 'home' && (returningTrain || at >= outdoorStep(railStops[start].id)) ? start : undefined;
  const station = ride && railStops[ride].id === scene ? ride : undefined;
  const trail = (id: EvermeSceneId) => {
    if (!ride || outdoorStep(id) < 0) return '';
    return '&rail=' + (from ?? 'direct') + (railStops[ride].id === id ? '' : '&stop=' + ride);
  };
  const homeTicket = (edition: CollectionEdition) =>
    trainHref('coast', edition, 'home') + (ride ? '&rail=' + (from ?? 'direct') + '&board=' + ride : '');

  let before = adjacent(scene, -1, home),
    after = adjacent(scene, 1, home);
  if (side) {
    before = house;
    after = house;
  } else if (train) {
    before = origin ? house : via === 'cloud' ? outdoors[3] : outdoors[4];
    after = destination === 'home' ? house : destination ? railStops[destination] : undefined;
  } else if (station) before = railway;
  else if (scene === 'cascade-falls' && ride === 'forest') before = railStops.forest;

  const route = (forward: boolean, edition: CollectionEdition) => {
    if (side) return roomHref('/about?space=earth#home-' + side, edition);
    if (train) {
      if (forward && destination === 'home') return skylineHref('harbor', edition);
      if (!forward) return returnFromRail(via, edition) + (returningTrain ? trail('mirror-bay') : '');
    }
    if (!forward && station) return trainHref(from, edition, station);
    if (!forward && scene === 'alpine-peaks') return trainHref(home ? 'port' : 'cloud', edition, 'alpine');
    if (scene === 'mirror-bay' && forward) return home ? homeTicket(edition) : trainHref('coast', edition);
    if (boat)
      return forward
        ? landscapeHref('coast', edition, 'look-night-drift') + '&via=boat'
        : home
          ? skylineHref('harbor', edition)
          : undefined;
    if (deep) return forward ? (home ? skylineHref('harbor', edition) : undefined) : boatHref(edition);
    if (well && forward && home) return skylineHref('harbor', edition);
    const stop = forward ? after : before;
    if (!stop) return;
    const path = stopHref(stop, edition, !forward);
    return train && forward ? path + '&rail=' + (via ?? 'direct') : path + trail(stop.id);
  };
  const nearby = (place: CollectionPlace, edition: CollectionEdition, look?: LookId) => {
    if (place === 'coast' && !look && (boat || deep)) return boatHref(edition);
    const id = collectionScene(place, look);
    if (id === underWater.id && boat) return landscapeHref(place, edition, look) + '&via=boat';
    return landscapeHref(place, edition, look) + trail(id);
  };
  const here = (place: CollectionPlace, edition: CollectionEdition) => {
    if (train) return returningTrain ? homeTicket(edition) : trainHref(via, edition, destination);
    if (boat) return boatHref(edition);
    const path = nearby(place, edition, isLook(scene) ? scene : undefined);
    if (shelf || garden || (player && context === 'player') || (deep && context === 'boat'))
      return path + '&via=' + context;
    return path;
  };
  function backLabel() {
    if (sketch) return 'shut';
    if (picture) return 'closePainting';
    if (shelf) return 'returnShelf';
    if (garden) return 'garden';
    if (player) return 'salon';
    if (station) return 'backTrain';
    if (train) {
      if (origin === 'desk') return 'shut';
      if (origin === 'port') return 'port';
      return via === 'cloud' ? 'cloud' : 'backCoast';
    }
    if (boat && home) return 'cabinView';
    if (deep) return 'backInlet';
    if (well || scene === 'look-stars') return 'backRing';
    if (forest) return 'backStream';
  }
  const restore = !!detour(scene) && !station;
  const landAtPier = home && (well || deep || (train && destination === 'home'));
  return {
    before,
    after,
    origin,
    route,
    here,
    nearby,
    destination,
    via,
    station,
    restore,
    landAtPier,
    backLabel: backLabel(),
  };
}

// One unit of travel within the scene. A shorter, still fully reversible interval
// at either end is reserved for crossing the waterline, cloud front, etc.
export const harborStop = 0.568;
export const boatSeat = 0.326;
export const boatBerth = 0.714;
export const oarStrokes = 5;
// Match the oarlocks and the sound on the way back to the landing.
export function returnStrokePhase(t: number) {
  const ease = (a: number, b: number) => {
    const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
    return k * k * k * (10 + k * (-15 + 6 * k));
  };
  const pull = boatSeat + (boatBerth - boatSeat) * Math.min(1, Math.max(0, (t - 0.586) / 0.263));
  return pull * ease(0.511, 0.576) + (1 - pull) * ease(0.849, 0.904);
}
export const oarTurns = (t: number) => oarStrokes * Math.max(0, Math.min(1, (t - boatSeat) / (boatBerth - boatSeat)));

/** A continuous flick or swipe lands at the pier. The next gesture
 * leaves the stop. Direct links can always enter or fly back out. */
export function stopAtPier(from: number, to: number, fresh: boolean, settled: boolean) {
  // Only absorb the round-off from converting the stop to pixels and
  // back. A trackpad can start a deliberate swipe with less than 0.02 px.
  if (Math.abs(from - harborStop) <= 4 * Number.EPSILON) {
    if (to < from && !settled) return to;
    return fresh && settled ? to : harborStop;
  }
  if (from < harborStop && to > from && to >= 0.508) return harborStop;
  if (from > harborStop && to < from && to <= 0.617) return harborStop;
  return to;
}
export const overlap = 0.51;

// Travel is measured in wheel passes. The path under the sea has three
// different scales of life. Give each a full stretch of open water.
const lengths: Partial<Record<EvermeSceneId, number>> = {
  'workshop-orbit': 1.2,
  'saturn-orbit': 1.48,
  'alpine-peaks': 1.46,
  'cascade-falls': 1.87,
  'prairie-aurora': 3.22,
  ...lookTravel,
  'mirror-bay': 1.81,
  'tidal-inlet': 2.87,
  'archive-orbit': 5.94,
};
export const travelLength = (id: EvermeSceneId) => lengths[id] ?? 1;

// These stops mark a view, never a content id. Fragment links are valid
// only on their own path; an ordinary visit still begins at the shore.
const waypoints: readonly (readonly [EvermeSceneId, string, number])[] = [
  ['tidal-inlet', 'bay-arch', 0.42],
  // Previously shared links still land in the shallows.
  ['tidal-inlet', 'island-light', 0.688],
  ['tidal-inlet', 'dive-buoy', 0.887],
  ['tidal-inlet', 'bay-shallows', 0.64],
  ['tidal-inlet', 'bay-bow', 0.92],
  ['look-night-drift', 'dive-ray', 0.14],
  ['look-night-drift', 'dive-shoal', 0.37],
  ['look-night-drift', 'dive-whale', 0.59],
  ['look-night-drift', 'dive-jellyfish', 0.89],
  ['look-night-drift', 'dive-ascent', 1],
  ['archive-orbit', 'archive-tunnel', 0.72],
  ['prairie-aurora', 'wildflowers', 0],
  ['prairie-aurora', 'meadow-ridge', 0.83],
  ['look-daybreak', 'cloud-sunset', 0.81],
];

export function voyageWaypoint(scene: EvermeSceneId, fragment: string) {
  return (
    seasonShots.find((shot) => shot.scene === scene && shot.name === fragment)?.at ??
    waypoints.find(([id, name]) => scene === id && fragment === name)?.[2]
  );
}

// A still device has a wide establishing frame and the same selected
// close positions as a live camera. Use the nearest one during a scrub.
export function seasonStills(scene: EvermeSceneId) {
  const frames = seasonShots.filter((shot) => shot.scene === scene);
  if (!frames.length) return;
  return [{ scene, name: '', at: 0 }, ...frames];
}

export function waterHint(distance: number) {
  if (distance < 0.217) return 'ray';
  if (distance < 0.337) return 'coral';
  const value = seaDepthAt(distance);
  if (value < 0.204) return 'shoal';
  if (value < 0.285) return 'sunbeams';
  if (value < 0.553) return 'whale';
  if (value < 0.658) return 'surface';
  if (value < 0.826) return 'bells';
  return value < 0.943 ? 'lanterns' : 'stardust';
}

// One flight through an empty sky. Keep the last fraction of the
// climb on the dial when the camera changes from meadow to clouds.
export function flightProgress(climbing: boolean, position: number, crossing: number) {
  return climbing ? 0.09 * position + 0.344 * crossing : 0.434 + 0.207 * position + 0.359 * crossing;
}

// Keep one distance gauge from casting off until the last rope is tied.
// The edges of successive intervals coincide, including when reversing.
export function seaProgress(stage: 'departure' | 'inlet' | 'underwater', position: number, crossing = 0) {
  if (stage === 'departure') return 0.194 * position;
  if (stage === 'inlet') return 0.194 + 0.16 * position + 0.123 * crossing;
  return 0.477 + 0.304 * position + 0.219 * crossing;
}

// Route cues follow the displayed lens, not the requested destination.
// The same ascent that reveals the keel steers the last stroke home.
export function seaLandmark(inlet: boolean, percent: number, exit: number) {
  if (inlet) {
    if (exit > 4) return 'pass';
    if (percent < 50) return 'approachArch';
    return percent < 75 ? 'silverFish' : 'bowRay';
  }
  const stroke = exit / 100;
  const rise = ascentAt(stroke);
  if (rise > 0.75) return 'cabinView';
  // Wait for the refracted hull, then for the eye to clear the waves.
  if (rise > 0.49) return 'backOnBoard';
  if (rise > 0.26) return 'keelLight';
  if (rise > 0) return 'stardust';
  if (stroke > 0.61 * reefPassEnd) return 'silverFish';
  if (stroke > 0.19 * reefPassEnd) return 'ray';
  if (percent >= 72) return 'bells';
  if (percent >= 65) return 'tailLight';
  if (percent >= 48) return 'whale';
  if (percent >= 33) return 'shoal';
  return percent >= 18 ? 'coral' : 'ray';
}

export function advanceAlong(id: EvermeSceneId, at: number, extra: number, delta: number) {
  const size = travelLength(id);
  const distance = at * size + extra + delta;
  return distance < 0 ? distance : distance > size ? 1 + (distance - size) : distance / size;
}
export function overlapFor(from: EvermeSceneId, to?: EvermeSceneId) {
  if (from === 'look-sea-rail' || to === 'look-sea-rail') {
    const other = from === 'look-sea-rail' ? to : from;
    if (Object.values(railStops).some((stop) => stop.id === other)) return 1.107;
  }
  if (!to) return overlap;
  const pair = (a: EvermeSceneId, b: EvermeSceneId) => (from === a && to === b) || (from === b && to === a);
  if (pair('hearth-ridge', 'tidal-inlet')) return 1.72;
  if (pair('tidal-inlet', 'look-night-drift')) return 1.35;
  if (pair('hearth-ridge', 'look-night-drift')) return 1.97 / (1 - reefPassEnd);
  if (pair('saturn-orbit', 'archive-orbit')) return 1.62;
  if (pair('hearth-ridge', 'archive-orbit')) return 1.428;
  if ((from === 'alpine-peaks' && to === 'cascade-falls') || (from === 'cascade-falls' && to === 'alpine-peaks'))
    return 3.646;
  if (pair('hearth-ridge', 'look-side-b')) return 1.64;
  if (pair('look-forest', 'cascade-falls')) return 1.684;
  if (pair('look-crosswind', 'hearth-ridge')) return 1.716;
  if (pair('look-ink-flight', 'hearth-ridge')) return 1.981;
  if (pair('look-forest', 'hearth-ridge')) return 1.62;
  if (pair('look-stars', 'hearth-ridge') || pair('look-stars', 'saturn-orbit')) return 1.407;
  if (pair('prairie-aurora', 'look-daybreak')) return 1.06;
  if (pair('cascade-falls', 'prairie-aurora')) return 2.43;
  if (pair('look-daybreak', 'mirror-bay')) return 1.14;
  if (pair('workshop-orbit', 'saturn-orbit')) return 0.922;
  return overlap;
}
export function positionOnPath(distance: number, length = overlap) {
  const walk = Math.max(0, Math.min(distance, 1));
  // Equal and opposite wheel strokes can leave a subpixel residue below
  // zero. A zero-length trip must release the neighbouring camera.
  const offset = Math.abs(distance - walk) < 1e-6 ? 0 : distance - walk;
  // A resumed trip adds the span to 1 and then removes that same unit.
  // A rounding error here would leave the boat moored but never land.
  const phase = Math.abs(offset) / length;
  return { walk, forward: offset >= 0, phase: phase >= 1 - 4 * Number.EPSILON ? 1 : phase };
}
