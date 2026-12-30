// SPDX-License-Identifier: AGPL-3.0-only
// The caller supplies data, never a directory, fetch target or instructions to run.
// A source is the unit of recovery. An existing manual scene is a separate commit.
import type {
  ResourceDetail,
  SceneDetail,
  SceneSave,
  UploadHistory,
  UploadInput,
  UploadReceipt,
  UploadResult,
  UploadSource,
} from '@everme/api-types';
import { isDeepStrictEqual } from 'node:util';
import { type ApiClient, SiteRequestError } from './api.js';
import { location, stamp } from './studio.js';
import type { Tool } from './toolSpec.js';

const base = '/api/admin/resources/uploads';
const scenes = '/api/admin/scenes';
const limit = 20;
const obj = (properties: Record<string, unknown>, required = Object.keys(properties)): Tool['inputSchema'] => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const code = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_:.-]*$', minLength: 1 };
const scope = { ...code, maxLength: 64 };
const source = obj({ scope, external_id: { ...code, maxLength: 160 } });
const item = obj(
  {
    source,
    source_version: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
    kind: { type: 'string', enum: ['document', 'thought', 'image', 'resource'] },
    title: { type: 'string', minLength: 1, maxLength: 180 },
    content: { type: 'string', minLength: 1, maxLength: 524288 },
    category: { type: 'string', minLength: 1, maxLength: 120 },
    tags: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 80 }, uniqueItems: true, maxItems: 100 },
    image_url: { type: 'string', pattern: '^/api/manuscript-images/[a-f0-9]{32}$' },
    entry: obj(
      {
        kind: { enum: ['link', 'book', 'article', 'resource'] },
        author: { type: 'string', maxLength: 180 },
        url: { type: 'string', maxLength: 2048 },
        note: { type: 'string', maxLength: 1500 },
      },
      ['kind'],
    ),
  },
  ['source', 'source_version', 'kind'],
);
const input = {
  items: { type: 'array', items: item, minItems: 1, maxItems: limit },
  scene_id: { type: 'string', pattern: '^[a-f0-9]{32}$', description: '由本人指定的已保存私人场景。省略则只入库。' },
};
const digest = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const ticket = obj({
  previews: { type: 'array', minItems: 1, maxItems: limit, items: digest },
  scene_revision: { type: 'integer', minimum: 0 },
  batch_id: digest,
});
interface Confirmation {
  previews: string[];
  scene_revision: number;
  batch_id: string;
}
interface Request {
  items: UploadInput[];
  scene_id?: string;
}
interface Verified {
  index: number;
  receipt: UploadReceipt;
  action: string;
  editor: string;
}
const sourceID = (s: UploadSource) => JSON.stringify([s.scope, s.external_id]);
function request(args: Record<string, unknown>): Request {
  const items = args.items as UploadInput[];
  if (new Set(items.map((i) => sourceID(i.source))).size !== items.length)
    throw Error('Only one item per source identity in each batch.');
  if (Buffer.byteLength(JSON.stringify(items)) > 4 * 1024 * 1024)
    throw Error('Split this batch into requests below 4 MiB.');
  return { items, ...(args.scene_id ? { scene_id: String(args.scene_id) } : {}) };
}
function confirmation(api: ApiClient, batch: Request, previews: string[], scene_revision: number): Confirmation {
  return { previews, scene_revision, batch_id: stamp(api.origin, 'uploads', { ...batch, previews, scene_revision }) };
}
async function inspect(api: ApiClient, batch: Request) {
  const rows: UploadResult[] = [];
  for (const [index, body] of batch.items.entries()) {
    try {
      const info = await api.request<UploadResult>('POST', base + '/plan', { body });
      if (info.committed !== false || !['create', 'update', 'conflict', 'unchanged'].includes(info.action))
        throw Error('Invalid preview.');
      rows.push(info);
    } catch (err) {
      if (err instanceof SiteRequestError && err.status === 404)
        throw Error('The selected site does not support source uploads. No changes made.');
      throw Error(
        'Cannot preview item ' + (index + 1) + '. Check the source, type, text and labels. Nothing was written.',
      );
    }
  }
  const target = batch.scene_id ? await api.request<SceneDetail>('GET', scenes + '/' + batch.scene_id) : null;
  let obstacle: string | undefined;
  if (rows.some((r) => !r.preview_id || r.action === 'conflict')) obstacle = 'source_conflict';
  else if (target) {
    if (target.source_missing || target.missing.length) obstacle = 'scene_incomplete';
    else if (!target.scene.rule) {
      const additions = rows.filter((r) => !r.receipt || !target.scene.keys.includes(r.receipt.key)).length;
      if (target.scene.keys.length + additions > 100) obstacle = 'scene_full';
    }
  }
  return { rows, target, obstacle };
}
function lookup(api: ApiClient, body: UploadSource) {
  return api.request<UploadReceipt | null>('POST', base + '/lookup', { body });
}
async function verify(api: ApiClient, sourceItem: UploadInput, saved: UploadResult) {
  const r = saved.receipt;
  if (
    !r ||
    !saved.committed ||
    r.source_version !== sourceItem.source_version ||
    sourceID(r) !== sourceID(sourceItem.source) ||
    r.state !== 'current' ||
    !r.key.startsWith(sourceItem.kind + ':')
  )
    throw Error('No receipt.');
  const stored = await lookup(api, sourceItem.source);
  if (!isDeepStrictEqual(stored, r)) throw Error('Receipt changed.');
  const detail = await api.request<ResourceDetail>('GET', '/api/admin/resources/' + encodeURIComponent(r.key));
  if (
    detail.item.status !== 'draft' ||
    detail.item.key !== r.key ||
    detail.item.revision !== r.revision ||
    !isDeepStrictEqual(detail.upload, r)
  )
    throw Error('Draft changed.');
  if (sourceItem.title !== undefined && detail.item.title !== sourceItem.title?.trim()) throw Error('Title changed.');
  if (sourceItem.kind === 'document') {
    const d = await api.request<{ content: string; format: string; content_revision: number }>(
      'GET',
      '/api/admin/posts/' + detail.item.id,
    );
    if (d.content_revision !== r.revision || d.format !== 'markdown' || d.content !== sourceItem.content)
      throw Error('Source changed.');
  } else if (sourceItem.kind === 'thought' && detail.thought?.content !== sourceItem.content?.trim())
    throw Error('Source changed.');
  else if (sourceItem.kind === 'image' && detail.item.url !== sourceItem.image_url) throw Error('Image changed.');
  else if (sourceItem.kind === 'resource') {
    const x = sourceItem.entry,
      e = detail.entry;
    if (
      !x ||
      !e ||
      x.kind !== e.kind ||
      e.author !== (x.author ?? '') ||
      e.note !== (x.note ?? '') ||
      e.url !== (x.url ?? '')
    )
      throw Error('Bookmark changed.');
  }
  return r;
}

