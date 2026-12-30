import type {
  RecordingInput,
  RecordingCapabilities,
  RecordingReceipt,
  RecordingSubmission,
  ResourceDetail,
  ResourceItem,
} from '@everme/api-types';
import { SiteRequestError, type ApiClient } from './api.js';
import type { Tool } from './toolSpec.js';
import { tagFilters } from './places.js';
import { transcribeRecording } from './recordingSpeech.js';

const base = '/api/admin/recordings';
const read = (api: ApiClient, key: string) =>
  api.request<ResourceDetail>('GET', '/api/admin/resources/' + encodeURIComponent(key));

export async function recordingCapabilities(api: ApiClient) {
  try {
    const caps = await api.request<RecordingCapabilities>('GET', base + '/capabilities');
    return caps?.protocol === 1 &&
      caps.private_only === true &&
      caps.max_audio_bytes > 0 &&
      caps.max_transcript_bytes > 0
      ? caps
      : null;
  } catch (e) {
    if (e instanceof SiteRequestError && (e.status === 404 || e.status === 405)) return null;
    throw e;
  }
}

export async function planRecording(api: ApiClient, input: RecordingInput) {
  const plan = await api.request<RecordingReceipt>('POST', base + '/plan', { body: input });
  if (
    !plan ||
    plan.committed !== false ||
    !Number.isSafeInteger(plan.revision) ||
    !['create', 'update', 'unchanged'].includes(plan.action) ||
    plan.source_version !== input.source_version
  )
    throw Error('This site does not support recording previews.');
  return plan;
}

// The CLI sends the file directly to the owner service. Neither the model nor
// the MCP transport ever needs filesystem access or a base64 copy of the sound.
export async function importRecording(api: ApiClient, input: RecordingInput, revision: number, audio?: Blob) {
  const form = new FormData();
  const payload: RecordingSubmission = { input, expected_revision: revision };
  form.append('metadata', JSON.stringify(payload));
  if (audio) form.append('audio', audio, 'recording');
  const result = await api.request<RecordingReceipt>('POST', base + '/import', { body: form });
  if (!result?.committed || !result.key || !/^recording:[1-9][0-9]*$/.test(result.key))
    throw Error('Missing recording receipt. Check the same source before retrying.');
  const row = await read(api, result.key);
  const saved = row.recording;
  if (
    !saved ||
    row.item.key !== result.key ||
    row.item.status !== 'draft' ||
    row.item.revision !== result.revision ||
    saved.scope !== input.scope ||
    saved.external_id !== input.external_id ||
    saved.source_version !== input.source_version ||
    saved.source_title !== input.title ||
    (input.capture != null &&
      (!saved.capture ||
        input.capture.device !== saved.capture.device ||
        input.capture.part !== saved.capture.part ||
        input.capture.duration_ms !== saved.capture.duration_ms ||
        input.capture.session_id !== saved.capture.session_id ||
        JSON.stringify(input.capture.marks_ms) !== JSON.stringify(saved.capture.marks_ms))) ||
    (input.recorded_at != null && saved.recorded_at !== input.recorded_at) ||
    (input.audio_sha256 != null && saved.audio_sha256 !== input.audio_sha256) ||
    (input.transcript != null && saved.transcript !== input.transcript)
  )
    throw Error('Source changed during read-back. Check the existing recording.');
  return { ...result, verified: true, analysis: saved.analysis?.state ?? null };
}

const id = { type: 'string', minLength: 1, pattern: '^[A-Za-z0-9_:.@-]+$' };
const source = {
  scope: { ...id, maxLength: 64 },
  external_id: { ...id, maxLength: 200 },
  source_version: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
  title: { type: 'string', minLength: 1, maxLength: 180 },
  recorded_at: { type: 'string', format: 'date-time' },
  transcript: { type: 'string', minLength: 1, maxLength: 1048576 },
};
const required = ['scope', 'external_id', 'source_version', 'title', 'transcript'];

