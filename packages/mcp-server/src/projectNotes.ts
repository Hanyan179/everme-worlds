import type { ProjectFacts, ProjectEvent, ProjectNotebook } from '@everme/api-types';
import type { ApiClient } from './api.js';
import type { Tool } from './toolSpec.js';

const fields = ['objective', 'contribution', 'methods', 'result'] as const;
type TextKey = (typeof fields)[number];
const idPattern = '^[a-zA-Z0-9-]{1,64}$';
const safeId = new RegExp(idPattern);
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function requiredId(raw: unknown) {
  if (typeof raw !== 'string' || !safeId.test(raw)) throw Error('Use the existing project ID.');
  return raw;
}
function notebookPath(id: string) {
  return '/api/admin/projects/' + requiredId(id) + '/facts';
}
function textWithin(value: unknown, limit: number) {
  if (typeof value !== 'string' || Array.from(value).length > limit)
    throw Error('A project field exceeds the accepted length or is not text.');
  return value;
}
const eventKey = (event: ProjectEvent) => JSON.stringify([event.occurred, event.fact, event.source]);
export function notePlan(before: ProjectNotebook, input: Record<string, unknown>) {
  if (
    Object.keys(input).some((k) => !['id', 'revision', 'fields', 'appendEvents'].includes(k)) ||
    requiredId(input.id) !== before.id
  )
    throw Error('Only facts of this project can be edited here.');
  if (
    'fields' in input &&
    (!object(input.fields) || Object.keys(input.fields).some((key) => !fields.some((k) => key === k)))
  )
    throw Error('Unknown private project field.');
  if ('appendEvents' in input && !Array.isArray(input.appendEvents)) throw Error('Expected a list of project events.');
  const facts: ProjectFacts = { ...before.facts, events: [...before.facts.events] };
  const changedFields: TextKey[] = [];
  if (object(input.fields)) {
    for (const field of fields) {
      if (!(field in input.fields)) continue;
      const value = textWithin(input.fields[field], 2000);
      if (!value.trim()) throw Error('An automated update cannot clear a project field. Edit this in the owner view.');
      if (value === facts[field]) continue;
      changedFields.push(field);
      facts[field] = value;
    }
  }
  const seen = new Set(facts.events.map(eventKey));
  const events: ProjectEvent[] = [];
  if (Array.isArray(input.appendEvents)) {
    for (const v of input.appendEvents) {
      if (!object(v) || Object.keys(v).some((key) => !['occurred', 'fact', 'source'].includes(key)))
        throw Error('Unknown event field.');
      const event = {
        occurred: textWithin(v.occurred, 40).trim(),
        fact: textWithin(v.fact, 1000).trim(),
        source: textWithin(v.source, 500).trim(),
      };
      if (!event.fact || !event.source) throw Error('Each new event needs both a fact and its source.');
      if (seen.has(eventKey(event))) continue;
      seen.add(eventKey(event));
      events.push(event);
    }
  }
  if (facts.events.length + events.length > 250) throw Error('This project would exceed 250 events.');
  facts.events.push(...events);
  const summary = {
    id: before.id,
    revision: before.revision,
    changed: !!(events.length || changedFields.length),
    changedFields,
    appended: events.length,
    eventCount: facts.events.length,
    preview: '/admin/pages?tab=products#record-' + before.id,
  };
  return { facts, summary };
}
export async function readNotebook(api: ApiClient, raw: unknown) {
  const id = requiredId(raw);
  const data = await api.request<ProjectNotebook>('GET', notebookPath(id));
  if (data.id !== id || !object(data.facts) || !Array.isArray(data.facts.events))
    throw Error('Expected one project notebook.');
  return data;
}
export async function maintainNotebook(api: ApiClient, input: Record<string, unknown>, commit: boolean) {
  const current = await readNotebook(api, input.id);
  const { facts, summary } = notePlan(current, input);
  if (!commit) return { ...summary, applied: false };
  if (!Number.isSafeInteger(input.revision) || input.revision !== current.revision)
    throw Error('Missing or stale revision. Read and compare the current project before applying.');
  if (!summary.changed) return { ...summary, applied: false };
  const result = await api.request<ProjectNotebook>('PUT', notebookPath(current.id), {
    body: { revision: current.revision, facts },
  });
  const after = await readNotebook(api, current.id);
  if (
    after.revision !== result.revision ||
    fields.some((field) => facts[field] !== after.facts[field]) ||
    facts.events.length !== after.facts.events.length ||
    facts.events.some((event, i) => eventKey(event) !== eventKey(after.facts.events[i]))
  )
    throw Error('The project changed during read-back. Check its current state.');
  return { ...summary, applied: true, revision: after.revision };
}
const id = { type: 'string', pattern: idPattern };
const event = {
  type: 'object',
  additionalProperties: false,
  required: ['occurred', 'fact', 'source'],
  properties: {
    occurred: { type: 'string', maxLength: 40 },
    fact: { type: 'string', minLength: 1, maxLength: 1000 },
    source: { type: 'string', minLength: 1, maxLength: 500 },
  },
};
export function notebookTools(api: ApiClient): Tool[] {
  return [
    {
      name: 'everme_read_project_notebook',
      description: '读取一个项目的站长私有记录及版本。内容和来源仅供站长使用。',
      inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
      handler: (a) => readNotebook(api, a.id),
    },
    ...[false, true].map((commit): Tool => ({
      name: commit ? 'everme_update_project_notebook' : 'everme_plan_project_notebook',
      description: commit
        ? '按原版本更新本项目私人字段，追加去重的事实和出处，回读核对。不要代写未发生的经历。无法修改产品名称或发布状态。'
        : '预演一个项目的私人记录更新。列出变动字段和新增事项数，发生日期未知填空字符串，不补造月份或日期。',
      inputSchema: {
        type: 'object',
        properties: {
          id,
          revision: { type: 'integer', minimum: 0 },
          fields: {
            type: 'object',
            properties: Object.fromEntries(fields.map((k) => [k, { type: 'string', maxLength: 2000, minLength: 1 }])),
            additionalProperties: false,
          },
          appendEvents: { type: 'array', items: event, maxItems: 250 },
        },
        required: commit ? ['id', 'revision'] : ['id'],
        additionalProperties: false,
      },
      handler: (input) => maintainNotebook(api, input, commit),
    })),
  ];
}
