import type { AiChatReply, AiChatRequest, TranslatedDraft, TranslationRequest } from '@everme/api-types';
import { jsonAuthHeaders } from '@/lib/authToken';
import { AiConfigurationError } from './aiProviders';

async function post(path: string, request: unknown, signal?: AbortSignal, stream = false) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { ...jsonAuthHeaders(), ...(stream ? { Accept: 'text/event-stream' } : {}) },
    body: JSON.stringify(request),
    signal,
  });
  if (!res.ok) {
    const error = (await res.json().catch(() => null)) as { code?: string } | null;
    throw new AiConfigurationError(res.status, error?.code ?? 'ai_connection_failed');
  }
  return res;
}

export interface WritingArtifact {
  type: 'artifact';
  source: string;
  label: string;
  token: string;
  kind: 'image' | 'view';
}
export type WritingEvent =
  | WritingArtifact
  | { type: 'activity'; task: 'read' | 'image' | 'write' | 'interactive' | 'repair' }
  | { type: 'warning'; code: string };
export async function sendArticleChat(
  request: AiChatRequest,
  signal?: AbortSignal,
  onText?: (delta: string, replace?: boolean) => void,
  studio?: (event: WritingEvent) => void,
  resume?: WritingArtifact[],
): Promise<AiChatReply> {
  const response = await post(
    studio ? '/everme/writing' : '/api/admin/ai/chat',
    resume?.length && studio ? { ...request, resume } : request,
    signal,
    !!onText,
  );
  if (!onText) return response.json() as Promise<AiChatReply>;
  if (!response.body || !response.headers.get('content-type')?.includes('text/event-stream')) {
    throw new AiConfigurationError(502, 'ai_response_invalid');
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  const reply: AiChatReply = { provider: '', model: '', text: '' };
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new AiConfigurationError(502, 'ai_chat_incomplete');
      buffer += value;
      let newline = buffer.indexOf('\n');
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trimEnd();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf('\n');
        if (!line.startsWith('data:')) continue;
        const event = JSON.parse(line.slice(5)) as Record<string, unknown>;
        if (
          event.type === 'activity' &&
          (event.task === 'read' ||
            event.task === 'image' ||
            event.task === 'write' ||
            event.task === 'interactive' ||
            event.task === 'repair')
        )
          studio?.({ type: 'activity', task: event.task });
        if (
          event.type === 'artifact' &&
          (event.kind === 'view' || event.kind === 'image') &&
          typeof event.source === 'string' &&
          typeof event.label === 'string' &&
          typeof event.token === 'string'
        )
          studio?.({
            type: 'artifact',
            kind: event.kind,
            source: event.source,
            label: event.label,
            token: event.token,
          });
        if (event.type === 'warning' && typeof event.code === 'string') studio?.({ type: 'warning', code: event.code });
        if (event.type === 'error')
          throw new AiConfigurationError(502, typeof event.code === 'string' ? event.code : 'ai_connection_failed');
        if (event.type === 'start' && typeof event.provider === 'string' && typeof event.model === 'string') {
          reply.provider = event.provider;
          reply.model = event.model;
        }
        if (event.type === 'delta' && typeof event.text === 'string') {
          reply.text += event.text;
          onText(event.text);
        }
        if (event.type === 'replace' && typeof event.text === 'string') {
          reply.text = event.text;
          onText(event.text, true);
        }
        if (event.type === 'done' && reply.text.trim()) return reply;
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
export async function translateArticle(request: TranslationRequest, signal?: AbortSignal): Promise<TranslatedDraft> {
  const res = await post('/api/admin/ai/translate', request, signal);
  return res.json() as Promise<TranslatedDraft>;
}
