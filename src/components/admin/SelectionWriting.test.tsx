// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Editor, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import { sendArticleChat } from '@/data/articleChat';
import { validateSelectionComponent } from '@/lib/mdx/mdx-compile';
import { SelectionWriting } from './SelectionWriting';

vi.mock('@/data/articleChat', () => ({ sendArticleChat: vi.fn() }));
vi.mock('@/lib/mdx/mdx-compile', () => ({ validateSelectionComponent: vi.fn() }));
// Floating UI positioning is verified in the real browser; these tests exercise request and editing semantics.
vi.mock('@tiptap/react/menus', () => ({
  BubbleMenu: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
const editors: Editor[] = [];
beforeEach(async () => {
  vi.mocked(sendArticleChat).mockReset();
  vi.mocked(validateSelectionComponent).mockReset();
  await setAdminLang('zh-CN');
});
afterEach(() => {
  cleanup();
  editors.forEach((editor) => editor.destroy());
  editors.length = 0;
});
async function setup(action = '扩写') {
  const editor = new Editor({ extensions: [StarterKit], content: '<p>Before selected words after.</p>' });
  editors.push(editor);
  await renderWithProviders(<SelectionWriting editor={editor} language="en" disabled={false} />, {
    path: '/admin/posts/create',
  });
  act(() => {
    editor.commands.setTextSelection({ from: 8, to: 22 });
  });
  fireEvent.click(screen.getByRole('button', { name: action }));
  return editor;
}
function preview() {
  fireEvent.click(screen.getByRole('button', { name: '预览修改' }));
}

it.each(['扩写', '缩写', '润色', '自定义'])(
  'opens %s without an API call and shows only editable instructions',
  async (action) => {
    await setup(action);
    expect(sendArticleChat).not.toHaveBeenCalled();
    const input = screen.getByRole('textbox', { name: '修改要求' }) as HTMLTextAreaElement;
    expect(action === '自定义' ? input.value === '' : input.value.length > 0).toBe(true);
    expect(screen.queryByText('原文')).toBeNull();
    expect(screen.queryByText('查看参考上下文')).toBeNull();
    expect(screen.queryByText('Before ')).toBeNull();
    expect(screen.queryByRole('button', { name: '生成建议' })).toBeNull();
  },
);
it('previews edited instructions, accepts explicitly, and keeps the result available after restore', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({ text: 'Replacement', model: 'fixture', provider: 'fixture' });
  const editor = await setup();
  const before = editor.getJSON();
  fireEvent.change(screen.getByRole('textbox', { name: '修改要求' }), {
    target: { value: 'Use the preceding sentence and keep it short.' },
  });
  expect(sendArticleChat).not.toHaveBeenCalled();
  preview();
  await screen.findByRole('button', { name: '接受修改' });
  expect(editor.getJSON()).toEqual(before);
  expect(screen.getByRole('region', { name: '修改前' }).textContent).toContain('selected words');
  expect(screen.getByRole('region', { name: '修改后' }).textContent).toContain('Replacement');
  fireEvent.click(screen.getByRole('button', { name: '接受修改' }));
  expect(sendArticleChat).toHaveBeenCalledTimes(1);
  const request = vi.mocked(sendArticleChat).mock.calls[0][0];
  expect(request.messages[0].content).toMatch(/^Use the preceding sentence and keep it short\./);
  expect(request.messages[0].content).not.toContain('扩写');
  expect(JSON.parse(request.article?.content ?? '{}').reference_only.before).toBe('Before ');
  expect(editor.getText()).toBe('Before Replacement after.');
  expect(screen.queryByRole('textbox', { name: '修改要求' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '还原' }));
  expect(editor.getJSON()).toEqual(before);
  expect(screen.getByRole('region', { name: '修改后' }).textContent).toContain('Replacement');
  fireEvent.click(screen.getByRole('button', { name: '重新应用' }));
  expect(editor.getText()).toBe('Before Replacement after.');
  expect(sendArticleChat).toHaveBeenCalledTimes(1);
});
it('retains the original and editable instructions on request failure', async () => {
  vi.mocked(sendArticleChat).mockRejectedValue(new Error('offline'));
  const editor = await setup();
  preview();
  await screen.findByRole('alert');
  expect(editor.getText()).toBe('Before selected words after.');
  expect(screen.queryByRole('button', { name: '还原' })).toBeNull();
  expect((screen.getByRole('textbox', { name: '修改要求' }) as HTMLTextAreaElement).value).toContain('扩写');
});
it('cancels an in-flight replacement and ignores a late result', async () => {
  let resolve!: (result: Awaited<ReturnType<typeof sendArticleChat>>) => void;
  vi.mocked(sendArticleChat).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const editor = await setup();
  preview();
  fireEvent.click(screen.getByRole('button', { name: '取消' }));
  expect(vi.mocked(sendArticleChat).mock.calls[0][1]?.aborted).toBe(true);
  await act(async () => {
    resolve({ text: 'Late replacement', model: 'fixture', provider: 'fixture' });
  });
  expect(editor.getText()).toBe('Before selected words after.');
  expect(screen.queryByRole('button', { name: '还原' })).toBeNull();
});
it('never applies an old response after the document changes during the request', async () => {
  let resolve!: (result: Awaited<ReturnType<typeof sendArticleChat>>) => void;
  vi.mocked(sendArticleChat).mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const editor = await setup();
  preview();
  act(() => {
    editor.commands.insertContentAt(1, 'New ');
  });
  await act(async () => {
    resolve({ text: 'Replacement', model: 'fixture', provider: 'fixture' });
  });
  await screen.findByText('文稿已修改，请重新选择内容后替换。');
  expect(editor.getText()).toBe('New Before selected words after.');
  expect(screen.queryByRole('button', { name: '还原' })).toBeNull();
});
it('disables restoring after a manual edit so that edit cannot be undone accidentally', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({ text: 'Replacement', model: 'fixture', provider: 'fixture' });
  const editor = await setup();
  preview();
  await screen.findByRole('button', { name: '接受修改' });
  fireEvent.click(screen.getByRole('button', { name: '接受修改' }));
  act(() => {
    editor.commands.insertContentAt(1, 'Manual ');
  });
  await waitFor(() => expect(screen.getByRole('button', { name: '还原' }).getAttribute('aria-disabled')).toBe('true'));
  expect(editor.getText()).toBe('Manual Before Replacement after.');
});

it('allows deleting accepted text, then undoing only that deletion', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({ text: 'Replacement', model: 'fixture', provider: 'fixture' });
  const editor = await setup();
  preview();
  await screen.findByRole('button', { name: '接受修改' });
  fireEvent.click(screen.getByRole('button', { name: '接受修改' }));
  const accepted = editor.getJSON();
  act(() => {
    editor.commands.deleteSelection();
  });
  expect(editor.getText()).toBe('Before  after.');
  expect(screen.getByRole('button', { name: '还原' }).getAttribute('aria-disabled')).toBe('true');
  act(() => {
    editor.commands.undo();
  });
  expect(editor.getJSON()).toEqual(accepted);
  expect(screen.getByRole('button', { name: '还原' }).getAttribute('aria-disabled')).not.toBe('true');
  act(() => {
    editor.commands.redo();
  });
  vi.spyOn(editor.view, 'hasFocus').mockReturnValue(true);
  act(() => {
    editor.commands.setTextSelection({ from: 1, to: 7 });
  });
  expect(screen.queryByRole('region', { name: '修改对照' })).toBeNull();
  expect(screen.getByRole('button', { name: '扩写' })).toBeTruthy();
  expect(sendArticleChat).toHaveBeenCalledTimes(1);
});

