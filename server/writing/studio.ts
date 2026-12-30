import type { AiWritingTarget, AiWritingStep, ManuscriptImageRef } from '@everme/api-types';
import { generateText, hasToolCall, isStepCount, tool, type ModelMessage } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { z } from 'zod';
import { interactiveViewSchema, interactiveSource } from '@everme/mdx-core/interactive';
import { compileMdxToHastJson, type HastNode } from '@everme/mdx-core';
import { BLOCKS } from '../../packages/mcp-server/src/blocks';

const artifactSchema = z.object({
  kind: z.enum(['image', 'view']),
  source: z.string().min(1).max(32000),
  label: z.string().max(160),
  token: z.string().regex(/^\[\[everme-\d+\]\]$/),
});
const registered = new Set(BLOCKS.map((b) => b.name));
export const writingInput = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(96000) }))
    .min(1)
    .max(25),
  article: z
    .object({ title: z.string().max(1024), content: z.string().max(120000), language: z.string().max(24) })
    .nullish(),
  purpose: z.literal('basic').optional(),
  skill_id: z.string().min(1).max(64).optional(),
  model_selection: z.object({ provider_id: z.string().min(1).max(80), model_id: z.string().min(1).max(160) }).nullish(),
  resume: z.array(artifactSchema).min(1).max(8).optional(),
});
type Call = (path: string, body?: unknown, signal?: AbortSignal | null) => Promise<Response>;
type Emit = (event: Record<string, unknown>) => void;
export class WritingFailure extends Error {}
export async function checked(r: Response) {
  if (r.ok) return r;
  const e = (await r.json().catch(() => null)) as { code?: string } | null;
  throw new WritingFailure(e?.code?.match(/^ai_[a-z_]+$/)?.[0] ?? 'ai_connection_failed');
}

