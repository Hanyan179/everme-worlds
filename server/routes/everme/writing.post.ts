import type { AiWritingTarget, WritingSkills } from '@everme/api-types';
import { assertBodySize, defineEventHandler, getHeader, readBody } from 'nitro/h3';
import { composeStudio, writingInput, WritingFailure } from '../../writing/studio';
export default defineEventHandler(async (event) => {
  const auth = getHeader(event, 'authorization');
  const headers = { 'cache-control': 'private, no-store' };
  const error = (status: number, code: string) => Response.json({ code }, { status, headers });
  if (!auth?.startsWith('Bearer ')) return error(401, 'ai_unauthorized');
  if (getHeader(event, 'content-type')?.split(';')[0] !== 'application/json') return error(415, 'ai_writing_invalid');
  await assertBodySize(event, 700_000);
  const input = writingInput.safeParse(await readBody(event));
  if (
    !input.success ||
    input.data.messages.some((m, i) => m.role !== (i % 2 ? 'assistant' : 'user')) ||
    input.data.messages.at(-1)?.role !== 'user'
  )
    return error(400, 'ai_writing_invalid');
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, event.req.signal, AbortSignal.timeout(320_000)]);
  const base = process.env.BACKEND_URL || 'http://backend-rs:3002';
  const call = (path: string, body?: unknown, requestSignal?: AbortSignal | null) =>
    fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        authorization: auth,
        'content-type': 'application/json',
        accept: path === '/api/admin/ai/chat' ? 'text/event-stream' : 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: requestSignal ? AbortSignal.any([signal, requestSignal]) : signal,
      redirect: 'error',
    });
  const choice = input.data.model_selection;
  const query = choice ? '?' + new URLSearchParams(choice).toString() : '';
  const [settings, catalog] = await Promise.all([
    call('/api/admin/ai/writing' + query),
    call('/api/admin/writing-skills'),
  ]);
  if (!settings.ok) {
    const details = (await settings.json().catch(() => null)) as { code?: string } | null;
    return error(settings.status, details?.code ?? 'ai_connection_failed');
  }
  if (!catalog.ok) return error(catalog.status, 'ai_writing_skill_unavailable');
  const target = (await settings.json()) as AiWritingTarget;
  const selected = ((await catalog.json()) as WritingSkills).skills.find(
    (s) => s.id === (input.data.skill_id ?? 'studio') && s.enabled,
  );
  if (!selected || !selected.tools) return error(409, 'ai_writing_skill_unavailable');
  const skill = selected.instructions;
  const requestId = crypto.randomUUID();
  const started = Date.now();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(s) {
      const emit = (value: Record<string, unknown>) => {
        if (['start', 'tool', 'activity', 'warning', 'error', 'done'].includes(String(value.type))) {
          const record = {
            requestId,
            event: value.type,
            tool: value.name,
            state: value.state,
            task: value.task,
            code: value.code,
            elapsedMs: Date.now() - started,
          };
          console.info('[everme.writing]', JSON.stringify(record));
        }
        if (!controller.signal.aborted) s.enqueue(encoder.encode('data: ' + JSON.stringify(value) + '\n\n'));
      };
      void composeStudio(input.data, target, skill, call, signal, emit)
        .catch((e: unknown) => {
          emit({
            type: 'error',
            code: e instanceof WritingFailure ? e.message : signal.aborted ? 'ai_timeout' : 'ai_tools_failed',
          });
        })
        .finally(() => {
          if (!controller.signal.aborted) s.close();
        });
    },
    cancel() {
      controller.abort();
    },
  });
  return new Response(stream, {
    headers: {
      ...headers,
      'x-everme-request-id': requestId,
      'content-type': 'text/event-stream; charset=utf-8',
      'x-accel-buffering': 'no',
    },
  });
});