async function route(api: ApiClient, before: SceneDetail, results: Verified[]) {
  const spec = before.scene;
  let saved = spec;
  const added = results.map((r) => r.receipt.key).filter((k) => !spec.keys.includes(k));
  if (!spec.rule && added.length) {
    const next = { ...spec, keys: [...spec.keys, ...added] };
    // Do not append to a changed scene or silently drop an unavailable item.
    const review = await api.request<SceneDetail>('POST', scenes + '/preview', { body: next });
    if (
      review.source_missing ||
      review.missing.length ||
      !isDeepStrictEqual(next, review.scene) ||
      !isDeepStrictEqual(
        review.items.map((i) => i.key),
        next.keys,
      )
    )
      throw Error('Review changed.');
    const revisions = new Map(before.items.map((i) => [i.key, i.revision]));
    for (const { receipt: r } of results) revisions.set(r.key, r.revision);
    if (review.items.some((i) => revisions.get(i.key) !== i.revision)) throw Error('Selection changed.');
    const data: SceneSave = {
      scene: review.scene,
      selection: review.items.map(({ key, revision }) => ({ key, revision })),
    };
    const applied = await api.request<SceneDetail>('PUT', scenes + '/' + spec.id, { body: data });
    if (!isDeepStrictEqual(applied.scene.keys, next.keys)) throw Error('Order changed.');
    saved = applied.scene;
  }
  const after = await api.request<SceneDetail>('GET', scenes + '/' + spec.id);
  if (!isDeepStrictEqual(after.scene, saved) || after.source_missing || after.missing.length)
    throw Error('Scene changed.');
  const members = new Map(after.items.map((i) => [i.key, i.revision]));
  const placement = results.map(({ receipt: r, index }) => {
    const included = members.get(r.key) === r.revision;
    const reason = included
      ? null
      : members.has(r.key)
        ? 'changed'
        : after.total > after.items.length
          ? 'filter_or_limit'
          : 'filter';
    return { index, key: r.key, included, reason };
  });
  return {
    id: spec.id,
    revision: after.scene.revision,
    mode: spec.rule ? 'automatic' : 'manual',
    appended: spec.rule ? 0 : added.length,
    verified: true,
    matched: placement.filter((i) => i.included).length,
    placement,
    ...location(after.scene),
  };
}

