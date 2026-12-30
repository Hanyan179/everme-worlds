import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { PenLine, X, Ellipsis, Code2, FileText } from 'lucide-react';
import type { WritingModelChoice } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { sendArticleChat } from '@/data/articleChat';
import { writingSkillsQuery, writingModels } from '@/data/writingSkills';
import { aiProvidersQueryOptions, AiConfigurationError } from '@/data/aiProviders';
import {
  conversationMessages,
  readConversation,
  saveConversation,
  type ArticleDraft,
  type ArticleConversation,
  type WritingTurn as Turn,
} from '@/data/writingConversation';
import { compileMarkdown, compileMdx } from '@/lib/mdx/mdx-compile';
import { assertRenderable } from '@everme/mdx-core';
import { MDX_BLOCKS } from '@/components/mdx/mdx-blocks-registry';
import { AdminButton } from './AdminGlass';
import { WritingMenu } from './WritingMenu';
import { PostPreview } from './PostPreview';
import { ChatMessageList, ChatMessage, ChatMessageBubble } from '@astryxdesign/core/Chat';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { ArticleComposer } from './ArticleComposer';
export type { ArticleDraft, ArticleConversation } from '@/data/writingConversation';
interface Props {
  draft: ArticleDraft;
  language: string;
  initial?: ArticleConversation;
  initialStyle?: string;
  sessionKey?: string;
  blocked?: boolean;
  open?: boolean;
  onRunning?: (busy: boolean) => void;
  onClose?: () => void;
  onSnapshot?: (value: ArticleConversation) => void;
  otherBodies: () => string[];
  onApply: (next: ArticleDraft) => void;
  onShowDocument?: () => void;
}
const same = (a: ArticleDraft, b: ArticleDraft) =>
  a.title === b.title && a.content === b.content && a.format === b.format;
const names = new Set(Object.keys(MDX_BLOCKS));

function proposal(text: string, base: ArticleDraft): ArticleDraft {
  const heading = /^#\s+([^\n]+)\n+/.exec(text.trim());
  const content = (heading ? text.trim().slice(heading[0].length) : text).trim();
  const hasComponent = /<[A-Z][A-Za-z0-9]*[\s/>]/.test(content.replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, ''));
  return {
    title: heading?.[1].trim() ?? base.title,
    content,
    format: base.format === 'mdx' || hasComponent ? 'mdx' : 'markdown',
  };
}

