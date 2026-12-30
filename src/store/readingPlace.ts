// SPDX-License-Identifier: AGPL-3.0-only
import type { EvermeSceneId } from '@/lib/evermeWorld';
import { isCollectionPlace, isDocumentPath, isWorldId, worldScene, type BoundWorld } from '@/lib/worlds';
import { rememberVisit, walkAt } from './landscapeWalk';
import { currentHarbor, currentStage, mooringAt, type HarborView } from './arrivalLens';

export interface ReadingPlace {
  scene: EvermeSceneId;
  /** The original page in this tab, even after changing chapter or language. */
  sourceIndex?: number;
  /** The landing, the deck and the desk share an approach to the same home. */
  pier?: HarborView;
}

export function readingScenery(reader?: ReadingPlace) {
  return reader?.scene === 'hearth-ridge' && reader.pier === undefined ? undefined : reader?.scene;
}

// Never put a date, source URL, article title or private selection into the
// reading address. A shared canonical link still opens in the study.
const pages = new Map<string, ReadingPlace>();
const skies = new Map<string, number>();
export const skyPosition = (key: string) => skies.get(key);

// An outgoing route can still unmount after either the reading page or
// the returning boat has taken over the very same crossing.
export function keepsHarborView() {
  const state = window.history.state as { __TSR_key?: string; key?: string } | null;
  const key = state?.__TSR_key ?? state?.key ?? '';
  return !!pages.get(key)?.pier || !!mooringAt(key);
}

type SceneQuery = Parameters<typeof worldScene>[2];
export function sceneForVisit(path: string, world: BoundWorld | undefined, search: SceneQuery, key: string) {
  const recorded = isDocumentPath(path) ? pages.get(key) : undefined;
  return recorded?.scene ?? worldScene(path, world, search);
}

export function readingPlace(path: string, scene: EvermeSceneId, key: string): ReadingPlace | undefined {
  if (!isDocumentPath(path)) return;
  return pages.get(key) ?? { scene };
}

export function enterReading(
  from: { path: string; scene: EvermeSceneId; key: string; index: number },
  to: { path: string; key: string; search: URLSearchParams; scene: EvermeSceneId },
  action: string,
): EvermeSceneId {
  if (!isDocumentPath(to.path)) return to.scene;
  const saved = pages.get(to.key);
  if (saved) return saved.scene;
  if (!to.key || (action !== 'PUSH' && action !== 'REPLACE')) return to.scene;
  const via = to.search.get('via');
  const chosen =
    isWorldId(to.search.get('space')) || isCollectionPlace(via) || via === 'orbit' || via === 'sky' || via === 'atlas';
  const reading = isDocumentPath(from.path);
  const opening = from.path === '' && from.scene === 'orbital-cosmos';
  const stage = opening ? currentStage() : undefined;
  const source = reading ? readingPlace(from.path, from.scene, from.key) : undefined;
  const pier = opening ? currentHarbor() : source?.pier;
  const arriving = opening && (!!pier || stage === 'descent' || stage === 'inside');
  const visitable =
    opening ||
    from.path === 'about' ||
    from.path === 'library' ||
    from.path === 'products' ||
    from.path.startsWith('products/') ||
    from.path.startsWith('worlds/');
  if (!visitable && !source) return to.scene;
  const scene = chosen
    ? to.scene
    : arriving
      ? pier?.ride?.still === false
        ? 'tidal-inlet'
        : 'hearth-ridge'
      : from.scene;
  if (scene === 'zenith-calm' || (chosen && scene !== from.scene)) return to.scene;
  if (opening && !arriving) rememberVisit(skies, from.key, walkAt('orbital-cosmos'));
  const sourceIndex = reading ? source?.sourceIndex : action === 'PUSH' ? from.index : undefined;
  rememberVisit(pages, to.key, { scene, sourceIndex, pier });
  return scene;
}
