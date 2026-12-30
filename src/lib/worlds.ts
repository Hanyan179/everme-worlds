import { lookFor, isLook, looks, type LookId } from '@/scenes/catalog';
import type { PublicWorld, WorldContentRef, WorldId, WorldScene } from '@everme/api-types';
import type { EvermeSceneId, EvermeSeason } from './evermeWorld';

export const WORLD_IDS = ['earth', 'comet', 'blackhole', 'saturn'] as const satisfies readonly WorldId[];
export const isWorldId = (value: unknown): value is WorldId => WORLD_IDS.some((id) => id === value);
export const WORLD_LANDMARK = { earth: 'about', comet: 'works', blackhole: 'notes', saturn: 'setup' } as const;

/** What the author is expressing is independent of source, length, format and publication. */
export const EXPRESSION_PLACES = {
  home: 'self',
  alpine: 'journal',
  coast: 'reflection',
  valley: 'research',
  prairie: 'imagination',
  comet: 'project',
} as const;
export const EARTH_PLACES = {
  home: { scene: 'hearth-ridge', season: 'autumn' },
  alpine: { scene: 'alpine-peaks', season: 'winter' },
  coast: { scene: 'mirror-bay', season: 'autumn' },
  valley: { scene: 'cascade-falls', season: 'spring' },
  prairie: { scene: 'prairie-aurora', season: 'summer' },
} as const satisfies Record<
  Exclude<keyof typeof EXPRESSION_PLACES, 'comet'>,
  { scene: EvermeSceneId; season: EvermeSeason }
>;
export type EarthPlace = keyof typeof EARTH_PLACES;
export const isEarthPlace = (value: unknown): value is EarthPlace =>
  typeof value === 'string' && Object.hasOwn(EARTH_PLACES, value);
export type LandscapePlace = Exclude<EarthPlace, 'home'>;
export const LANDSCAPE_PLACES: readonly LandscapePlace[] = ['valley', 'prairie', 'coast', 'alpine'];
export const isLandscapePlace = (value: unknown): value is LandscapePlace => isEarthPlace(value) && value !== 'home';
export const ORBIT_PLACES = ['blackhole', 'comet', 'saturn'] as const;
export type OrbitPlace = (typeof ORBIT_PLACES)[number];
export const isOrbitPlace = (value: unknown): value is OrbitPlace => ORBIT_PLACES.some((p) => p === value);
export const COLLECTION_PLACES = [...LANDSCAPE_PLACES, ...ORBIT_PLACES] as const;
export type CollectionPlace = (typeof COLLECTION_PLACES)[number];
export const isCollectionPlace = (value: unknown): value is CollectionPlace =>
  isLandscapePlace(value) || isOrbitPlace(value);
export function collectionScene(place: CollectionPlace, look?: LookId): EvermeSceneId {
  if (look && lookFor(place, look)) return look;
  switch (place) {
    case 'blackhole':
      return 'archive-orbit';
    case 'comet':
      return 'workshop-orbit';
    case 'saturn':
      return 'saturn-orbit';
    default:
      return EARTH_PLACES[place].scene;
  }
}
/** Invert the stable place mapping for reading marks and return links. */
export function readingSubject(scene: EvermeSceneId) {
  if (isLook(scene)) return { place: looks[scene].place, look: scene };
  const place = COLLECTION_PLACES.find((p) => collectionScene(p) === scene);
  return place ? { place, look: undefined } : undefined;
}
export type CollectionEdition = 'public' | 'private';
export const landscapeHref = (place: CollectionPlace, edition: CollectionEdition = 'public', look?: LookId) =>
  '/worlds/' +
  (isLandscapePlace(place) ? 'earth' : place) +
  '?place=' +
  place +
  (edition === 'private' ? '&edition=private' : '') +
  (look && lookFor(place, look) ? '&look=' + look : '');
/** Only the owner can open this mode. The query carries a synthetic count, never a private content reference. */
export function trialSize(value: unknown) {
  if (typeof value === 'string' && /^(?:0|[1-9]\d{0,2})$/.test(value)) value = Number(value);
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100 ? value : undefined;
}
export function trialLink(place: CollectionPlace, count: number, look?: LookId) {
  const size = trialSize(count);
  if (size === undefined) throw new RangeError('Choose 0 to 100 sample objects.');
  return {
    to: '/worlds/' + (isLandscapePlace(place) ? 'earth' : place),
    search: {
      place,
      edition: 'private' as const,
      ...(look && lookFor(place, look) ? { look } : {}),
      sample: size,
    },
  };
}
export function trialHref(place: CollectionPlace, count: number, look?: LookId) {
  const { to, search: fields } = trialLink(place, count, look);
  return to + '?' + new URLSearchParams({ ...fields, sample: String(fields.sample) }).toString();
}

