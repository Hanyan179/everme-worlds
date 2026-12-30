import type { SceneRule, SceneSpec, Version } from '@everme/api-types';
import { useAuth } from '@/contexts/auth';
import { useNavigate } from '@tanstack/react-router';
import { draftKey } from '@/lib/adminDraftStorage';
import { newSceneId } from '@/data/studio';
import { landscapeHref, isCollectionPlace } from '@/lib/worlds';
import { lookFor } from '@/scenes/catalog';

export const emptyRule = (): SceneRule => ({
  category_id: null,
  tag_ids: [],
  match_any: false,
  untagged: false,
  kind: '',
  media: '',
  status: '',
  q: '',
  limit: 100,
});
export const blankScene = (id: string): SceneSpec => ({
  id,
  name: '',
  summary: '',
  place: 'valley',
  look: '',
  revision: 0,
  keys: [],
  rule: null,
});
export const sceneDraftKey = (id: string) => 'studio:' + id;
export function sceneHref(scene: Pick<SceneSpec, 'place' | 'look' | 'id'>) {
  if (!isCollectionPlace(scene.place) || (scene.look && !lookFor(scene.place, scene.look))) return undefined;
  return landscapeHref(scene.place, 'private', lookFor(scene.place, scene.look)) + '&studio=' + scene.id;
}
export function moveSceneKey(keys: string[], from: number, to: number) {
  if (from < 0 || from >= keys.length || to < 0 || to >= keys.length) return keys;
  const next = [...keys];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
export function sourceRule(
  filters: {
    category: string;
    kind: string;
    media: string;
    q: string;
    status: string;
    tags: string[];
    tag_mode: string;
    untagged: boolean;
  },
  labels: readonly { id: number; name: string }[],
) {
  const tag_ids = filters.tags.map((name) => labels.find((tag) => tag.name === name)?.id);
  if (filters.status === 'trashed' || tag_ids.some((id) => id === undefined)) return null;
  return {
    ...emptyRule(),
    category_id: filters.category ? Number(filters.category) : null,
    tag_ids: tag_ids as number[],
    match_any: filters.tag_mode === 'any',
    untagged: filters.untagged,
    kind: filters.kind,
    media: filters.media,
    status: filters.status,
    q: filters.q,
  } satisfies SceneRule;
}

// Never include a search term, resource key or content in a navigation URL.
const transfers = new Map<string, SceneSpec>();
export function takeSceneDraft(owner: string, id: string) {
  return transfers.get(draftKey(owner, sceneDraftKey(id))) ?? null;
}
export function releaseTransfer(owner: string, id: string) {
  transfers.delete(draftKey(owner, sceneDraftKey(id)));
}
export function useCreateScene() {
  const navigate = useNavigate();
  const { user, isOwner } = useAuth();
  return (seed: Partial<Omit<SceneSpec, 'id' | 'revision'>> = {}, existing?: SceneSpec) => {
    if (!user || !isOwner) return;
    const id = existing?.id ?? newSceneId();
    const initial = { ...(existing ?? blankScene(id)), ...seed, id, revision: existing?.revision ?? 0 };
    const key = draftKey(String(user.id), sceneDraftKey(id));
    transfers.clear();
    transfers.set(key, initial);
    void navigate({ to: '/admin/scenes', search: existing ? { id } : { create: id } });
  };
}

export function assistantScope(rows: Version[]) {
  return JSON.stringify(rows.map(({ key, revision }) => ({ key, revision })));
}

// Task text can leave the browser. Keep free text and label names out of it.
// If the current filter cannot be represented exactly, require an explicit selection.
export function assistantFilter(rule: SceneRule | null) {
  if (
    !rule ||
    rule.q ||
    !['', 'image', 'document', 'thought', 'recording', 'resource'].includes(rule.kind) ||
    !['', 'book', 'music', 'photo', 'game'].includes(rule.media) ||
    !['', 'draft', 'scheduled', 'modified', 'published'].includes(rule.status) ||
    (rule.category_id !== null && (!Number.isSafeInteger(rule.category_id) || rule.category_id < 0)) ||
    rule.tag_ids.some((id) => !Number.isSafeInteger(id) || id < 1)
  )
    return null;
  const data: Partial<SceneRule> = {};
  if (rule.category_id !== null) data.category_id = rule.category_id;
  if (rule.tag_ids.length) {
    data.tag_ids = rule.tag_ids;
    data.match_any = !!rule.match_any;
  }
  if (rule.untagged) data.untagged = true;
  if (rule.kind) data.kind = rule.kind;
  if (rule.media) data.media = rule.media;
  if (rule.status) data.status = rule.status;
  return Object.keys(data).length ? JSON.stringify(data) : null;
}
