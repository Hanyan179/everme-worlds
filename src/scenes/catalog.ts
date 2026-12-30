// SPDX-License-Identifier: AGPL-3.0-only
import catalog from './catalog.json';
export type LookId = keyof typeof catalog;
export type SceneSlot = 'valley' | 'prairie' | 'coast' | 'alpine' | 'blackhole' | 'comet' | 'saturn';
interface Labels {
  title: string;
  action: string;
  carrier: string;
  walk: string;
  back: string;
}
export interface Look extends Labels {
  place: SceneSlot;
  motion?: 'dive' | 'ink' | 'rise';
  wide: number;
  portrait: number;
  languages?: Record<string, Partial<Labels>>;
}
export const looks = catalog as Record<LookId, Look>;
export const ids = Object.keys(looks) as LookId[];
export const isLook = (value: unknown): value is LookId => typeof value === 'string' && Object.hasOwn(looks, value);
export const lookFor = (place: unknown, id: unknown) => (isLook(id) && looks[id].place === place ? id : undefined);
export const lookLabel = (id: LookId, locale: string, field: keyof Labels) =>
  looks[id].languages?.[locale]?.[field] ?? looks[id][field];
export function mapLooks<T>(to: (id: LookId, look: Look) => T): Record<LookId, T> {
  return Object.fromEntries(ids.map((id) => [id, to(id, looks[id])])) as Record<LookId, T>;
}