export type RailOrigin = 'desk' | 'port' | 'cloud' | 'coast';
export type RailDestination = LandscapePlace | 'forest' | 'home';
export function railOrigin(query: string): RailOrigin | undefined {
  const via = new URLSearchParams(query).get('via');
  return via === 'desk' || via === 'port' || via === 'cloud' || via === 'coast' ? via : undefined;
}
export function trainHref(
  origin: RailOrigin | undefined,
  edition: CollectionEdition = 'public',
  stop?: RailDestination,
) {
  return (
    landscapeHref('coast', edition, 'look-sea-rail') + (origin ? '&via=' + origin : '') + (stop ? '&stop=' + stop : '')
  );
}
// Keep existing bookmarks for a boat outing, independent of the
// autumn landscape which supplies the ordinary coast address.
export const atSea = (place: unknown, look: unknown, via: unknown) => place === 'coast' && !look && via === 'boat';
export const boatHref = (edition: CollectionEdition = 'public') => landscapeHref('coast', edition) + '&via=boat';
export function roomHref(url: string, edition: CollectionEdition) {
  if (edition === 'public' || url.split(/[?#]/)[0] !== '/about') return url;
  const [base, hash] = url.split('#');
  return base + (base.includes('?') ? '&' : '?') + 'edition=private' + (hash ? '#' + hash : '');
}
export const universeHref = (edition: CollectionEdition) => (edition === 'private' ? '/?edition=private' : '/');
export const skylineHref = (view: 'atlas' | 'harbor', edition: CollectionEdition = 'public') =>
  '/?view=' + view + (edition === 'private' ? '&edition=private' : '');
export const orbitHref = (edition: CollectionEdition) =>
  edition === 'private' ? '/worlds/earth?edition=private' : '/worlds/earth';

export function worldForPath(path: string): WorldId | null {
  const clean = path.replace(/^\/+|\/+$/g, '');
  const id = clean.split('/')[1];
  if (clean.startsWith('worlds/') && isWorldId(id)) return id;
  if (clean === 'blog' || clean.startsWith('blog/')) return 'blackhole';
  if (clean === 'products' || clean.startsWith('products/')) return 'comet';
  if (['library', 'setup', 'friends'].includes(clean)) return 'saturn';
  if (['about', 'photos', 'thinking', 'journey'].includes(clean) || clean.startsWith('thinking/')) return 'earth';
  return null;
}

export const isDocumentPath = (path: string) => path === 'blog' || /^blog\/[^/]+$/.test(path);

// A moment reached from an object shares its scene. The ordinary feed,
// a standalone post and a planet's own explicitly bound page keep their skin.
export const isScenicMoment = (path: string, via: unknown): via is CollectionPlace =>
  /^thinking\/\d+$/.test(path) && isCollectionPlace(via);

/** The page and its persistent renderer must agree about which routes need a reading surface. */
export function publicSurface(
  path: string,
  world?: BoundWorld,
  via?: unknown,
): 'world' | 'archive' | 'study' | 'reading' {
  if (world) return 'world';
  if (isScenicMoment(path, via)) return 'study';
  if (path === 'library') return 'archive';
  if (path === 'blog' || path.startsWith('blog/')) return 'study';
  return /^thinking(\/|$)/.test(path) || path === 'photos' ? 'reading' : 'world';
}

export function legacyWorld(theme: unknown): WorldId | undefined {
  const mapping = { saturn: 'saturn', neptune: 'comet', blackhole: 'blackhole', betelgeuse: 'earth' } as const;
  return typeof theme === 'string' && Object.hasOwn(mapping, theme)
    ? mapping[theme as keyof typeof mapping]
    : undefined;
}

export const SCENE_PRESETS = {
  home: EARTH_PLACES.home.scene,
  comet: 'comet-orbit',
  blackhole: 'blackhole-orbit',
  saturn: 'saturn-orbit',
  orbit: 'earth-orbit',
  valley: EARTH_PLACES.valley.scene,
  prairie: EARTH_PLACES.prairie.scene,
  alpine: EARTH_PLACES.alpine.scene,
  coast: EARTH_PLACES.coast.scene,
} as const satisfies Record<WorldScene, EvermeSceneId>;

export type BoundWorld = PublicWorld & { resource: NonNullable<PublicWorld['resource']> };
export const isBoundWorld = (world: PublicWorld): world is BoundWorld => world.resource != null;

export function sourceScene(id: WorldId, reference?: WorldContentRef): WorldScene | undefined {
  if (id === 'earth' && reference?.kind === 'page') return 'home';
  if (id === 'comet' && reference?.kind === 'product') return 'comet';
  return undefined;
}
export function arrivalScene(world: BoundWorld): WorldScene {
  return sourceScene(world.id, world.resource.reference) ?? world.scene;
}

export function hasPlace(world: BoundWorld, place: unknown): boolean {
  return world.id !== 'earth' || !place || place === 'home' || place === arrivalScene(world);
}

/** Earth's orbital hub is at `/worlds/earth`; entering Earth's home scene visits Earth's bound destination. */
export function earthHomeDestination(world?: BoundWorld | null): string {
  if (world?.id !== 'earth') return '/about?space=earth';
  if (world.resource.reference.kind === 'resource') return '/about?space=earth';
  return spaceHref(world.resource.url, world.id);
}

/** Both a globe marker and an old Earth landing bookmark approach the house
 * from the water. Direct profile links and custom resources stay independent. */
export function earthLandingHref(world: PublicWorld | null | undefined, edition: CollectionEdition) {
  const linked = world && isBoundWorld(world) ? earthHomeDestination(world) : undefined;
  return linked && !linked.startsWith('/about?') ? linked : skylineHref('harbor', edition);
}

/** Earth always opens the interactive orbital globe first; other external entries open inside their space. */
export function worldDestination(world: BoundWorld): string {
  const { resource, id } = world;
  if (id === 'earth' || resource.reference.kind === 'resource') return `/worlds/${id}`;
  return spaceHref(resource.url, id);
}

function readablePath(path: string) {
  try {
    return decodeURI(path).replace(/^\/+|\/+$/g, '');
  } catch {
    return path;
  }
}
export function boundWorldAt(
  path: string,
  requested: unknown,
  catalog: readonly PublicWorld[],
  place?: unknown,
  publishedProducts: readonly { id: string }[] = [],
): BoundWorld | undefined {
  const bare = readablePath(path);
  const worlds = catalog.filter(isBoundWorld);
  const candidates = worlds.filter((world) => {
    if (bare === `worlds/${world.id}`) return hasPlace(world, place);
    return world.resource.reference.kind !== 'resource' && readablePath(world.resource.url) === bare;
  });
  const direct = candidates.find((world) => world.id === requested);
  if (direct) return direct;
  const comet = worlds.find((w) => w.id === 'comet' && w.total > 1 && w.resource.reference.kind === 'product');
  const id = projectIdAt(bare);
  if (comet && id && (requested === 'comet' || !candidates.length) && publishedProducts.some((p) => p.id === id))
    return comet;
  return candidates[0];
}

export const projectIdAt = (path: string) => /^products\/([a-zA-Z0-9-]+)\/?$/.exec(path)?.[1];

/** The router can announce the next lens before the destination has mounted. */
export function studyLens(path: string, scene?: EvermeSceneId) {
  if (scene && scene !== 'hearth-ridge') return null;
  if (path === 'about') return 'about' as const;
  if (path === 'blog') return 'catalog' as const;
  if (path.startsWith('blog/')) return 'reading' as const;
  return null;
}

export function worldScene(
  path: string,
  world?: BoundWorld,
  search: { space?: unknown; place?: unknown; look?: unknown; view?: unknown; via?: unknown; fromLook?: unknown } = {},
): EvermeSceneId {
  const variant = lookFor(search.place, search.look);
  if (isOrbitPlace(search.place) && path === 'worlds/' + search.place) return collectionScene(search.place, variant);
  if (path === 'worlds/earth') {
    if (atSea(search.place, search.look, search.via)) return 'tidal-inlet';
    return isLandscapePlace(search.place) ? collectionScene(search.place, variant) : 'earth-orbit';
  }
  if (!world && isScenicMoment(path, search.via))
    return collectionScene(search.via, lookFor(search.via, search.fromLook));
  // Visiting a published document from a landscape carries that view,
  // even if the same document also happens to be a destination on the map.
  if (isDocumentPath(path) && !isWorldId(search.space)) {
    if (isCollectionPlace(search.via)) return collectionScene(search.via, lookFor(search.via, search.fromLook));
    if (search.via === 'orbit') return 'earth-orbit';
    if (search.via === 'sky') return 'orbital-cosmos';
    if (search.via === 'atlas') return 'atlas-orbit';
  }
  if (world) {
    return SCENE_PRESETS[arrivalScene(world)];
  }
  if (path === 'products' && search.space === 'earth') return EARTH_PLACES.prairie.scene;
  if (path === 'blog' || path.startsWith('blog/')) {
    if (isWorldId(search.space)) {
      return search.space === 'earth' ? 'hearth-ridge' : SCENE_PRESETS[search.space];
    }
    return 'hearth-ridge';
  }
  const id = worldForPath(path);
  if (path === '' || path === '/') return search.view === 'atlas' ? 'atlas-orbit' : 'orbital-cosmos';
  if (id === 'comet') return SCENE_PRESETS.comet;
  if (path.startsWith('worlds/'))
    return id === 'earth' ? 'earth-orbit' : id === 'blackhole' ? 'blackhole-orbit' : 'saturn-orbit';
  if (path === 'library') return 'saturn-orbit';
  if (path === 'about') return 'hearth-ridge';
  return 'zenith-calm';
}

export function localSeason(scene: EvermeSceneId): EvermeSeason {
  if (isLook(scene)) {
    const base = looks[scene].place;
    return isLandscapePlace(base) ? EARTH_PLACES[base].season : 'summer';
  }
  if (scene === 'alpine-peaks') return 'winter';
  if (scene === 'cascade-falls') return 'spring';
  if (scene === 'hearth-ridge' || scene === 'mirror-bay') return 'autumn';
  return 'summer';
}

export function spaceHref(url: string, world: WorldId): string {
  if (!url.startsWith('/')) return url;
  const [path, hash] = url.split('#');
  return `${path}${path.includes('?') ? '&' : '?'}space=${world}${hash ? `#${hash}` : ''}`;
}
