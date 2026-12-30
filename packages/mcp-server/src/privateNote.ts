// SPDX-License-Identifier: AGPL-3.0-only
// One document, zero or more explicit private references. Content and
// selections are separate commits. Never roll back a concurrent editor.
import { createHash, randomUUID } from 'node:crypto';
import type { ResourcePage } from '@everme/api-types';
import type { ApiClient } from './api.js';
import { maintainPlace, places, readPlace } from './places.js';
import type { Tool } from './toolSpec.js';

type Input = Record<string, unknown>;
type Draft = (input: Input) => Promise<{ key: string; revision: number }>;
interface Revision {
  place: string;
  revision: number;
}
const note = {
  title: { type: 'string', minLength: 1, maxLength: 180 },
  content: { type: 'string', minLength: 1, maxLength: 524288 },
  places: { type: 'array', items: { type: 'string', enum: [...places] }, maxItems: places.length, uniqueItems: true },
};
const labels = {
  category: { type: 'string', minLength: 1, maxLength: 120 },
  tags: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 200 }, maxItems: 100, uniqueItems: true },
};
interface Labels {
  category?: string;
  tags?: string[];
}
const metadata = (args: Input): Labels => ({
  ...(typeof args.category === 'string' ? { category: args.category } : {}),
  ...(Array.isArray(args.tags) ? { tags: [...(args.tags as string[])].sort() } : {}),
});
const sameLabels = (row: { category: string | null; tags: string[] }, values: Labels) =>
  (values.category === undefined || row.category === values.category) &&
  (values.tags === undefined || JSON.stringify([...row.tags].sort()) === JSON.stringify(values.tags));
const stamp = {
  request_id: { type: 'string', format: 'uuid' },
  preview_id: { type: 'string', pattern: '^[a-f0-9]{64}$' },
  document_id: { type: 'integer', minimum: 0 },
  document_revision: { type: 'integer', minimum: 0 },
  revisions: {
    type: 'array',
    maxItems: places.length,
    items: {
      type: 'object',
      properties: { place: note.places.items, revision: { type: 'integer', minimum: 0 } },
      required: ['place', 'revision'],
      additionalProperties: false,
    },
  },
};
const shape = (properties: Input, required = Object.keys(properties)) => ({
  type: 'object' as const,
  properties,
  required,
  additionalProperties: false,
});

// This checksum detects accidental edits to a plan. Authorization is checked
// independently for each call and by the service on every write.
const fingerprint = (
  site: string,
  title: string,
  body: string,
  request: string,
  id: number,
  version: number,
  revisions: Revision[],
  selection: Labels,
) =>
  createHash('sha256')
    .update(
      JSON.stringify([
        site,
        title,
        body,
        request,
        id,
        version,
        revisions.map((row) => [row.place, row.revision]),
        ...(Object.keys(selection).length ? [selection] : []),
      ]),
    )
    .digest('hex');

interface Source {
  title: string;
  content: string;
  format: string;
  status: string;
  content_revision: number;
}
const matches = (row: Source, title: string, body: string) =>
  row.status === 'draft' && row.format === 'markdown' && row.title === title && row.content.trim() === body;