// Only connector-supplied text is accepted from a model. No path or URL fields.
export function recordingTools(api: ApiClient): Tool[] {
  return [
    {
      name: 'everme_analyze_recording',
      description:
        '按指定录音编号和站内版本请求后台分人转写、场景和角色识别与自动标签。仅返回排队状态；不登记声纹。后台异步处理，稍后用 everme_get_resource 核对。',
      inputSchema: {
        type: 'object',
        properties: {
          key: { type: 'string', pattern: '^recording:[1-9][0-9]*$' },
          revision: { type: 'integer', minimum: 1 },
        },
        required: ['key', 'revision'],
        additionalProperties: false,
      },
      handler: async ({ key, revision }) => {
        if (!(await recordingCapabilities(api))?.analysis_enabled)
          throw Error('Recording analysis is disabled on this site.');
        const job = await api.request<{ state: string }>('POST', base + '/' + String(key).split(':')[1] + '/analyze', {
          body: { revision },
        });
        return { key, state: job.state, completed: false };
      },
    },
    {
      name: 'everme_transcribe_recording',
      description:
        '在站长自己的电脑上离线识别指定私人录音，保留原音、手写批注和外部原文。只返回核对结果，不返回音频或正文。需安装本机离线模型。',
      inputSchema: {
        type: 'object',
        properties: {
          key: { type: 'string', pattern: '^recording:[1-9][0-9]*$' },
          revision: { type: 'integer', minimum: 1 },
        },
        required: ['key', 'revision'],
        additionalProperties: false,
      },
      handler: async ({ key, revision }) => {
        if ((await recordingCapabilities(api))?.speech_protocol !== 1)
          throw Error('Update the site for private transcription.');
        return transcribeRecording(api, String(key), Number(revision));
      },
    },
    ...[false, true].map((commit): Tool => ({
      name: commit ? 'everme_import_recording' : 'everme_plan_recording',
      description: commit
        ? '按预演的原参数和 expected_revision 保存私人录音转写并回读。相同来源编号和版本可重试。仅传来源原文，个人笔记另写。'
        : '预演已有的私人录音转写。scope 是来源账号别名，external_id 是来源内稳定编号，source_version 是递增的源版本。录音时间未知时省略。只有原音时用本机 recordings 命令。',
      inputSchema: {
        type: 'object',
        properties: commit ? { ...source, expected_revision: { type: 'integer', minimum: 0 } } : source,
        required: commit ? [...required, 'expected_revision'] : required,
        additionalProperties: false,
      },
      handler: async ({ expected_revision, ...fields }) => {
        const input = { recorded_at: null, audio_sha256: null, ...fields } as RecordingInput;
        return commit ? importRecording(api, input, Number(expected_revision)) : planRecording(api, input);
      },
    })),
    {
      name: 'everme_annotate_recording',
      description:
        '只改本人的录音标题、批注、主分类或已有标签，回读验证。用最近读取的 revision，tags 为完整列表。标题传空字符串恢复来源标题。',
      inputSchema: {
        type: 'object',
        properties: {
          key: { type: 'string', pattern: '^recording:[1-9][0-9]*$' },
          revision: { type: 'integer', minimum: 1 },
          title: { type: 'string', maxLength: 180 },
          category: { type: ['string', 'null'] },
          notes: { type: 'string', maxLength: 1048576 },
          tags: tagFilters.tags,
        },
        required: ['key', 'revision'],
        additionalProperties: false,
      },
      handler: async ({ key, ...body }) => {
        const saved = await api.request<ResourceItem>('PUT', base + '/' + String(key).split(':')[1], { body });
        const row = await read(api, String(key));
        if (
          !row.recording ||
          row.item.status !== 'draft' ||
          row.item.revision !== saved.revision ||
          (body.title !== undefined && (row.recording.custom_title ?? '') !== body.title) ||
          (body.category !== undefined && row.item.category !== body.category) ||
          (body.notes !== undefined && row.recording.notes !== body.notes) ||
          (Array.isArray(body.tags) &&
            JSON.stringify([...row.item.tags].sort()) !== JSON.stringify([...body.tags].sort()))
        )
          throw Error('Recording changed during read-back. Check the current version.');
        return {
          key,
          revision: row.item.revision,
          ...(body.category !== undefined ? { category: row.item.category } : {}),
          verified: true,
        };
      },
    },
  ];
}
