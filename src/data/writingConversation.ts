import type { AiChatMessage, WritingModelChoice } from '@everme/api-types';
import type { WritingArtifact } from './articleChat';

export interface ArticleDraft {
  title: string;
  content: string;
  format: 'markdown' | 'mdx';
}
export interface WritingTurn extends AiChatMessage {
  exchange: number;
  written?: boolean;
  base?: ArticleDraft;
  model?: string;
  skillName?: string;
  skillId?: string;
  artifacts?: WritingArtifact[];
  activity?: 'image' | 'read' | 'write' | 'interactive' | 'repair';
  warnings?: string[];
  error?: string;
  state?: 'streaming' | 'stopped' | 'failed';
}
export interface ArticleConversation {
  turns: WritingTurn[];
  input: string;
  include: boolean;
  undo: { before: ArticleDraft; after: ArticleDraft } | null;
  skillId?: string | null;
  model?: WritingModelChoice | null;
}
const VERSION = 1;
export function conversationKey(owner: string, document: string, locale: string) {
  return 'everme:writing-thread:' + JSON.stringify([owner, document, locale]);
}
export function readConversation(key?: string): ArticleConversation | undefined {
  if (!key) return;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    const stored = JSON.parse(raw) as { v: number; conversation: ArticleConversation };
    const c = stored.conversation;
    if (
      stored.v !== VERSION ||
      typeof c.input !== 'string' ||
      typeof c.include !== 'boolean' ||
      !Array.isArray(c.turns) ||
      !c.turns.every(
        (t) => Number.isInteger(t.exchange) && ['user', 'assistant'].includes(t.role) && typeof t.content === 'string',
      )
    )
      return;
    return c;
  } catch {
    return;
  }
}
export function saveConversation(key: string | undefined, c: ArticleConversation) {
  if (!key) return;
  let turns = c.turns;
  for (;;) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ v: VERSION, conversation: { ...c, turns } }));
      return;
    } catch {
      if (turns.length <= 2) return;
      turns = turns.slice(2);
    }
  }
}
export function forgetConversation(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Restricted storage. */
  }
}

// Carry the last unanswered question into a follow-up. The API requires alternating roles.
export function conversationMessages(turns: WritingTurn[], message: string): AiChatMessage[] {
  const history: AiChatMessage[] = [];
  const pending: string[] = [];
  for (const turn of turns) {
    if (turn.role === 'user') {
      pending.push(turn.content);
      continue;
    }
    if (pending.length && turn.content.trim()) {
      history.push({ role: 'user', content: pending.join('\n\n') }, { role: 'assistant', content: turn.content });
      pending.length = 0;
    }
  }
  pending.push(message);
  history.push({ role: 'user', content: pending.join('\n\n') });
  const encoder = new TextEncoder();
  while (
    history.length > 1 &&
    (history.length > 25 || history.reduce((n, m) => n + encoder.encode(m.content).length, 0) > 180000)
  )
    history.splice(0, 2);
  return history;
}