it('previews only text in a mixed UI selection and preserves the component on accept and restore', async () => {
  const originalBlock = Node.create({
    name: 'evermeOriginal',
    group: 'block',
    atom: true,
    addAttributes: () => ({ source: { default: '<Note>Keep UI</Note>' }, format: { default: 'mdx' } }),
    renderHTML: () => ['div'],
  });
  const editor = new Editor({
    extensions: [StarterKit.configure({ trailingNode: false }), originalBlock],
    content: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Title before UI' }] },
        { type: 'evermeOriginal' },
        { type: 'paragraph', content: [{ type: 'text', text: 'Body after UI' }] },
      ],
    },
  });
  editors.push(editor);
  await renderWithProviders(<SelectionWriting editor={editor} language="en" disabled={false} />, {
    path: '/admin/posts/create',
  });
  act(() => {
    editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
  });
  const before = editor.getJSON();
  fireEvent.click(screen.getByRole('button', { name: '扩写' }));
  expect(screen.getByText(/只修改文字，组件保留/)).toBeTruthy();
  vi.mocked(sendArticleChat).mockResolvedValue({
    text: '{"blocks":[{"id":0,"text":"New title"},{"id":1,"text":"New body"}]}',
    model: 'fixture',
    provider: 'fixture',
  });
  preview();
  await screen.findByRole('button', { name: '接受修改' });
  expect(editor.getJSON()).toEqual(before);
  expect(validateSelectionComponent).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '接受修改' }));
  expect(editor.getJSON().content?.[1]).toEqual(before.content?.[1]);
  expect(editor.getText()).toContain('New body');
  fireEvent.click(screen.getByRole('button', { name: '还原' }));
  expect(editor.getJSON()).toEqual(before);
});

