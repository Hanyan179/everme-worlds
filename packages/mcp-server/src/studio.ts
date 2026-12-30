// SPDX-License-Identifier: AGPL-3.0-only
// An owner can organize existing drafts and curate named scenes. These tools
// never take arbitrary URLs, commands, raw SQL, publishing or deletion flags.
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type {
  OrganizationReport,
  ResourceInventory,
  SceneDetail,
  SceneIndex,
  SceneRule,
  SceneSave,
  SceneSpec,
  Version,
} from '@everme/api-types';
import { type ApiClient, SiteRequestError } from './api.js';
import { places } from './places.js';
import {
  bindTemplate,
  installedTemplate,
  parseTemplate,
  sceneTemplateSchema,
  templateOf,
  type LocalBindings,
} from './sceneTemplate.js';
import type { Tool } from './toolSpec.js';

type Input = Record<string, unknown>;
interface Category {
  id: number;
  parent_id: number | null;
  name: string;
}
const object = (properties: Input, required = Object.keys(properties)): Tool['inputSchema'] => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const id = { type: 'integer', minimum: 1 };
const categoryName = { type: 'string', minLength: 1, maxLength: 120 };
const resourceKey = {
  type: 'string',
  pattern: '^(?:(?:document|thought|recording):[1-9][0-9]*|(?:resource|image):[A-Za-z0-9_-]{1,128})$',
};
const version = object({ key: resourceKey, revision: id });
const selection = { type: 'array', items: version, maxItems: 100, uniqueItems: true };
const confirmation = { type: 'string', pattern: '^[a-f0-9]{64}$' };
const organization = {
  action: { type: 'string', enum: ['category', 'clear_category', 'add_tags', 'remove_tags'] },
  items: { ...selection, minItems: 1, maxItems: 200 },
  category: categoryName,
  tags: {
    type: 'array',
    items: { type: 'string', minLength: 1, maxLength: 200 },
    uniqueItems: true,
    minItems: 1,
    maxItems: 50,
  },
};
const sceneId = { type: 'string', pattern: '^[0-9a-f]{32}$' };
const sceneRule = {
  category_id: {
    anyOf: [{ type: 'integer', minimum: 0 }, { type: 'null' }],
    description: '父分类包含子分类，0 为未分类，省略或 null 表示全部。',
  },
  tag_ids: { type: 'array', items: id, uniqueItems: true, maxItems: 100 },
  match_any: { type: 'boolean' },
  untagged: { type: 'boolean' },
  kind: { type: 'string', enum: ['', 'document', 'thought', 'resource', 'image', 'recording'] },
  media: { type: 'string', enum: ['', 'game', 'book', 'music', 'photo'] },
  status: { type: 'string', enum: ['', 'draft', 'published', 'modified', 'scheduled'] },
  q: { type: 'string', maxLength: 200 },
  limit: { type: 'integer', minimum: 1, maximum: 100 },
};
const sceneFields = {
  id: sceneId,
  revision: { type: 'integer', minimum: 0 },
  name: { type: 'string', minLength: 1, maxLength: 80 },
  summary: { type: 'string', maxLength: 280 },
  place: { type: 'string', enum: [...places] },
  look: {
    type: 'string',
    maxLength: 96,
    description: '用 everme_list_scenes 返回的当前地点画风标识，空字符串为原景。',
  },
  keys: { type: 'array', items: resourceKey, uniqueItems: true, maxItems: 100 },
  rule: { anyOf: [object(sceneRule, []), { type: 'null' }] },
};
const studio = '/api/admin/scenes';
const assets = '/api/admin/resources';
const categories = '/api/admin/categories';