export function uploadTools(api: ApiClient): Tool[] {
  return [
    {
      name: 'everme_list_uploads',
      description:
        '仅在获准核对整个来源时使用。按精确的来源别名 scope 分页列出最近成功上传的版本、站内状态与当前场景编号。每页至多 10 项。没有正文、场景名称或其他来源。核对单项用 everme_get_upload。',
      inputSchema: obj(
        {
          scope,
          page: { type: 'integer', minimum: 1, maximum: 4294967295 },
          state: { type: 'string', enum: ['current', 'edited', 'unavailable'] },
        },
        ['scope'],
      ),
      handler: async (query) => {
        const alias = String(query.scope);
        if (alias.includes('..') || /^(?:sk-|gh[pousr]_|github_pat_)/i.test(alias))
          throw Error('Use a non-sensitive source alias.');
        const data = await api.request<UploadHistory>('GET', base, { query });
        if (data.items.some((r) => r.scope !== alias || (query.state && r.state !== query.state)))
          throw Error('This site cannot verify the requested source filter.');
        return {
          page: data.page,
          page_size: data.page_size,
          total: data.total,
          items: data.items.map((r) => ({ ...r, scene_ids: (data.scenes[r.key] ?? []).map((s) => s.id) })),
        };
      },
    },
    {
      name: 'everme_get_upload',
      description:
        '按来源别名 scope 与稳定编号 external_id 查看上次成功上传的回执和当前状态，不返回原文。未知来源返回 found=false。录音使用单独的录音工具。',
      inputSchema: source,
      handler: async (args) => {
        const receipt = await lookup(api, args as unknown as UploadSource);
        return { found: !!receipt, receipt };
      },
    },
    {
      name: 'everme_plan_upload',
      description:
        '预演 1–20 项来源资料。每项用 source:{scope,external_id} 及递增整数 source_version。文档用 title/content，动态用 content，收藏用 title/entry，独立图片用 title/image_url（已暂存回执）。可选既有分类和标签、指定一个已有私人场景。只预演，冲突先处理。',
      inputSchema: obj(input, ['items']),
      handler: async (args) => {
        const batch = request(args);
        const { rows, target, obstacle } = await inspect(api, batch);
        return {
          writes: 0,
          ready: !obstacle,
          blocked: obstacle ?? null,
          items: rows.map(({ action, reason, receipt }, index) => ({ index, action, reason, receipt })),
          scene: target
            ? {
                id: target.scene.id,
                revision: target.scene.revision,
                mode: target.scene.rule ? 'automatic' : 'manual',
                size: target.items.length,
              }
            : null,
          confirmation: obstacle
            ? null
            : confirmation(
                api,
                batch,
                rows.map((r) => String(r.preview_id)),
                target?.scene.revision ?? 0,
              ),
        };
      },
    },
    {
      name: 'everme_upload_resources',
      description:
        '提交已获授权的原始 items、原 scene_id（如有）和完整 confirmation。各来源独立提交并回读。若中断，先按来源查已保存回执。手动场景去重追加，自动场景核对实际入选。不会公开、删除或执行文件命令。',
      inputSchema: obj({ ...input, confirmation: ticket }, ['items', 'confirmation']),
      handler: async (args) => {
        const batch = request(args);
        const token = args.confirmation as Confirmation;
        if (!isDeepStrictEqual(token, confirmation(api, batch, token.previews, token.scene_revision)))
          throw Error('Site, target or upload inputs changed. Preview again.');
        const { rows, target, obstacle } = await inspect(api, batch);
        if (
          obstacle ||
          !isDeepStrictEqual(
            token.previews,
            rows.map((r) => r.preview_id),
          )
        )
          throw Error('Source changed or unavailable. Preview the original identifiers again. Nothing was written.');
        const replay = rows.every((r) => r.action === 'unchanged');
        if (
          target &&
          target.scene.revision !== token.scene_revision &&
          !(
            replay &&
            !target.scene.rule &&
            target.scene.revision === token.scene_revision + 1 &&
            rows.every((r) => r.receipt && target.scene.keys.includes(r.receipt.key))
          )
        )
          throw Error('Scene changed. Preview the original identifiers again. Nothing was written.');
        const results: Verified[] = [];
        for (const [index, body] of batch.items.entries()) {
          try {
            const saved = await api.request<UploadResult>('POST', base, {
              body: { input: body, preview_id: token.previews[index] },
            });
            const receipt = await verify(api, body, saved);
            results.push({
              index,
              receipt,
              action: saved.action,
              editor: '/admin/resources?item=' + encodeURIComponent(receipt.key),
            });
          } catch {
            return {
              visibility: 'private',
              verified: false,
              items: results,
              check_index: index,
              remaining: batch.items.length - index - 1,
              scene: null,
              next: 'Check everme_get_upload for this source before retrying. Keep all original source identities. Scene was not modified.',
            };
          }
        }
        try {
          const scene = target ? await route(api, target, results) : null;
          return { visibility: 'private', verified: true, items: results, scene };
        } catch {
          return {
            visibility: 'private',
            verified: true,
            items: results,
            scene: { id: batch.scene_id, verified: false },
            next: 'Sources saved. Check the existing scene and order with everme_get_scene. Do not recreate drafts.',
          };
        }
      },
    },
  ];
}