async function componentSetup() {
  const originalBlock = Node.create({
    name: 'evermeOriginal',
    group: 'block',
    atom: true,
    selectable: true,
    addAttributes: () => ({ source: { default: '<Note>Original</Note>' }, format: { default: 'mdx' } }),
    renderHTML: () => ['div'],
  });
  const editor = new Editor({
    extensions: [StarterKit, originalBlock],
    content: { type: 'doc', content: [{ type: 'evermeOriginal' }] },
  });
  editors.push(editor);
  await renderWithProviders(<SelectionWriting editor={editor} language="zh-CN" disabled={false} />, {
    path: '/admin/posts/create',
  });
  act(() => {
    editor.commands.setNodeSelection(0);
  });
  fireEvent.click(screen.getByRole('button', { name: 'AI 修改组件' }));
  fireEvent.change(screen.getByRole('textbox', { name: '修改要求' }), { target: { value: '改成一个比较组件' } });
  expect(sendArticleChat).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '替换' }));
  return editor;
}
it('rejects an invalid generated component without changing the original', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({
    text: '<Note>{unsafe()}</Note>',
    model: 'fixture',
    provider: 'fixture',
  });
  vi.mocked(validateSelectionComponent).mockRejectedValue(new Error('invalid component'));
  const editor = await componentSetup();
  await screen.findByRole('alert');
  expect(editor.state.doc.firstChild?.attrs.source).toBe('<Note>Original</Note>');
  expect(screen.queryByRole('button', { name: '还原' })).toBeNull();
});
it('validates then directly replaces a component and restores its exact original structure', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({
    text: '```mdx\n<Note>New</Note>\n```',
    model: 'fixture',
    provider: 'fixture',
  });
  vi.mocked(validateSelectionComponent).mockResolvedValue('<Note>New</Note>');
  const editor = await componentSetup();
  await screen.findByRole('button', { name: '还原' });
  expect(editor.state.doc.firstChild?.attrs.source).toBe('<Note>New</Note>');
  fireEvent.click(screen.getByRole('button', { name: '还原' }));
  expect(editor.state.doc.firstChild?.attrs.source).toBe('<Note>Original</Note>');
});