// A plan is portable across client restarts. This checksum just detects input
// changes. Owner authentication and transactional revision checks live on site.
export function stamp(site: string, action: string, input: unknown) {
  return createHash('sha256')
    .update(
      JSON.stringify([site, action, input], (_, value: unknown) => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
      }),
    )
    .digest('hex');
}
function normalizeRule(input: Partial<SceneRule>): SceneRule {
  return {
    category_id: null,
    tag_ids: [],
    match_any: false,
    untagged: false,
    kind: '',
    media: '',
    status: '',
    q: '',
    limit: 100,
    ...input,
  };
}
function normalizeScene(args: Input): SceneSpec {
  if ((args.id === undefined) !== (args.revision === undefined))
    throw Error('Supply both id and revision to update a scene.');
  if ((args.keys === undefined && !args.rule) || (args.rule && (args.keys as string[] | undefined)?.length))
    throw Error('Choose an ordered keys array or an automatic rule. Never mix the two.');
  return {
    id: (args.id as string | undefined) ?? randomUUID().replaceAll('-', ''),
    revision: Number(args.revision ?? 0),
    name: String(args.name),
    summary: String(args.summary ?? ''),
    place: args.place as SceneSpec['place'],
    look: String(args.look ?? ''),
    keys: (args.keys as string[] | undefined) ?? [],
    rule: args.rule ? normalizeRule(args.rule as Partial<SceneRule>) : null,
  };
}
export function location(s: SceneSpec) {
  const world = ['valley', 'prairie', 'coast', 'alpine'].includes(s.place) ? 'earth' : s.place;
  return {
    admin_path: '/admin/scenes?id=' + s.id,
    preview_path:
      '/worlds/' +
      world +
      '?place=' +
      s.place +
      '&edition=private' +
      (s.look ? '&look=' + s.look : '') +
      '&studio=' +
      s.id,
  };
}
const versions = (detail: SceneDetail): Version[] => detail.items.map(({ key, revision }) => ({ key, revision }));
const describe = (detail: SceneDetail) => ({
  visibility: 'private',
  scene: detail.scene,
  ...location(detail.scene),
  total: detail.total,
  missing: detail.missing,
  source_missing: detail.source_missing,
  items: detail.items.map(({ key, revision, title, category, tags }) => ({ key, revision, title, category, tags })),
});
export function studioTools(api: ApiClient): Tool[] {
  const read = (sceneId: string) => api.request<SceneDetail>('GET', studio + '/' + sceneId);
  const categoryList = () => api.request<Category[]>('GET', categories);
  const preview = async (body: SceneSpec) => {
    const detail = await api.request<SceneDetail>('POST', studio + '/preview', { body });
    const save: SceneSave = { scene: detail.scene, selection: versions(detail) };
    return { writes: 0, ...describe(detail), save: { ...save, confirmation: stamp(api.origin, 'scene', save) } };
  };
  return [
    {
      name: 'everme_get_inventory',
      description:
        '核对五类资源总数、草稿、待发布修改、未分类、无标签和回收站数量，返回分类树与标签的使用量。uncategorized_drafts 是待归类的私人草稿。scene_filters 只列自动场景与分类和标签编号的关系。无原文。子分类已包含在上级计数内。',
      inputSchema: object({}),
      handler: async () => {
        const [data, nodes, labels] = await Promise.all([
          api.request<ResourceInventory>('GET', assets + '/inventory'),
          categoryList(),
          api.request<{ id: number; name: string }[]>('GET', '/api/admin/tags'),
        ]);
        const counts = new Map(data.categories.map((c) => [c.id, c]));
        const tags = new Map(data.tags.map((t) => [t.id, t]));
        return {
          total: data.kinds.reduce((n, k) => n + k.total, 0),
          kinds: data.kinds,
          scene_filters: data.scene_filters.map(({ id, category_id, tag_ids }) => ({ id, category_id, tag_ids })),
          categories: nodes.map(({ id, name, parent_id }) => ({
            id,
            name,
            parent_id,
            direct: counts.get(id)?.direct ?? 0,
            total: counts.get(id)?.total ?? 0,
          })),
          tags: labels.map(({ id, name }) => ({
            id,
            name,
            total: tags.get(id)?.total ?? 0,
            projects: tags.get(id)?.projects ?? 0,
          })),
        };
      },
    },
    {
      name: 'everme_ensure_category',
      description:
        '按站长要求创建主分类或子分类。省略 parent_id 表示顶层。只复用同名且同一父级的分类，不移动已有分类。',
      inputSchema: object({ name: categoryName, parent_id: { anyOf: [id, { type: 'null' }] } }, ['name']),
      handler: async (args) => {
        const name = String(args.name).trim(),
          parent = args.parent_id ?? null;
        if (!name || /[\p{Cc}]/u.test(name)) throw Error('Use a single-line category name.');
        const all = await categoryList();
        if (parent !== null && !all.some((n) => n.id === parent))
          throw Error('Parent category missing. Read the category tree again.');
        let match = all.find((c) => c.name === name);
        let created = false;
        if (!match) {
          try {
            await api.request('POST', categories, { body: { name, parent_id: parent } });
            created = true;
          } catch (e) {
            if (!(e instanceof SiteRequestError && e.status === 409)) throw e;
          }
          match = (await categoryList()).find((c) => c.name === name);
        }
        if (!match || match.parent_id !== parent)
          throw Error('Category name or path conflict. Inspect the tree. No existing category was moved.');
        return {
          id: match.id,
          name,
          parent_id: parent,
          created,
          verified: true,
          admin_path: '/admin/resources?category=' + match.id,
        };
      },
    },
    {
      name: 'everme_plan_organization',
      description:
        '预演一批私人草稿的分类或标签调整。items 为 key 和 revision。category 指向现有分类全名，clear_category 明确移除分类。标签须已存在。不会改正文或发布。',
      inputSchema: object(organization, ['action', 'items']),
      handler: async (args) => {
        const report = await api.request<OrganizationReport>('POST', assets + '/organize/plan', { body: args });
        return { writes: 0, changes: report.changes, confirmation: stamp(api.origin, 'organize', args) };
      },
    },
    {
      name: 'everme_organize_resources',
      description:
        '仅按授权提交预演的原参数及 confirmation，逐项核对草稿版本。冲突整批中止。成功回执含 verified 和最新编号，重复整理不重复修改。',
      inputSchema: object({ ...organization, confirmation }, ['action', 'items', 'confirmation']),
      handler: async ({ confirmation, ...input }) => {
        if (stamp(api.origin, 'organize', input) !== confirmation)
          throw Error('Organization inputs changed. Preview again.');
        return api.request<OrganizationReport>('POST', assets + '/organize', { body: input });
      },
    },
    {
      name: 'everme_list_scenes',
      description: '列出自建私人场景、登记地点、可选画风和当前命中数。不会读取原件或替换地点选编。',
      inputSchema: object({}),
      handler: async () => api.request<SceneIndex>('GET', studio),
    },
    {
      name: 'everme_get_scene',
      description: '按稳定编号回读自建场景、版本、筛选规则、当前选材和失效引用。不含原件和附件。',
      inputSchema: object({ id: sceneId }),
      handler: async (args) => describe(await read(String(args.id))),
    },
    {
      name: 'everme_export_scene_template',
      description:
        '从指定的私人场景提取可复用模板。只返回地点、画风和条件结构。不会返回场景名称、正文、原件编号、关键词、分类名或站点地址。不会发送或发布。',
      inputSchema: object({ id: sceneId }),
      handler: async ({ id }) => ({ writes: 0, template: templateOf((await read(String(id))).scene) }),
    },
    {
      name: 'everme_plan_scene_from_template',
      description:
        '仅在自己的站点预演新场景。传接收的 template、本地名称 name、bindings。手选用本地 keys。自动条件中的 local 分类、标签数和关键词需分别匹配自己的 category_id、tag_ids 和 q。全库匹配需要明确 allow_all。检查后才按授权用 everme_save_scene 提交 save。',
      inputSchema: object({
        template: sceneTemplateSchema,
        name: sceneFields.name,
        bindings: object(
          {
            category_id: id,
            tag_ids: sceneRule.tag_ids,
            q: sceneRule.q,
            keys: sceneFields.keys,
            allow_all: { type: 'boolean' },
          },
          [],
        ),
      }),
      handler: async ({ template, name, bindings }) => {
        const t = parseTemplate(template);
        const catalog = await api.request<SceneIndex>('GET', studio);
        if (!installedTemplate(t, catalog))
          throw Error('This place or look is not installed on the destination site. No fallback was selected.');
        return preview(normalizeScene({ name, ...bindTemplate(t, bindings as LocalBindings) }));
      },
    },
    {
      name: 'everme_plan_scene',
      description:
        '预演自建私人场景，手动传 keys，自动传 rule（分类与标签用编号，最近更新优先）。新建省略 id 和 revision，修改先读回完整配置。检查 items，再按授权传回 save 对象。',
      inputSchema: object(sceneFields, ['name', 'place']),
      handler: async (args) => preview(normalizeScene(args)),
    },
    {
      name: 'everme_save_scene',
      description:
        '仅提交预演返回的完整 save 对象，校验画风、场景版本、选材顺序和资源版本。保存后再读取场景，核对 verified 和 selection_current。永不发布。',
      inputSchema: object({ scene: object(sceneFields), selection, confirmation }),
      handler: async ({ confirmation, ...body }) => {
        if (stamp(api.origin, 'scene', body) !== confirmation) throw Error('Scene inputs changed. Preview again.');
        const scene = body.scene as SceneSpec;
        const result = await api.request<SceneDetail>('PUT', studio + '/' + scene.id, { body });
        const after = await read(scene.id);
        return {
          ...describe(after),
          applied: result.applied,
          verified: isDeepStrictEqual(result.scene, after.scene),
          selection_current: isDeepStrictEqual(body.selection, versions(after)) && !after.source_missing,
        };
      },
    },
  ];
}
