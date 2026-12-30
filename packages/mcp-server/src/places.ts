import type {
  AdminWorldLinks,
  WorldLink,
  WorldStop,
  AdminWorld,
  WorldCard,
  WorldContentRef,
  WorldContentOptions,
} from '@everme/api-types';
import type { ApiClient } from './api.js';
import type { Tool } from './toolSpec.js';

export const places = ['valley', 'prairie', 'coast', 'alpine', 'blackhole', 'comet', 'saturn'] as const;
const kinds = ['document', 'thought', 'resource', 'product'] as const;
type Place = (typeof places)[number];
type Reference = Exclude<WorldContentRef, { kind: 'page' }>;
const choice = { type: 'string', enum: [...places] };
const revision = { type: 'integer', minimum: 0 };
const item = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: [...kinds] },
    id: {
      oneOf: [
        { type: 'integer', minimum: 1 },
        { type: 'string', minLength: 1, maxLength: 64 },
      ],
    },
  },
  required: ['kind', 'id'],
  additionalProperties: false,
};

function placeOf(value: unknown): Place {
  const place = places.find((p) => p === value);
  if (!place) throw Error('Choose a scene from ' + places.join(', ') + '.');
  return place;
}
function refOf(value: unknown): Reference {
  if (!value || typeof value !== 'object' || !('kind' in value) || !('id' in value) || Object.keys(value).length !== 2)
    throw Error('Use a reference with kind and id only.');
  const { kind, id } = value;
  if ((kind === 'document' || kind === 'thought') && typeof id === 'number' && Number.isSafeInteger(id) && id > 0)
    return { kind, id };
  if ((kind === 'resource' || kind === 'product') && typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id))
    return { kind, id };
  throw Error('Document and thought IDs are positive integers. Product and collection IDs are identifier strings.');
}
const key = (ref: WorldContentRef) => ref.kind + ':' + String(ref.id);

export function selectionPlan(previous: AdminWorld, input: Record<string, unknown>) {
  if (!Array.isArray(input.items) || input.items.length > 100) throw Error('Expected up to 100 ordered references.');
  const mode = input.mode ?? 'append';
  if (mode !== 'append' && mode !== 'replace') throw Error('Unknown selection mode.');
  const old = previous.config.items;
  const incoming = input.items.map(refOf);
  const unique = new Set(incoming.map(key));
  if (unique.size !== incoming.length) throw Error('Duplicate input reference.');
  const existing = new Set(old.map(key));
  const added = incoming.filter((i) => !existing.has(key(i)));
  const items = mode === 'replace' ? incoming : [...old, ...added];
  if (items.length > 100) throw Error('This selection would exceed 100. Nothing was written.');
  const next = new Set(items.map(key));
  const removed = old.filter((i) => !next.has(key(i)));
  const changed = items.length !== old.length || items.some((v, i) => key(v) !== key(old[i]));
  return { revision: previous.config.revision, changed, items, added, removed };
}

export async function readPlace(api: ApiClient, value: unknown) {
  const place = placeOf(value);
  const data = await api.request<AdminWorld>('GET', '/api/admin/pages/places/' + place + '/draft');
  const found = new Set(data.resolved.map((c) => key(c.reference)));
  return {
    place,
    ...data,
    unavailable: data.config.items.filter((i) => !found.has(key(i))),
    preview:
      '/worlds/' +
      (place === 'blackhole' || place === 'comet' || place === 'saturn' ? place : 'earth') +
      '?place=' +
      place +
      '&edition=private' +
      // Calendar scenes open on time by default. Selection receipts need
      // the actual records, even if the user has no dated entries.
      (place === 'saturn' ? '&field=stars' : place === 'blackhole' ? '&field=library' : ''),
  };
}

export async function maintainPlace(api: ApiClient, input: Record<string, unknown>, commit: boolean) {
  if (Object.keys(input).some((k) => !['place', 'mode', 'items', 'revision'].includes(k)))
    throw Error('Unknown field. This action only manages the private selection.');
  const before = await readPlace(api, input.place);
  const plan = selectionPlan(before, input);
  const { place, preview } = before;
  const config = { revision: plan.revision, scene: place, title: '', summary: '', items: plan.items };
  if (!commit) {
    const previewed = plan.changed
      ? await api.request<AdminWorld>('POST', '/api/admin/pages/places/' + place + '/plan', { body: config })
      : before;
    const selected = new Set(previewed.resolved.map((c) => key(c.reference)));
    return {
      place,
      preview,
      ...plan,
      applied: false,
      unavailable: plan.items.filter((ref) => !selected.has(key(ref))),
    };
  }
  if (!Number.isSafeInteger(input.revision) || input.revision !== plan.revision)
    throw Error('Stale or missing revision. Read the selection again and compare it before applying.');
  if (!plan.changed) return { place, preview, ...plan, applied: false };
  const saved = await api.request<AdminWorld>('PUT', '/api/admin/pages/places/' + place + '/draft', {
    body: config,
  });
  const after = await readPlace(api, place);
  if (
    after.config.revision !== saved.config.revision ||
    JSON.stringify(after.config.items.map(key)) !== JSON.stringify(plan.items.map(key))
  )
    throw Error('Saved but read-back changed. Inspect the current revision before writing again.');
  return { place, preview, ...plan, revision: after.config.revision, applied: true, unavailable: after.unavailable };
}

