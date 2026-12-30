// @vitest-environment jsdom
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, screen, waitFor, act } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import { sendArticleChat } from '@/data/articleChat';
import AdminDesignSystem from './AdminDesignSystem';
import ArticleChat, { type ArticleDraft } from './ArticleChat';

vi.mock('@/data/articleChat', () => ({ sendArticleChat: vi.fn() }));
vi.mock('@/lib/mdx/mdx-compile', () => ({
  compileMdx: () => Promise.resolve(JSON.stringify({ type: 'root', children: [] })),
  compileMarkdown: () => Promise.resolve(''),
}));
function Editor() {
  const [draft, setDraft] = useState<ArticleDraft>({ title: 'Original', content: 'old text', format: 'markdown' });
  return (
    <AdminDesignSystem mode="light">
      <ArticleChat draft={draft} language="en" otherBodies={() => []} onApply={setDraft} />
      <output data-testid="article">
        {draft.title}｜{draft.content}
      </output>
      <button onClick={() => setDraft({ ...draft, content: 'manual edit' })}>edit concurrently</button>
    </AdminDesignSystem>
  );
}
beforeEach(async () => {
  vi.mocked(sendArticleChat).mockReset();
  await setAdminLang('zh-CN');
});
afterEach(() => cleanup());

function send(text: string) {
  fireEvent.change(screen.getByRole('textbox', { name: '给 AI 的消息' }), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: '发送' }));
}
it('automatically writes a completed manuscript, preserves context and allows undo', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({
    text: '# Generated\n\nNew body',
    provider: 'Fixture',
    model: 'example',
  });
  await renderWithProviders(<Editor />, { path: '/admin/posts/create' });
  send('write');
  await screen.findByRole('button', { name: '撤销更新' });
  expect(screen.queryByRole('button', { name: '采用为正文' })).toBeNull();
  expect(screen.getByTestId('article').textContent).toBe('Generated｜New body');
  fireEvent.click(screen.getByRole('button', { name: '撤销更新' }));
  expect(screen.getByTestId('article').textContent).toBe('Original｜old text');
  fireEvent.click(screen.getByRole('button', { name: '附上原稿' }));
  send('continue');
  await screen.findByRole('button', { name: '撤销更新' });
  const request = vi.mocked(sendArticleChat).mock.calls[1][0];
  expect(request.article).toBeNull();
  expect(request.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
});
it('preserves a newer edit when an in-flight generation completes', async () => {
  let finish!: (value: Awaited<ReturnType<typeof sendArticleChat>>) => void;
  vi.mocked(sendArticleChat).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await renderWithProviders(<Editor />, { path: '/admin/posts/create' });
  send('write');
  fireEvent.click(screen.getByRole('button', { name: 'edit concurrently' }));
  await act(async () => {
    finish({ text: '# Generated\n\nNew body', provider: 'Fixture', model: 'example' });
  });
  await waitFor(() => expect(screen.getByTestId('article').textContent).toBe('Original｜manual edit'));
  expect(screen.queryByRole('button', { name: '撤销更新' })).toBeNull();
  expect(screen.getByRole('textbox', { name: '给 AI 的消息' })).toHaveProperty('value', 'write');
});