function modelFor(target: AiWritingTarget, call: Call) {
  // Only Rust resolves the provider. SDK-generated URLs and request headers never leave this process.
  const options = {
    name: 'everme',
    apiKey: 'local-transport',
    baseURL: 'http://writing.invalid/v1',
    fetch: async (_url: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as AiWritingStep['body'];
      return checked(
        await call(
          '/api/admin/ai/writing/step',
          { model: target.model, protocol: target.protocol, model_selection: target.model_selection, body },
          init?.signal,
        ),
      );
    },
  };
  switch (target.protocol) {
    case 'anthropic':
      return createAnthropic(options)(target.model);
    case 'google_gemini':
      return createGoogleGenerativeAI(options)(target.model);
    case 'openai_responses':
      return createOpenAI(options).responses(target.model);
    case 'openai_chat':
    case 'ollama':
      return createOpenAICompatible(options)(target.model);
    default:
      throw new WritingFailure('ai_writing_invalid');
  }
}
// A successful component tool must produce something the manuscript reader can actually render.
async function validateView(source: string) {
  const tree = JSON.parse(await compileMdxToHastJson(source, registered)) as HastNode;
  const roots = tree.children?.filter((n) => n.type !== 'text' || String(n.value).trim()) ?? [];
  if (roots.length !== 1 || !roots[0].type.startsWith('mdxJsx') || !registered.has(String(roots[0].name)))
    throw new Error('Use one registered document component.');
  if (source.includes('<Sketch')) {
    const [{ extractSketchCharts }, { normalizeSketchChart }, { renderSketchSvg }] = await Promise.all([
      import('../../src/lib/mdx/sketchCharts'),
      import('../../src/lib/mdx/mermaidFences'),
      import('../../src/lib/mdx/sketchSvg'),
    ]);
    const diagrams = extractSketchCharts(source);
    if (!diagrams.length) throw new Error('Sketch requires a literal chart string.');
    for (const diagram of diagrams) renderSketchSvg(normalizeSketchChart(diagram));
  }
}
const planningRules = `Create a manuscript with a purposeful interactive reading experience. First read the component catalog, then call render_interaction to make a component the reader can operate. Prefer explore for choosing a situation or role and seeing a different explanation, checklist for completing a procedure, or calculator only when the author provides meaningful numeric relationships. Write concrete labels and useful per-selection content from the author's materials. All visible prose uses the author's language. A static diagram or table does not satisfy an explicit interactive request. Use render_view for additional supported views. Generate an image only if the author explicitly asks. If the author explicitly asks for plain text or static-only output, call render_interaction with view:null and explain the request in reason. Repair an invalid component once. Finish with finish_layout and an outline. The final writer will place the completed interactive widgets into the manuscript.`;
export async function composeStudio(
  input: z.infer<typeof writingInput>,
  target: AiWritingTarget,
  skill: string,
  call: Call,
  signal: AbortSignal,
  emit: Emit,
) {
  const blocks = new Map<string, string>();
  const placements: { token: string; label: string }[] = [];
  const issues = new Set<string>();
  let planning = true;
  const planningSignal = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
  const add = (kind: 'image' | 'view', source: string, label: string) => {
    if (!planning || signal.aborted) throw new WritingFailure('ai_chat_incomplete');
    const token = '[[everme-' + (blocks.size + 1) + ']]';
    placements.push({ token, label });
    blocks.set(token, source);
    emit({ type: 'artifact', kind, source, label, token });
    return { token, label };
  };
  const messages: ModelMessage[] = input.messages.map((m) => ({ ...m }));
  const last = messages.at(-1);
  if (input.article && last) {
    last.content = String(last.content) + '\n<original>\n' + JSON.stringify(input.article) + '\n</original>';
  }
  let imageCalls = 0;
  let outline = '';
  let imageIssue: string | undefined;
  const reportTool = (name: string, state: 'running' | 'done' | 'failed') => emit({ type: 'tool', name, state });
  const tools = {
    render_interaction: tool({
      description:
        'Create a working, styled interactive component using the official OpenAI Apps SDK UI controls. The reader can select a scenario, complete a checklist or adjust numeric inputs. Returns a placement token. Use view:null only when the author explicitly asks for static or text-only output.',
      inputSchema: z.object({ view: interactiveViewSchema.nullable(), reason: z.string().max(300).optional() }),
      execute: async ({ view, reason }) => {
        reportTool('render_interaction', 'running');
        emit({ type: 'activity', task: 'interactive' });
        if (!view) {
          if (!reason?.trim()) return { error: 'Explain the author request that requires static-only output.' };
          reportTool('render_interaction', 'done');
          return { omitted: true, reason };
        }
        if (blocks.size >= 8) return { error: 'View limit reached' };
        try {
          const source = interactiveSource(view);
          await validateView(source);
          issues.delete('interactive');
          const result = add('view', source, view.title);
          reportTool('render_interaction', 'done');
          return result;
        } catch {
          issues.add('interactive');
          reportTool('render_interaction', 'failed');
          return { error: 'The interactive view could not render. Repair the structured data and call again.' };
        }
      },
    }),
    read_components: tool({
      description: 'Look up available Everme components and their exact syntax.',
      inputSchema: z.object({ names: z.array(z.string()).max(8) }),
      execute: ({ names }) => {
        reportTool('read_components', 'done');
        emit({ type: 'activity', task: 'read' });
        return {
          available: [...registered],
          examples: BLOCKS.filter((b) =>
            (names.length ? names : ['Interactive', 'DataTable', 'Chart', 'Tabs', 'Tab', 'Details']).includes(b.name),
          ).map(({ name, props, example }) => ({ name, props, example })),
        };
      },
    }),
    render_view: tool({
      description: 'Validate and render one complete registered MDX view. Use its returned token in the layout.',
      inputSchema: z.object({ label: z.string().min(1).max(100), mdx: z.string().min(1).max(32000) }),
      execute: async ({ mdx, label }) => {
        reportTool('render_view', 'running');
        if (blocks.size >= 8) return { error: 'View limit reached' };
        try {
          await validateView(mdx);
          issues.delete(label);
          reportTool('render_view', 'done');
          return add('view', mdx.trim(), label);
        } catch {
          reportTool('render_view', 'failed');
          issues.add(label);
          return {
            error:
              'This view could not render. Check component names, literal props or diagram syntax against the catalog; simplify the view or continue without it.',
          };
        }
      },
    }),
    generate_image: tool({
      description: 'Generate an illustration explicitly requested by the author; return its placement token.',
      inputSchema: z.object({ prompt: z.string().min(1).max(1800), alt: z.string().min(1).max(140) }),
      execute: async ({ prompt, alt }) => {
        if (!target.images) imageIssue = 'ai_image_unconfigured';
        if (imageIssue) return { error: imageIssue };
        if (imageCalls++ >= 2) return { error: 'Image limit reached' };
        emit({ type: 'activity', task: 'image' });
        try {
          const r = await checked(await call('/api/admin/ai/writing/image', { prompt }, planningSignal));
          const data = (await r.json()) as ManuscriptImageRef;
          if (!data.url || !/^\/api\/manuscript-images\/[a-f0-9]{32}$/.test(data.url))
            throw new WritingFailure('ai_image_failed');
          const label = alt.replace(/[\r\n[\]\\<>]/g, ' ');
          return add('image', '![' + label + '](' + data.url + ')', label);
        } catch (e) {
          imageIssue =
            e instanceof WritingFailure && e.message === 'ai_image_unconfigured' ? e.message : 'ai_image_failed';
          return { error: imageIssue };
        }
      },
    }),
    finish_layout: tool({
      description: 'Hand the outline and generated placement tokens to the manuscript writer.',
      inputSchema: z.object({ outline: z.string().min(1).max(4000) }),
      execute: ({ outline: plan }) => {
        outline = plan;
        return { ready: true };
      },
    }),
  };
  emit({ type: 'start', provider: 'Everme', model: target.model });
  if (input.resume?.length) {
    for (const item of input.resume) {
      try {
        if (item.kind === 'view') await validateView(item.source);
        else if (!/^!\[[^\]\n]*\]\(\/api\/manuscript-images\/[a-f0-9]{32}\)$/.test(item.source))
          throw new Error('Invalid image');
        add(item.kind, item.source, item.label);
      } catch {
        issues.add(item.label);
      }
    }
  } else {
    try {
      await generateText({
        model: modelFor(target, call),
        providerOptions: target.protocol === 'openai_responses' ? { openai: { store: false } } : undefined,
        system: planningRules + '\n\n' + skill,
        messages,
        tools,
        abortSignal: planningSignal,
        maxRetries: 0,
        maxOutputTokens: 8192,
        stopWhen: [hasToolCall('finish_layout'), isStepCount(7)],
        prepareStep: ({ stepNumber }) =>
          stepNumber === 0
            ? { toolChoice: { type: 'tool', toolName: 'read_components' } }
            : stepNumber === 1
              ? { toolChoice: { type: 'tool', toolName: 'render_interaction' } }
              : stepNumber === 6
                ? { toolChoice: { type: 'tool', toolName: 'finish_layout' } }
                : { toolChoice: 'required' },
      });
    } catch (error) {
      if (signal.aborted) throw error;
      if (
        error instanceof WritingFailure &&
        ['ai_auth_failed', 'ai_rate_limited', 'ai_writing_model_unavailable', 'ai_chat_unconfigured'].includes(
          error.message,
        )
      )
        throw error;
    }
    if (!outline) emit({ type: 'warning', code: 'ai_layout_partial' });
  }
  planning = false;
  if (signal.aborted) throw signal.reason;
  if (issues.size) emit({ type: 'warning', code: 'ai_view_skipped' });
  if (imageIssue) emit({ type: 'warning', code: imageIssue });
  emit({ type: 'activity', task: 'write' });
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw signal.reason;
    if (attempt) emit({ type: 'activity', task: 'repair' });
    const upstream = await checked(
      await call('/api/admin/ai/chat', {
        messages: input.messages,
        article: input.article,
        purpose: 'basic',
        skill_id: input.skill_id ?? 'studio',
        model_selection: target.model_selection,
        layout_plan: JSON.stringify({
          outline,
          placements,
          ...(attempt
            ? {
                repair:
                  'The previous draft did not pass component validation. Return the complete manuscript again. Use prose and the exact placement tokens only. Do not create any component tags, JSX, component attributes or placeholder views. The system supplies all completed interactive views from these tokens.',
              }
            : {}),
        }),
      }),
    );
    if (!upstream.body) throw new WritingFailure('ai_chat_incomplete');
    const reader = upstream.body.pipeThrough(new TextDecoderStream()).getReader();
    const used = new Set<string>();
    let buffer = '',
      pending = '',
      complete = '',
      ended = false;
    const output = (text: string) => {
      if (text) {
        complete += text;
        if (!attempt) emit({ type: 'delta', text });
      }
    };
    const flush = (final: boolean) => {
      let end = pending.length;
      if (!final) {
        const pos = pending.lastIndexOf('['),
          open = pending.lastIndexOf('[[');
        if (open >= 0 && !pending.slice(open).includes(']]')) end = open;
        else if (pos === end - 1) end = pos;
      }
      const ready = pending.slice(0, end);
      pending = pending.slice(end);
      output(
        ready.replace(/\[\[everme-\d+\]\]/g, (key) => {
          const block = blocks.get(key);
          if (!block || used.has(key)) return '';
          used.add(key);
          return '\n\n' + block + '\n\n';
        }),
      );
    };
    try {
      while (!ended) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        let nl;
        while ((nl = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, nl);
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const event = JSON.parse(line.slice(5)) as {
            type: string;
            text?: string;
            code?: string;
            provider?: string;
            model?: string;
          };
          if (event.type === 'start' && event.provider && event.model)
            emit({ type: 'start', provider: event.provider, model: event.model });
          if (event.type === 'error') throw new WritingFailure(event.code ?? 'ai_connection_failed');
          if (event.type === 'delta' && event.text) {
            pending += event.text;
            flush(false);
          }
          if (event.type === 'done') {
            ended = true;
            break;
          }
        }
      }
      if (!ended) throw new WritingFailure('ai_chat_incomplete');
      flush(true);
      for (const [key, source] of blocks) if (!used.has(key)) output('\n\n' + source);
    } finally {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    try {
      if (!complete.trim()) throw new WritingFailure('ai_chat_incomplete');
      await compileMdxToHastJson(complete, registered);
    } catch {
      reportTool('validate_document', 'failed');
      if (attempt) throw new WritingFailure('ai_document_invalid');
      continue;
    }
    if (signal.aborted) throw signal.reason;
    reportTool('validate_document', 'done');
    if (attempt) emit({ type: 'replace', text: complete });
    emit({ type: 'done' });
    return;
  }
}