export const tagFilters = {
  tags: { type: 'array', items: { type: 'string', minLength: 1 }, maxItems: 100, uniqueItems: true },
  tag_mode: { type: 'string', enum: ['all', 'any'], description: 'all 取交集，any 取并集。' },
  media: { type: 'string', enum: ['music', 'photo', 'book', 'game'] },
};
export async function findPlaceItems(
  api: ApiClient,
  { kind, q, page, tags, tag_mode, media }: Record<string, unknown>,
) {
  if (kind !== undefined && !kinds.some((k) => k === kind)) throw Error('Unsupported resource type');
  if (q !== undefined && (typeof q !== 'string' || q.length > 200)) throw Error('Expected a short search term');
  if (page !== undefined && (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 1))
    throw Error('Invalid page');
  const results = await api.request<WorldContentOptions>('GET', '/api/admin/pages/place-options', {
    query: { kind, q, page, tags, tag_mode, media },
  });
  return {
    page: page ?? 1,
    total: results.total,
    items: results.items.map(({ reference, title }: WorldCard) => ({ reference, title })),
  };
}

const linksUrl = '/api/admin/pages/world-links/draft';
const endpointSchema = {
  type: 'object',
  properties: { scene: choice, reference: item },
  required: ['scene', 'reference'],
  additionalProperties: false,
};
const linkSchema = {
  type: 'object',
  properties: { from: endpointSchema, to: endpointSchema, caption: { type: 'string', minLength: 1, maxLength: 120 } },
  required: ['from', 'to', 'caption'],
  additionalProperties: false,
};

function endpoint(value: unknown): WorldStop {
  if (
    !value ||
    typeof value !== 'object' ||
    !('scene' in value) ||
    !('reference' in value) ||
    Object.keys(value).length !== 2
  )
    throw Error('Each endpoint needs a scene and a reference.');
  return { scene: placeOf(value.scene), reference: refOf(value.reference) };
}
const endpointKey = (stop: WorldStop) => stop.scene + '/' + key(stop.reference);
const connectionKey = (link: WorldLink) => [endpointKey(link.from), endpointKey(link.to)].sort().join('|');
function parseLink(value: unknown): WorldLink {
  if (
    !value ||
    typeof value !== 'object' ||
    !('from' in value) ||
    !('to' in value) ||
    !('caption' in value) ||
    Object.keys(value).length !== 3
  )
    throw Error('A connection needs from, to and caption.');
  const from = endpoint(value.from),
    to = endpoint(value.to);
  if (endpointKey(from) === endpointKey(to)) throw Error('Choose two different stops.');
  const caption = typeof value.caption === 'string' ? value.caption.trim() : '';
  if (!caption || Array.from(caption).length > 120 || /\p{Cc}/u.test(caption))
    throw Error('Use one caption of up to 120 characters.');
  return { from, to, caption };
}
export function connectionPlan(before: AdminWorldLinks, input: Record<string, unknown>) {
  if (Object.keys(input).some((k) => !['mode', 'revision', 'links'].includes(k)))
    throw Error('Unknown field in connections manifest.');
  if (!Array.isArray(input.links) || input.links.length > 700) throw Error('Expected up to 700 links.');
  const mode = input.mode ?? 'append';
  if (mode !== 'append' && mode !== 'replace') throw Error('Unknown connections mode.');
  const incoming = input.links.map(parseLink);
  if (new Set(incoming.map(connectionKey)).size !== incoming.length) throw Error('Duplicate connection in input.');
  const { links: old, revision } = before.config;
  const existing = new Map(old.map((link) => [connectionKey(link), link]));
  const added = incoming.filter((link) => !existing.has(connectionKey(link)));
  const modified = incoming.filter((link) => {
    const row = existing.get(connectionKey(link));
    return row && (row.caption !== link.caption || endpointKey(row.from) !== endpointKey(link.from));
  });
  if (mode === 'append' && modified.length)
    throw Error('An existing connection differs. Review the full selection before replacing it.');
  const links = mode === 'replace' ? incoming : [...old, ...added];
  if (links.length > 700) throw Error('The total would exceed 700 links.');
  const next = new Set(links.map(connectionKey));
  const removed = old.filter((link) => !next.has(connectionKey(link)));
  const changed =
    modified.length > 0 ||
    links.length !== old.length ||
    links.some((link, i) => connectionKey(link) !== connectionKey(old[i]));
  return { changed, revision, links, added, removed, modified };
}
export async function readConnections(api: ApiClient) {
  const data = await api.request<AdminWorldLinks>('GET', linksUrl);
  const live = new Set(data.resolved.map(connectionKey));
  return { ...data, inactive: data.config.links.filter((link) => !live.has(connectionKey(link))) };
}
export async function maintainConnections(api: ApiClient, input: Record<string, unknown>, commit: boolean) {
  const before = await readConnections(api);
  const plan = connectionPlan(before, input);
  const touched = [...plan.added, ...plan.modified].flatMap((link) => [link.from, link.to]);
  const involved = [...new Set(touched.map((stop) => stop.scene))];
  const available = new Set(
    (
      await Promise.all(
        involved.map(async (scene) => {
          const data = await readPlace(api, scene);
          return data.resolved.map((c) => endpointKey({ scene, reference: c.reference }));
        }),
      )
    ).flat(),
  );
  if (touched.some((stop) => !available.has(endpointKey(stop))))
    throw Error('Both endpoints must be present in their saved private collections.');
  if (!commit) return { ...plan, applied: false };
  if (input.revision !== plan.revision || !Number.isSafeInteger(input.revision))
    throw Error('Missing or stale revision. Read the connections again.');
  if (!plan.changed) return { ...plan, applied: false };
  const saved = await api.request<AdminWorldLinks>('PUT', linksUrl, {
    body: { revision: plan.revision, links: plan.links },
  });
  const after = await readConnections(api);
  if (
    after.config.revision !== saved.config.revision ||
    connectionPlan(after, { mode: 'replace', links: plan.links }).changed
  )
    throw Error('Saved but read-back changed. Inspect current connections before retrying.');
  return { ...plan, revision: after.config.revision, applied: true, inactive: after.inactive };
}

