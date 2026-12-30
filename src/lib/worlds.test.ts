import type { PublicWorld } from '@everme/api-types';
import { describe, expect, it } from 'vite-plus/test';
import {
  boundWorldAt,
  isBoundWorld,
  worldDestination,
  EARTH_PLACES,
  EXPRESSION_PLACES,
  SCENE_PRESETS,
  hasPlace,
  WORLD_IDS,
  isEarthPlace,
  publicSurface,
  isWorldId,
  legacyWorld,
  localSeason,
  spaceHref,
  worldForPath,
  worldScene,
  earthHomeDestination,
} from './worlds';

describe('independent world navigation', () => {
  it('carries a moment into its originating scene without changing direct records or the ordinary feed', () => {
    const from = { via: 'saturn', fromLook: 'look-side-b' };
    expect(worldScene('thinking/42', undefined, from)).toBe('look-side-b');
    expect(publicSurface('thinking/42', undefined, from.via)).toBe('study');
    expect(worldScene('thinking/42', undefined, { via: 'coast', fromLook: 'look-night-drift' })).toBe(
      'look-night-drift',
    );
    expect(worldScene('thinking/42', undefined, { via: 'coast', fromLook: 'look-side-b' })).toBe('mirror-bay');
    expect(worldScene('thinking/42')).toBe('zenith-calm');
    expect(publicSurface('thinking/42')).toBe('reading');
    expect(publicSurface('thinking', undefined, from.via)).toBe('reading');
    expect(publicSurface('thinking/42', undefined, 'missing')).toBe('reading');
  });
  it('gives each destination a distinct scene, with a separate universe overview', () => {
    expect(new Set(WORLD_IDS.map((id) => worldScene(`worlds/${id}`))).size).toBe(4);
    expect(worldScene('')).toBe('orbital-cosmos');
    for (const id of WORLD_IDS) expect(worldForPath(`/worlds/${id}`)).toBe(id);
    expect(isWorldId('admin')).toBe(false);
  });
  it('gives each proposed place a purpose and its own climate without opening an empty location', () => {
    for (const [place, definition] of Object.entries(EARTH_PLACES)) {
      if (!isEarthPlace(place)) throw Error('Unknown place');
      expect(SCENE_PRESETS[place]).toBe(definition.scene);
      expect(localSeason(definition.scene)).toBe(definition.season);
    }
    expect(new Set(Object.values(EXPRESSION_PLACES)).size).toBe(6);
    expect(isEarthPlace('__proto__')).toBe(false);
    expect(worldScene('worlds/earth')).toBe('earth-orbit');
  });
  it('places blog routes in the study scene while keeping photos in reading and library in archive', () => {
    expect(worldScene('blog')).toBe('hearth-ridge');
    expect(worldScene('blog/guide')).toBe('hearth-ridge');
    expect(worldScene('blog/guide', undefined, { space: 'comet' })).toBe('comet-orbit');
    expect(worldScene('blog/guide', undefined, { space: 'blackhole' })).toBe('blackhole-orbit');
    expect(worldScene('photos')).toBe('zenith-calm');
    expect(worldScene('library')).toBe('saturn-orbit');
    expect(publicSurface('blog')).toBe('study');
    expect(publicSurface('blog/guide')).toBe('study');
    expect(publicSurface('photos')).toBe('reading');
    expect(publicSurface('library')).toBe('archive');
  });
  it('shows the comet on the product catalog and direct project URLs before bindings arrive', () => {
    for (const path of ['products', 'products/project-a']) {
      expect(publicSurface(path)).toBe('world');
      expect(worldScene(path)).toBe('comet-orbit');
    }
    expect(worldScene('products',undefined,{space:'earth'})).toBe('prairie-aurora');
    expect(worldScene('products',undefined,{space:'comet'})).toBe('comet-orbit');
    expect(worldScene('products-extra')).not.toBe('comet-orbit');
  });
  it('preserves old theme deep links without persisting them as scene state', () => {
    expect(legacyWorld('neptune')).toBe('comet');
    expect(legacyWorld('betelgeuse')).toBe('earth');
    expect(legacyWorld('unknown')).toBeUndefined();
    expect(spaceHref('/blog/7#chapter', 'comet')).toBe('/blog/7?space=comet#chapter');
    expect(spaceHref('https://example.com/article', 'earth')).toBe('https://example.com/article');
  });
});