export function privateNoteTools(api: ApiClient, create: Draft): Tool[] {
  const get = (id: number) => api.request<Source>('GET', '/api/admin/posts/' + id);
  async function inspect(title: string, content: string, targets: string[], selection: Labels) {
    if (selection.category !== undefined) {
      const categories = await api.request<{ name: string }[]>('GET', '/api/admin/categories');
      if (!categories.some((c) => c.name === selection.category))
        throw Error('Unknown category. Check labels or use everme_ensure_category.');
    }
    if (selection.tags?.length) {
      const tags = await api.request<{ name: string }[]>('GET', '/api/admin/tags');
      if (!selection.tags.every((name) => tags.some((t) => t.name === name)))
        throw Error('Unknown tag. Check labels or use everme_ensure_tag.');
    }
    if (!title || !content || content.includes('\0') || Buffer.byteLength(content) > 524288 || /[\r\n]/.test(title))
      throw Error('Use a single-line title and 1–524288 bytes of plain Markdown.');
    const list = await api.request<ResourcePage>('GET', '/api/admin/resources', {
      query: { kind: 'document', q: title, page_size: 100 },
    });
    const found = list.items.filter((row) => row.title === title);
    if (list.total > list.items.length || found.length > 1 || (found.length === 1 && found[0].status !== 'draft'))
      throw Error('Ambiguous or non-private title. Inspect the existing entries before continuing.');
    const id = found.length ? Number(found[0].id) : 0;
    if (id) {
      if (!sameLabels(found[0], selection))
        throw Error('Same title, different classification. Plan a separate organization change.');
      const current = await get(id);
      if (!matches(current, title, content) || current.content_revision !== found[0].revision)
        throw Error('Same title, different document. Compare document:' + id + ' before updating. No write made.');
    }
    const locations = await Promise.all(
      targets.map(async (place) => {
        const state = await readPlace(api, place);
        const existing = state.config.items.some((item) => item.kind === 'document' && item.id === id);
        if (!existing && state.config.items.length >= 100)
          throw Error('Selection full: ' + place + '. Nothing written.');
        return {
          place,
          revision: state.config.revision,
          action: existing ? 'keep' : 'append',
          preview: state.preview,
          editor: '/admin/pages?tab=worlds#private-' + place,
        };
      }),
    );
    return { id, version: found[0]?.revision ?? 0, locations };
  }
  return [
    {
      name: 'everme_plan_note',
      description:
        '预演一篇私人 Markdown 笔记。只比对同名私人文档，返回复用或新建、用户指定地点的追加计划和确认参数。没有指定位置就传空数组。可指定现有 category 和 tags，复用时不覆盖已有分类。不写入。',
      inputSchema: shape({ ...note, ...labels }, Object.keys(note)),
      handler: async (args) => {
        const title = String(args.title).trim(),
          content = String(args.content).trim();
        const { id, version, locations } = await inspect(title, content, args.places as string[], metadata(args));
        const revisions = locations.map(({ place, revision }) => ({ place, revision }));
        const request = randomUUID();
        return {
          writes: 0,
          visibility: 'private',
          document: id ? 'reuse' : 'create',
          locations,
          ...metadata(args),
          confirmation: {
            request_id: request,
            document_id: id,
            document_revision: version,
            revisions,
            preview_id: fingerprint(api.origin, title, content, request, id, version, revisions, metadata(args)),
          },
        };
      },
    },
    {
      name: 'everme_save_note',
      description:
        '仅按授权把预演的原参数和 confirmation 原样提交。新建或复用同一份私人草稿，追加到指定私人选编并逐处回读。若 verified 为 false，保留已完成部分，重新核对再继续。',
      inputSchema: shape({ ...note, ...labels, confirmation: shape(stamp) }, [...Object.keys(note), 'confirmation']),
      handler: async (args) => {
        const title = String(args.title).trim(),
          content = String(args.content).trim();
        const targets = args.places as string[];
        const plan = args.confirmation as {
          request_id: string;
          document_id: number;
          document_revision: number;
          revisions: Revision[];
          preview_id: string;
        };
        const { request_id: request, document_id: expected, document_revision: revision, revisions } = plan;
        if (
          plan.preview_id !==
            fingerprint(api.origin, title, content, request, expected, revision, revisions, metadata(args)) ||
          targets.length !== revisions.length ||
          targets.some((place, i) => place !== revisions[i].place)
        )
          throw Error('The note or destinations changed. Preview again.');
        const current = await inspect(title, content, targets, metadata(args));
        if (
          (expected && (expected !== current.id || revision !== current.version)) ||
          current.locations.some((row, i) => row.action !== 'keep' && row.revision !== revisions[i].revision)
        )
          throw Error('Stale draft or scene selection. Preview again before saving.');
        const saved = current.id
          ? { key: 'document:' + current.id, revision: current.version }
          : await create({ kind: 'document', title, content, ...metadata(args), request_id: request });
        const id = Number(saved.key.slice('document:'.length));
        const reference = { kind: 'document', id } as const;
        const checked: typeof current.locations = [];
        const receipt = {
          key: saved.key,
          revision: saved.revision,
          reference,
          reused: !!current.id,
          editor: '/admin/posts/edit/' + id,
          locations: checked,
        };
        let stage = 'document';
        try {
          for (const location of current.locations) {
            stage = location.place;
            const input = { place: location.place, items: [reference], mode: 'append' };
            const preview = await maintainPlace(api, input, false);
            if (
              preview.revision !== location.revision ||
              !('unavailable' in preview) ||
              preview.unavailable.some((row) => row.kind === 'document' && row.id === id)
            )
              throw Error('Review the selection.');
            const result = preview.changed
              ? await maintainPlace(api, { ...input, revision: preview.revision }, true)
              : preview;
            const after = await readPlace(api, location.place);
            if (
              after.config.revision !== result.revision ||
              !after.resolved.some((row) => row.reference.kind === 'document' && row.reference.id === id)
            )
              throw Error('Selection changed.');
            checked.push({ ...location, revision: after.config.revision });
          }
          stage = 'document';
          const after = await get(id);
          if (!matches(after, title, content) || after.content_revision !== saved.revision)
            throw Error('Document changed.');
          if (args.category !== undefined || args.tags !== undefined) {
            const item = await api.request<{ item: { category: string | null; tags: string[]; revision: number } }>(
              'GET',
              '/api/admin/resources/' + saved.key,
            );
            if (item.item.revision !== saved.revision || !sameLabels(item.item, metadata(args)))
              throw Error('Classification changed.');
          }
          return { ...receipt, ...metadata(args), verified: true, visibility: 'private' };
        } catch {
          return {
            ...receipt,
            verified: false,
            check: stage,
            next: 'Read the document and selections again. Do not create another draft.',
          };
        }
      },
    },
  ];
}