export function placeTools(api: ApiClient): Tool[] {
  return [
    {
      name: 'everme_read_private_connections',
      description: '读取私人场景之间的连接、说明、版本和失效项。仅供本人。',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      handler: () => readConnections(api),
    },
    ...[false, true].map((commit): Tool => ({
      name: commit ? 'everme_save_private_connections' : 'everme_plan_private_connections',
      description: commit
        ? '核对版本、保存私人场景之间的连接并回读结果。默认仅追加，不改动访客版。'
        : '验证两端都是私人选编里已有的东西，预演增加、修改和移除的连接。两端可以双向访问。',
      inputSchema: {
        type: 'object',
        properties: {
          revision,
          mode: { type: 'string', enum: ['append', 'replace'] },
          links: { type: 'array', items: linkSchema, maxItems: 700 },
        },
        required: commit ? ['links', 'revision'] : ['links'],
        additionalProperties: false,
      },
      handler: (a) => maintainConnections(api, a, commit),
    })),
    {
      name: 'everme_find_place_sources',
      description: '按名称查找可用于私人场景的文档、动态、收藏或项目，包含私有来源。只返回引用和标题，每页 20 条。',
      inputSchema: {
        type: 'object',
        properties: {
          ...tagFilters,
          kind: { type: 'string', enum: [...kinds] },
          q: { type: 'string', maxLength: 200 },
          page: { type: 'integer', minimum: 1 },
        },
        additionalProperties: false,
      },
      handler: (a) => findPlaceItems(api, a),
    },
    {
      name: 'everme_read_private_place',
      description: '读取私人场景的版本、顺序和失效引用。返回值属于站长，不得混入访客结果。',
      inputSchema: { type: 'object', properties: { place: choice }, required: ['place'], additionalProperties: false },
      handler: (a) => readPlace(api, a.place),
    },
    ...[false, true].map((commit): Tool => ({
      name: commit ? 'everme_save_private_place' : 'everme_plan_private_place',
      description: commit
        ? '按版本更新私人选编并回读。默认追加去重。replace 为完整替换。不会发布、修改原文或改动访客选编。'
        : '预演私人选编，列出顺序、增减和版本。默认追加去重。仅比较引用，保存时再次校验来源与版本。',
      inputSchema: {
        type: 'object',
        properties: {
          place: choice,
          revision,
          mode: { type: 'string', enum: ['append', 'replace'] },
          items: { type: 'array', items: item, maxItems: 100 },
        },
        required: commit ? ['place', 'revision', 'items'] : ['place', 'items'],
        additionalProperties: false,
      },
      handler: (a) => maintainPlace(api, a, commit),
    })),
  ];
}