export default function ArticleChat({
  draft,
  language,
  initial,
  initialStyle,
  sessionKey,
  blocked = false,
  open = true,
  onRunning,
  onSnapshot,
  onClose,
  otherBodies,
  onApply,
  onShowDocument,
}: Props) {
  const { t } = useAdminT();
  const [restored] = useState(() => initial ?? readConversation(sessionKey));
  const catalog = useQuery({ ...writingSkillsQuery, enabled: open });
  const providers = useQuery({ ...aiProvidersQueryOptions, enabled: open });
  const models = writingModels(providers.data);
  const [skillId, setSkillId] = useState<string | null>(initialStyle ?? restored?.skillId ?? null);
  const [model, setModel] = useState<WritingModelChoice | null>(restored?.model ?? null);
  const skill = catalog.data?.skills.find((s) => s.id === skillId);

  const [turns, setTurns] = useState<Turn[]>(
    () => restored?.turns.map((turn) => (turn.state === 'streaming' ? { ...turn, state: 'stopped' } : turn)) ?? [],
  );
  const [input, setInput] = useState(restored?.input ?? '');
  const [include, setInclude] = useState(restored?.include ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showSource, setShowSource] = useState(false);
  const followRef = useRef(true);
  const [validating, setValidating] = useState(false);
  const [undo, setUndo] = useState<ArticleConversation['undo']>(restored?.undo ?? null);
  const exchangeRef = useRef(restored?.turns.at(-1)?.exchange ?? 0);
  const snapshotRef = useRef<ArticleConversation | null>(null);
  useEffect(() => {
    const snapshot = { input, include, turns, undo, skillId, model };
    snapshotRef.current = snapshot;
    onSnapshot?.(snapshot);
    // Store settled messages and unsent input immediately; coalesce large streamed responses.
    if (!busy || turns.at(-1)?.content === '') {
      saveConversation(sessionKey, snapshot);
      return;
    }
    const timer = setTimeout(() => saveConversation(sessionKey, snapshot), 250);
    return () => clearTimeout(timer);
  }, [input, include, turns, undo, skillId, model, busy, sessionKey, onSnapshot]);
  useEffect(() => {
    const flush = () => {
      if (snapshotRef.current) saveConversation(sessionKey, snapshotRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, [sessionKey]);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (logRef.current && followRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [turns, busy]);
  const activeRef = useRef<AbortController | null>(null);
  const latestRef = useRef(draft);
  useEffect(() => {
    latestRef.current = draft;
  }, [draft]);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      activeRef.current?.abort();
      onRunning?.(false);
    };
  }, [onRunning]);
  const last = turns.at(-1);
  const reversible = undo && same(draft, undo.after) ? undo : null;
  const originalInput = turns.at(-2)?.role === 'user' ? turns.at(-2)?.content : undefined;
  async function send(retry = false) {
    if (activeRef.current || blocked) return;
    const previous = turns.at(-2);
    const repeat = !!last?.state && (retry || previous?.content === input) && previous?.role === 'user';
    const text = repeat ? previous.content : input;
    if (!text.trim()) return;
    if (skillId && !skill?.enabled) {
      setError('ai_writing_skill_unavailable');
      return;
    }
    const retained = repeat ? turns.slice(0, -2) : turns;
    const next = conversationMessages(retained, text);
    const resume =
      repeat && skill?.tools && last.skillId === skillId && last.base && same(draft, last.base)
        ? last.artifacts
        : undefined;
    const controller = new AbortController();
    const exchange = repeat ? previous.exchange : ++exchangeRef.current;
    activeRef.current = controller;
    onRunning?.(true);
    setBusy(true);
    followRef.current = true;
    if (!retry || input === text) setInput('');
    setError('');
    setShowSource(false);
    const sent: Turn = { role: 'user', content: text, exchange, skillName: skill?.name, skillId: skillId ?? undefined };
    const answer: Turn = {
      role: 'assistant',
      content: '',
      base: draft,
      exchange,
      state: 'streaming',
      skillId: skillId ?? undefined,
      model: (model
        ? models.find((m) => m.choice.provider_id === model.provider_id && m.choice.model_id === model.model_id)
        : models.find((m) => m.isDefault)
      )?.label,
      artifacts: resume,
    };
    setTurns([...retained.slice(-24).map(({ base: _base, ...old }) => old), sent, answer]);
    let pendingText = '';
    let textTimer: ReturnType<typeof setTimeout> | undefined;
    const flushText = () => {
      textTimer = undefined;
      if (!pendingText || !aliveRef.current || controller.signal.aborted) return;
      const chunk = pendingText;
      pendingText = '';
      setTurns((previous) =>
        previous.map((turn) =>
          turn.exchange === exchange && turn.role === 'assistant' ? { ...turn, content: turn.content + chunk } : turn,
        ),
      );
    };
    try {
      const reply = await sendArticleChat(
        {
          messages: next,
          article: include ? { title: draft.title, content: draft.content, language } : null,
          purpose: 'basic',
          skill_id: skillId,
          model_selection: model,
        },
        controller.signal,
        (delta, replace) => {
          if (replace) {
            clearTimeout(textTimer);
            textTimer = undefined;
            pendingText = '';
            if (aliveRef.current && !controller.signal.aborted)
              setTurns((history) =>
                history.map((turn) =>
                  turn.exchange === exchange && turn.role === 'assistant' ? { ...turn, content: delta } : turn,
                ),
              );
            return;
          }
          pendingText += delta;
          textTimer ??= setTimeout(flushText, 80);
        },
        skill?.tools
          ? (event) => {
              if (!aliveRef.current || controller.signal.aborted) return;
              setTurns((prev) =>
                prev.map((turn) =>
                  turn.exchange !== exchange || turn.role !== 'assistant'
                    ? turn
                    : event.type === 'artifact'
                      ? {
                          ...turn,
                          artifacts: [...(turn.artifacts ?? []).filter((a) => a.token !== event.token), event],
                        }
                      : event.type === 'warning'
                        ? { ...turn, warnings: [...new Set([...(turn.warnings ?? []), event.code])] }
                        : { ...turn, activity: event.task },
                ),
              );
            }
          : undefined,
        resume,
      );
      if (!aliveRef.current || controller.signal.aborted) return;
      clearTimeout(textTimer);
      flushText();
      const nextDraft = proposal(reply.text, draft);
      setValidating(true);
      await validateDraft(nextDraft, draft);
      // Navigation or Stop can occur while the server validates the manuscript.
      // eslint-disable-next-line typescript/no-unnecessary-condition
      if (!aliveRef.current || controller.signal.aborted) return;
      if (!same(latestRef.current, draft)) throw new AiConfigurationError(409, 'ai_local_conflict');
      onApply(nextDraft);
      setUndo({ before: draft, after: nextDraft });
      setTurns((previous) =>
        previous.map((turn) =>
          turn.exchange !== exchange
            ? turn
            : {
                ...turn,
                state: undefined,
                ...(turn.role === 'assistant'
                  ? { content: reply.text, model: reply.provider + ' · ' + reply.model, written: true }
                  : {}),
              },
        ),
      );
    } catch (cause) {
      if (aliveRef.current && !controller.signal.aborted) {
        const code = cause instanceof AiConfigurationError ? cause.code : 'ai_connection_failed';
        setInput((existing) => existing || text);
        setTurns((prev) =>
          prev.map((turn) =>
            turn.exchange === exchange && turn.role === 'assistant' ? { ...turn, state: 'failed', error: code } : turn,
          ),
        );
      }
    } finally {
      clearTimeout(textTimer);
      flushText();
      if (aliveRef.current) setValidating(false);
      if (aliveRef.current && controller.signal.aborted) {
        setTurns((prev) =>
          prev.map((turn) =>
            turn.exchange === exchange && turn.role === 'assistant' ? { ...turn, state: 'stopped' } : turn,
          ),
        );
      }
      if (activeRef.current === controller) activeRef.current = null;
      if (aliveRef.current) {
        setBusy(false);
        onRunning?.(false);
      }
    }
  }
  async function validateDraft(next: ArticleDraft, before: ArticleDraft) {
    if (!next.content.trim()) throw new AiConfigurationError(422, 'invalid_article');
    try {
      if (next.format === 'mdx') {
        const bodies = [next.content, ...(before.format === 'markdown' ? otherBodies() : [])];
        for (const content of bodies) {
          const compiled = await compileMdx({ data: content });
          assertRenderable(JSON.parse(compiled) as Parameters<typeof assertRenderable>[0], names);
        }
      } else await compileMarkdown({ data: next.content });
    } catch {
      throw new AiConfigurationError(422, 'invalid_article');
    }
  }
  const errorLabels: Record<string, string> = {
    ai_chat_unconfigured: 'chat.unconfigured',
    ai_local_conflict: 'chat.stale',
    invalid_article: 'chat.invalid',
    ai_document_invalid: 'chat.invalid',
    ai_chat_invalid: 'chat.tooLong',
    ai_chat_incomplete: 'chat.incomplete',
    ai_response_too_large: 'writing.responseLimit',
    ai_image_unconfigured: 'writing.imageUnconfigured',
    ai_image_failed: 'writing.imageFailed',
    ai_tools_failed: 'skills.toolError',
    ai_layout_partial: 'skills.layoutPartial',
    ai_view_skipped: 'skills.viewSkipped',
    ai_writing_skill_unavailable: 'skills.skillUnavailable',
    ai_writing_model_unavailable: 'skills.modelUnavailable',
    ai_upstream_rejected: 'skills.rejected',
    ai_auth_failed: 'skills.authError',
    ai_writing_failed: 'skills.proseError',
    ai_writing_invalid: 'writing.toolFailed',
    ai_timeout: 'writing.timeout',
    ai_operation_busy: 'writing.busy',
    ai_rate_limited: 'writing.busy',
  };
  const errorText = error ? t(errorLabels[error] ?? 'writing.failed') : '';
  return (
    <section className="article-chat" aria-label={t('chat.title')}>
      <header className="pe-pane-head">
        <div className="pe-heading">
          <PenLine size={17} aria-hidden />
          <h2>{t('chat.writing')}</h2>
        </div>
        {onClose && (
          <AdminButton
            size="sm"
            iconOnly
            variant="ghost"
            title={t('writing.hideAI')}
            aria-label={t('writing.hideAI')}
            onClick={onClose}
          >
            <X size={16} />
          </AdminButton>
        )}
      </header>
      <ChatMessageList
        align="top"
        emptyState={<EmptyState title={t('chat.writingPrompt')} icon={<PenLine size={24} />} />}
        ref={logRef}
        className="article-chat-log"
        role="log"
        aria-label={t('chat.title')}
        onScroll={(e) => {
          const el = e.currentTarget;
          followRef.current = el.scrollHeight - el.clientHeight - el.scrollTop < 72;
        }}
      >
        {turns.length ? (
          <>
            {turns.map((turn) => (
              <ChatMessage
                key={turn.exchange + '-' + turn.role}
                sender={turn.role}
                className={'article-chat-turn ' + turn.role}
              >
                {turn.role === 'user' ? (
                  <ChatMessageBubble>
                    {turn.skillName && <span className="chat-turn-label">@{turn.skillName}</span>}
                    <p>{turn.content}</p>
                  </ChatMessageBubble>
                ) : (
                  <>
                    <strong>{turn.model ?? t('chat.assistant')}</strong>
                    {turn.state &&
                      turn.artifacts?.map((a) => (
                        <div key={a.token} className="writing-artifact">
                          <small>{a.label}</small>
                          <PostPreview content={a.source} format={a.kind === 'view' ? 'mdx' : 'markdown'} />
                        </div>
                      ))}
                    {turn.written !== undefined && !(turn === last && showSource) ? (
                      <button
                        type="button"
                        className="writing-document-result"
                        onClick={onShowDocument}
                        aria-label={t('skills.openDocument')}
                      >
                        <FileText size={20} aria-hidden />
                        <span>
                          <strong>{proposal(turn.content, turn.base ?? draft).title}</strong>
                          <small>{t(turn.written ? 'skills.updated' : 'skills.undone')}</small>
                        </span>
                      </button>
                    ) : (
                      turn.content &&
                      (turn === last && showSource ? (
                        <pre>{turn.content}</pre>
                      ) : (
                        <PostPreview
                          content={turn.content}
                          format={turn.state ? 'markdown' : proposal(turn.content, turn.base ?? draft).format}
                          streaming={turn.state === 'streaming'}
                        />
                      ))
                    )}
                    {turn.warnings?.map((w) => (
                      <p className="article-chat-issue" key={w}>
                        {t(errorLabels[w] ?? 'skills.layoutPartial')}
                      </p>
                    ))}
                    {turn.state === 'streaming' && (
                      <output className="article-chat-status">
                        {validating
                          ? t('skills.validating')
                          : turn.activity && !turn.content
                            ? t(
                                turn.activity === 'write'
                                  ? 'skills.drafting'
                                  : 'writing.' + (turn.activity === 'image' ? 'drawing' : 'planning'),
                              )
                            : t('chat.working')}
                      </output>
                    )}
                    {turn.state === 'stopped' && <small>{t('chat.stopped')}</small>}
                    {turn.error && (
                      <p role="alert" className="article-chat-issue">
                        {t(errorLabels[turn.error] ?? 'writing.failed')}
                      </p>
                    )}
                    {(turn.state === 'failed' || turn.state === 'stopped') && turn === last && !busy && (
                      <div className="article-chat-recovery">
                        <AdminButton
                          size="sm"
                          disabled={blocked}
                          onClick={() => void send(true)}
                        >
                          {t(turn.artifacts?.length ? 'skills.continue' : 'skills.retry')}
                        </AdminButton>
                        {originalInput && input !== originalInput && !input.startsWith(originalInput + '\n\n') && (
                          <AdminButton
                            size="sm"
                            onClick={() =>
                              setInput((current) => (current ? originalInput + '\n\n' + current : originalInput))
                            }
                          >
                            {t('skills.recoverInput')}
                          </AdminButton>
                        )}
                      </div>
                    )}
                  </>
                )}
              </ChatMessage>
            ))}
            {last?.role === 'assistant' && !last.state && !busy && (
              <div className="article-chat-actions">
                {reversible && (
                  <AdminButton
                    size="sm"
                    disabled={blocked}
                    onClick={() => {
                      onApply(reversible.before);
                      setUndo(null);
                      setTurns((history) =>
                        history.map((turn) => (turn === last ? { ...turn, written: false } : turn)),
                      );
                    }}
                  >
                    {t('skills.undoWrite')}
                  </AdminButton>
                )}
                <WritingMenu
                  label={t('writing.moreReply')}
                  icon={Ellipsis}
                  items={[
                    {
                      label: t(showSource ? 'chat.richReply' : 'chat.source'),
                      icon: Code2,
                      run: () => setShowSource(!showSource),
                    },
                  ]}
                />
              </div>
            )}
          </>
        ) : null}
      </ChatMessageList>
      <div className="article-chat-compose">
        {errorText && (
          <p role="alert">
            {errorText} {error === 'ai_chat_unconfigured' && <Link to="/admin/ai-services">{t('services.title')}</Link>}
          </p>
        )}
        <ArticleComposer
          input={input}
          onInput={setInput}
          include={include}
          onInclude={() => setInclude(!include)}
          busy={busy}
          disabled={blocked}
          skill={skill}
          skillId={skillId}
          onSkill={setSkillId}
          skills={catalog.data?.skills ?? []}
          model={model}
          onModel={setModel}
          models={models}
          loading={!!skillId && catalog.isPending}
          onSend={() => void send()}
          onStop={() => activeRef.current?.abort()}
        />
      </div>
    </section>
  );
}
