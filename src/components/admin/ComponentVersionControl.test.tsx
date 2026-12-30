// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import { manuscriptBlocks, validateSelectionComponent } from '@/lib/mdx/mdx-compile';
import VisualManuscript from './VisualManuscript';

vi.mock('@/lib/mdx/mdx-compile', () => ({ manuscriptBlocks: vi.fn(), validateSelectionComponent: vi.fn() }));
vi.mock('./PostPreview', () => ({ PostPreview: ({ content }: { content: string }) => <p>{content}</p> }));
afterEach(cleanup);

it('marks the editor pending until the selected version is validated and applied', async () => {
  await setAdminLang('zh-CN');
  const first = '<Note>Original</Note>',
    second = '<Note>Second</Note>';
  vi.mocked(manuscriptBlocks).mockResolvedValue({ blocks: [{ raw: second, gap: '', protected: true }], suffix: '' });
  let finish!: (source: string) => void;
  vi.mocked(validateSelectionComponent).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const onChange = vi.fn(),
    onPending = vi.fn();
  await renderWithProviders(
    <VisualManuscript
      value={second}
      format="mdx"
      onChange={onChange}
      onUploading={onPending}
      componentVersions={[
        {
          id: 'one',
          block_index: 0,
          active: 2,
          versions: [
            { number: 1, source: first, created_at: '2026-11-12T00:00:00Z', instruction: '' },
            { number: 2, source: second, created_at: '2026-11-12T01:00:00Z', instruction: 'Rewrite' },
          ],
        },
      ]}
    />,
    { path: '/admin/posts/create' },
  );
  const trigger = await screen.findByRole('combobox', { name: '组件版本' });
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: '版本 V1' }));
  expect(onPending).toHaveBeenLastCalledWith(true);
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => {
    finish(first);
  });
  await waitFor(() => expect(onPending).toHaveBeenLastCalledWith(false));
  expect(onChange).toHaveBeenLastCalledWith(first, [
    expect.objectContaining({
      active: 1,
      versions: expect.arrayContaining([expect.objectContaining({ number: 2, source: second })]),
    }),
  ]);
});
