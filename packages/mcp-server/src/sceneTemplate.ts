// SPDX-License-Identifier: AGPL-3.0-only
// Browser + owner client. No filesystem, network or secret data. A template
// contains structural choices only; no scene, resource or taxonomy identity.
import type { SceneIndex, SceneRule, SceneSpec } from '@everme/api-types';

const format = 'everme.scene.v1';
const categoryOptions = ['all', 'unassigned', 'local'] as const;
const kindOptions = ['', 'document', 'thought', 'recording', 'resource', 'image'];
const mediaOptions = ['', 'game', 'book', 'music', 'photo'];
const statusOptions = ['', 'draft', 'published', 'modified', 'scheduled'];
const location = '^[a-z][a-z0-9-]{0,63}$';
const style = '^(?:look-[a-z0-9][a-z0-9-]{0,90})?$';
const toggle = { type: 'boolean' };
const text = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const exact = (properties: Record<string, unknown>) => ({
  type: 'object' as const,
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const fields = {
  category: text(categoryOptions),
  tag_count: { type: 'integer', minimum: 0, maximum: 100 },
  keyword: toggle,
  match_any: toggle,
  untagged: toggle,
  kind: text(kindOptions),
  media: text(mediaOptions),
  status: text(statusOptions),
  limit: { type: 'integer', minimum: 1, maximum: 100 },
};
export const sceneTemplateSchema = exact({
  format: { type: 'string', const: format },
  place: { type: 'string', pattern: location },
  look: { type: 'string', pattern: style },
  rule: { anyOf: [exact(fields), { type: 'null' }] },
});
interface RuleTemplate extends Omit<SceneRule, 'category_id' | 'tag_ids' | 'q'> {
  category: (typeof categoryOptions)[number];
  tag_count: number;
  keyword: boolean;
}
export interface SceneTemplate {
  format: typeof format;
  place: SceneSpec['place'];
  look: string;
  rule: RuleTemplate | null;
}
export interface LocalBindings {
  category_id?: number;
  tag_ids?: number[];
  q?: string;
  keys?: string[];
  allow_all?: boolean;
}
function exactKeys(v: unknown, keys: string[]): v is Record<string, unknown> {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).length === keys.length &&
    keys.every((k) => Object.hasOwn(v, k))
  );
}
const member = (options: readonly string[], v: unknown) => typeof v === 'string' && options.includes(v);
const count = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
export function parseTemplate(v: unknown): SceneTemplate {
  const malformed = () => new Error('Invalid scene template. Use a structural everme.scene.v1 file.');
  if (
    !exactKeys(v, sceneTemplateSchema.required) ||
    v.format !== format ||
    typeof v.place !== 'string' ||
    typeof v.look !== 'string' ||
    !new RegExp(location).test(v.place) ||
    !new RegExp(style).test(v.look)
  )
    throw malformed();
  const rule = v.rule;
  if (
    rule !== null &&
    (!exactKeys(rule, Object.keys(fields)) ||
      !member(categoryOptions, rule.category) ||
      !count(rule.tag_count, 0, 100) ||
      !count(rule.limit, 1, 100) ||
      typeof rule.keyword !== 'boolean' ||
      typeof rule.match_any !== 'boolean' ||
      typeof rule.untagged !== 'boolean' ||
      (rule.untagged && rule.tag_count > 0) ||
      !member(kindOptions, rule.kind) ||
      !member(mediaOptions, rule.media) ||
      !member(statusOptions, rule.status))
  )
    throw malformed();
  return v as unknown as SceneTemplate;
}
export function templateOf(scene: SceneSpec): SceneTemplate {
  const r = scene.rule;
  // Explicit allowlist. A new field on a scene cannot be shared by accident.
  return parseTemplate({
    format,
    place: scene.place,
    look: scene.look,
    rule: r
      ? {
          category: r.category_id === null ? 'all' : r.category_id === 0 ? 'unassigned' : 'local',
          tag_count: r.tag_ids.length,
          keyword: r.q.length > 0,
          match_any: r.match_any,
          untagged: r.untagged,
          kind: r.kind,
          media: r.media,
          status: r.status,
          limit: r.limit,
        }
      : null,
  });
}
export function installedTemplate(t: SceneTemplate, site: Pick<SceneIndex, 'looks' | 'places'>) {
  return (
    site.places.includes(t.place) &&
    (!t.look || (Object.hasOwn(site.looks, t.look) && site.looks[t.look].place === t.place))
  );
}
export const unrestricted = (r: RuleTemplate) =>
  r.category === 'all' && !r.tag_count && !r.keyword && !r.untagged && !r.kind && !r.media && !r.status;
export function bindTemplate(
  template: SceneTemplate,
  bindings: LocalBindings,
): Pick<SceneSpec, 'place' | 'look' | 'keys' | 'rule'> {
  const { place, look, rule: r } = parseTemplate(template);
  const { keys, category_id, tag_ids = [], q, allow_all } = bindings;
  const mismatch = () =>
    new Error(
      'Fill each slot with your own local selection. Keep the same number of tags and supply the required category or keyword.',
    );
  if (!r) {
    if (
      !Array.isArray(keys) ||
      keys.length > 100 ||
      new Set(keys).size !== keys.length ||
      category_id !== undefined ||
      tag_ids.length ||
      q !== undefined ||
      allow_all
    )
      throw mismatch();
    return { place, look, keys, rule: null };
  }
  if (
    keys !== undefined ||
    tag_ids.length !== r.tag_count ||
    new Set(tag_ids).size !== tag_ids.length ||
    tag_ids.some((id) => !count(id, 1, 4294967295)) ||
    (r.category === 'local' ? !count(category_id, 1, 4294967295) : category_id !== undefined) ||
    (r.keyword ? !q?.trim() || q.length > 200 : q !== undefined)
  )
    throw mismatch();
  if (unrestricted(r) && !allow_all)
    throw Error('This rule would select all private resources. Confirm that scope explicitly first.');
  return {
    place,
    look,
    keys: [],
    rule: {
      category_id: r.category === 'local' ? Number(category_id) : r.category === 'unassigned' ? 0 : null,
      tag_ids: [...tag_ids],
      q: q?.trim() ?? '',
      untagged: r.untagged,
      match_any: r.match_any,
      kind: r.kind,
      media: r.media,
      status: r.status,
      limit: r.limit,
    },
  };
}