it('keeps the original when the user declines the preview', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({ text: 'New text', model: 'fixture', provider: 'fixture' });
  const editor = await setup();
  preview();
  await screen.findByRole('button', { name: '接受修改' });
  fireEvent.click(screen.getByRole('button', { name: '保留原文' }));
  expect(editor.getText()).toBe('Before selected words after.');
  expect(screen.queryByRole('region', { name: '修改对照' })).toBeNull();
});
it('follows native undo and redo without losing the current comparison', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({ text: 'New text', model: 'fixture', provider: 'fixture' });
  const editor = await setup();
  preview();
  await screen.findByRole('button', { name: '接受修改' });
  fireEvent.click(screen.getByRole('button', { name: '接受修改' }));
  act(() => {
    editor.commands.undo();
  });
  await screen.findByRole('button', { name: '重新应用' });
  expect(editor.getText()).toBe('Before selected words after.');
  act(() => {
    editor.commands.redo();
  });
  await screen.findByRole('button', { name: '还原' });
  expect(editor.getText()).toBe('Before New text after.');
  expect(sendArticleChat).toHaveBeenCalledTimes(1);
});
async function setupMultipleBlocks() {
  const editor = new Editor({
    extensions: [StarterKit],
    content: '<h2>Time budget</h2><p>A needs 80 minutes; B needs 140.</p><p>It produces more.</p><p>Untouched.</p>',
  });
  editors.push(editor);
  await renderWithProviders(<SelectionWriting editor={editor} language="en" disabled={false} />, {
    path: '/admin/posts/create',
  });
  const end = [0, 1, 2].reduce((sum, index) => sum + editor.state.doc.child(index).nodeSize, 0) - 1;
  act(() => {
    editor.commands.setTextSelection({ from: 1, to: end });
  });
  fireEvent.click(screen.getByRole('button', { name: '扩写' }));
  preview();
  return editor;
}
it('reviews every selected block, then accepts without merging the paragraphs into a heading', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({
    text: JSON.stringify({
      blocks: [
        { id: 0, text: 'Comparing weekly time' },
        { id: 1, text: 'Plan A takes 80 minutes. Plan B takes 140 minutes.' },
        { id: 2, text: 'Plan B produces more, with a larger time budget.' },
      ],
    }),
    model: 'fixture',
    provider: 'fixture',
  });
  const editor = await setupMultipleBlocks();
  const before = editor.getJSON();
  await screen.findByRole('button', { name: '接受修改' });
  expect(editor.getJSON()).toEqual(before);
  expect(screen.getByRole('region', { name: '修改后' }).textContent).toContain('Plan B produces more');
  fireEvent.click(screen.getByRole('button', { name: '接受修改' }));
  expect(editor.getHTML()).toBe(
    '<h2>Comparing weekly time</h2><p>Plan A takes 80 minutes. Plan B takes 140 minutes.</p><p>Plan B produces more, with a larger time budget.</p><p>Untouched.</p>',
  );
  fireEvent.click(screen.getByRole('button', { name: '还原' }));
  expect(editor.getJSON()).toEqual(before);
  fireEvent.click(screen.getByRole('button', { name: '重新应用' }));
  expect(editor.state.doc.child(1).type.name).toBe('paragraph');
  expect(editor.state.doc.child(3).textContent).toBe('Untouched.');
});
it('blocks a heading-only reply to a heading-plus-body selection', async () => {
  vi.mocked(sendArticleChat).mockResolvedValue({
    text: '{"blocks":[{"id":0,"text":"Only a new heading"}]}',
    model: 'fixture',
    provider: 'fixture',
  });
  const editor = await setupMultipleBlocks();
  await screen.findByRole('alert');
  expect(editor.getHTML()).toBe(
    '<h2>Time budget</h2><p>A needs 80 minutes; B needs 140.</p><p>It produces more.</p><p>Untouched.</p>',
  );
  expect(screen.queryByRole('button', { name: '接受修改' })).toBeNull();
});