const entry: PublicWorld = {
  id: 'comet',
  title: 'Create',
  summary: '',
  scene: 'comet',
  total: 1,
  page: 1,
  items: [],
  resource: {
    reference: { kind: 'product', id: 'project-a' },
    title: 'Project A',
    summary: 'Public work',
    url: '/products/project-a',
  },
};
describe('a public resource lives at one canonical address', () => {
  it('opens the actual project and only gives its scene to the corresponding resource', () => {
    if (!isBoundWorld(entry)) throw new Error('Missing fixture');
    expect(worldDestination(entry)).toBe('/products/project-a?space=comet');
    expect(boundWorldAt('products/project-a', undefined, [entry])).toBe(entry);
    expect(boundWorldAt('products/project-b', 'comet', [entry])).toBeUndefined();
    expect(boundWorldAt('products/project-a', 'comet', [{ ...entry, resource: null }])).toBeUndefined();
    expect(worldScene('products/project-a', entry)).toBe('comet-orbit');
  });
  it('keeps the profile at home and prevents other Earth places from reusing it', () => {
    const home: PublicWorld = {
      ...entry,
      id: 'earth',
      scene: 'home',
      resource: { reference: { kind: 'page', id: 'about' }, url: '/about', title: 'Profile', summary: '' },
    };
    if (!isBoundWorld(home)) throw new Error('Missing fixture');
    expect(worldDestination(home)).toBe('/worlds/earth');
    expect(earthHomeDestination(home)).toBe('/about?space=earth');
    expect(worldScene('worlds/earth', home)).toBe('earth-orbit');
    expect(worldScene('worlds/earth', home, { place: 'prairie' })).toBe('prairie-aurora');
    expect(hasPlace(home, 'home')).toBe(true);
    for (const place of ['coast', 'valley', 'orbit', 'alpine', 'prairie']) {
      expect(hasPlace(home, place)).toBe(false);
      expect(boundWorldAt('worlds/earth', 'earth', [home], place)).toBeUndefined();
    }
    expect(worldScene('about', { ...home, scene: 'coast' })).toBe('hearth-ridge');
  });
  it('resolves every visible escort the same way on click, refresh and back, while respecting explicit other-world bindings', () => {
    const powered = { ...entry, total: 2 };
    const publicIds = [{id:'project-a'},{id:'project-b'}];
    const other:PublicWorld={...entry,id:'saturn',scene:'saturn',resource:{reference:{kind:'product',id:'project-b'},title:'B',summary:'',url:'/products/project-b'}};
    expect(boundWorldAt('products/project-b','comet',[powered],undefined,publicIds)).toBe(powered);
    expect(boundWorldAt('products/project-b',undefined,[powered],undefined,publicIds)).toBe(powered);
    expect(boundWorldAt('products/project-b','saturn',[powered,other],undefined,publicIds)).toBe(other);
    if (!isBoundWorld(other)) throw new Error('Missing product fixture');
    expect(worldScene('products/project-b', other)).toBe('saturn-orbit');
    expect(boundWorldAt('products/project-b','comet',[powered,other],undefined,publicIds)).toBe(powered);
    expect(boundWorldAt('products/private','comet',[powered],undefined,publicIds)).toBeUndefined();
    expect(boundWorldAt('products/project-b','comet',[entry],undefined,publicIds)).toBeUndefined();
  });
  it('opens a book in its local scene even if the book has an external URL or no link', () => {
    for (const url of ['', 'https://example.com/book']) {
      const book: PublicWorld = {
        ...entry,
        id: 'saturn',
        scene: 'saturn',
        resource: { reference: { kind: 'resource', id: 'book' }, url, title: 'Book', summary: 'Note' },
      };
      if (!isBoundWorld(book)) throw new Error('Missing fixture');
      expect(worldDestination(book)).toBe('/worlds/saturn');
      expect(boundWorldAt('/worlds/saturn', undefined, [book])).toBe(book);
    }
  });
});
