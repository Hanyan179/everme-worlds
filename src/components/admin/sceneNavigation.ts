import { COLLECTION_PLACES, isCollectionPlace } from '@/lib/worlds';
import type { AdminIconId } from './adminIconRegistry';

const symbols = {
  valley: 'Heart',
  prairie: 'Star',
  coast: 'Camera',
  alpine: 'Layers',
  comet: 'Briefcase',
  saturn: 'Bookmark',
  blackhole: 'LibraryBig',
} as const satisfies Record<(typeof COLLECTION_PLACES)[number], AdminIconId>;

export const sceneLinks = [
  { tab: 'worlds', hash: '', label: 'profile.worlds.paths.portals', symbol: 'Compass' },
  { tab: 'about', hash: 'study', label: 'profile.worlds.scenes.home', symbol: 'House' },
  ...COLLECTION_PLACES.map((place) => ({
    tab: 'worlds' as const,
    hash: 'private-' + place,
    label: 'profile.worlds.scenes.' + place,
    symbol: symbols[place],
  })),
  { tab: 'worlds', hash: 'private-links', label: 'profile.worlds.paths.links', symbol: 'ExternalLink' },
] as const;

export function sceneLink(tab: string, hash: string) {
  if (tab === 'about' && hash === 'study') return sceneLinks[1];
  if (tab !== 'worlds') return;
  const key = hash.replace(/^(private|public)-/, '');
  if (isCollectionPlace(key) || key === 'links') return sceneLinks.find((link) => link.hash === 'private-' + key);
  return sceneLinks[0];
}

// Keep the precise page title and old hashes. The seven place editors share
// one sidebar destination and switch in place without changing the edition.
export function sceneGroupHash(hash: string) {
  return isCollectionPlace(hash.replace(/^(private|public)-/, '')) ? 'private-valley' : hash;
}

export const sidebarScenes = sceneLinks
  .filter((link) => sceneGroupHash(link.hash) === link.hash)
  .map((link) =>
    link.hash === 'private-valley'
      ? { ...link, label: 'profile.worlds.paths.places', symbol: 'Layers' as const }
      : link,
  );
