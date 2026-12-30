// @vitest-environment jsdom
import { expect, it } from 'vite-plus/test';
import { conversationKey, conversationMessages, readConversation, saveConversation } from './writingConversation';
it('keeps an unanswered source with the follow-up and restores unsent input for the same document', () => {
  const session = conversationKey('writer', '42', 'zh-CN');
  const turns = [
    { role: 'user' as const, content: 'Original material', exchange: 1 },
    { role: 'assistant' as const, content: '', exchange: 1, state: 'failed' as const },
  ];
  const conversation = {
    turns,
    input: 'Unsent follow-up',
    include: false,
    undo: null,
    skillId: 'research',
    model: { provider_id: 'p', model_id: 'm' },
  };
  saveConversation(session, conversation);
  expect(readConversation(session)).toEqual(conversation);
  expect(readConversation(conversationKey('writer', '43', 'zh-CN'))).toBeUndefined();
  expect(conversationMessages(turns, 'Keep my voice')).toEqual([
    { role: 'user', content: 'Original material\n\nKeep my voice' },
  ]);
});
