// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import { publicationRequest } from '@/data/resources';
import ResourceLibrary from './ResourceLibrary';
import PostLinkModal from './PostLinkModal';

const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
beforeEach(async () => {
  await setAdminLang('zh-CN');
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
  localStorage.setItem(TOKEN_KEY, 'resource-test');
  sessionStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    },
  );
  if (!scrollDescriptor)
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  if (!scrollDescriptor) Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function setup() {
  const requests: URL[] = [];
  const updates: unknown[] = [];
  const json = (value: unknown) => Promise.resolve(Response.json(value));
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>((input: RequestInfo | URL, opts?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), 'http://local.test');
      requests.push(url);
      if (url.pathname === '/api/auth/me') return json({ id: 0, role: 'OWNER', provider: 'admin' });
      if (url.pathname === '/api/admin/resources/inventory')
        return json({
          kinds: [
            {
              kind: 'document',
              total: 2,
              uncategorized: 2,
              uncategorized_drafts: 2,
              untagged: 2,
              trashed: 0,
              modified: 0,
              drafts: 2,
              published: 0,
              scheduled: 0,
            },
          ],
          categories: [{ id: 42, total: 0, direct: 0 }],
          scene_filters: [],
          tags: [],
        });
      if (url.pathname === '/api/admin/categories') return json([{ id: 42, name: '来信', parent_id: null }]);
      if (url.pathname === '/api/admin/resources/batch') {
        if (typeof opts?.body !== 'string') throw Error('Expected a JSON update.');
        updates.push(JSON.parse(opts.body));
        return json({ updated: 2 });
      }
      if (url.pathname === '/api/admin/tags') return json(['游戏', '音乐', '照片'].map((name, id) => ({ name, id })));
      if (url.pathname !== '/api/admin/resources') return json([]);
      const page = Number(url.searchParams.get('page') ?? 1);
      return json({
        total: 2,
        page,
        page_size: 1,
        items: [
          {
            key: 'document:' + page,
            id: String(page),
            revision: 7 + page,
            kind: 'document',
            status: 'draft',
            title: '内容 ' + page,
            category: null,
            tags: [],
            usages: 0,
            modified: false,
            updated_at: '2026-12-11 10:00:00',
          },
        ],
      });
    }),
  );
  return { requests, updates };
}
it('retains reviewed versions across pages and submits only those items after confirmation', async () => {
  const { updates } = setup();
  await renderWithProviders(<ResourceLibrary />, { path: '/admin/resources' });
  fireEvent.click(await screen.findByRole('checkbox', { name: '内容 1' }));
  fireEvent.click(screen.getByRole('button', { name: '下一页' }));
  fireEvent.click(await screen.findByRole('checkbox', { name: '内容 2' }));
  expect(screen.getByText('已选 2 项')).toBeTruthy();
  const batch = within(screen.getByRole('group', { name: '批量操作' }));
  expect(batch.getByRole('button', { name: '应用' }).hasAttribute('disabled')).toBe(true);
  const choose = batch.getByRole('combobox', { name: '分类' });
  act(() => choose.focus());
  fireEvent.keyDown(choose, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: '来信' }));
  await waitFor(() => expect(batch.getByRole('button', { name: '应用' }).hasAttribute('disabled')).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: '应用' }));
  expect(updates).toHaveLength(0);
  await screen.findByRole('alertdialog');
  fireEvent.click(screen.getByRole('button', { name: '调整分类' }));
  await waitFor(() => expect(updates).toHaveLength(1));
  expect(updates[0]).toMatchObject({
    action: 'category',
    category: '来信',
    items: [
      { key: 'document:1', revision: 8 },
      { key: 'document:2', revision: 9 },
    ],
  });
});
it('uses a stable internal resource destination in the manuscript picker', async () => {
  setup();
  const onSelect = vi.fn();
  await renderWithProviders(<PostLinkModal isOpen onClose={vi.fn()} onSelect={onSelect} />);
  fireEvent.click(await screen.findByRole('button', { name: /内容 1/ }));
  expect(onSelect).toHaveBeenCalledWith({ id: '1', title: '内容 1', url: '/api/resources/document/1' });
});
it('cancels a dependency request without a retry and sends only reviewed versions when accepted', async () => {
  const blocked = () =>
    Response.json(
      { code: 'resource_confirmation_required', resources: [{ key: 'image:abc', revision: 4, title: '独立图片' }] },
      { status: 409 },
    );
  const send = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(blocked())
    .mockResolvedValueOnce(blocked())
    .mockResolvedValueOnce(Response.json({ updated: 1 }));
  vi.stubGlobal('fetch', send);
  const body = { status: 'published', expected_revision: 9 };
  expect(await publicationRequest('/api/admin/posts/7', 'PUT', body, () => Promise.resolve(false))).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
  const res = await publicationRequest('/api/admin/posts/7', 'PUT', body, ({ description }) =>
    Promise.resolve(!!description?.includes('独立图片')),
  );
  expect(res?.ok).toBe(true);
  const payload = send.mock.calls[2][1]?.body;
  if (typeof payload !== 'string') throw Error('Expected a JSON confirmation.');
  expect(JSON.parse(payload)).toEqual({
    ...body,
    confirmed_resources: [{ key: 'image:abc', revision: 4 }],
  });
});

it('combines exact tags with the media view, keyboard selection and paging', async () => {
  const { requests } = setup();
  await renderWithProviders(<ResourceLibrary media="photo" />, { path: '/admin/resources?media=photo' });
  const picker = await screen.findByRole('combobox', { name: '全部标签' });
  fireEvent.focus(picker);
  await screen.findByRole('option', { name: '游戏' });
  fireEvent.keyDown(picker, { key: 'ArrowDown' });
  fireEvent.keyDown(picker, { key: 'Enter' });
  fireEvent.click(screen.getByRole('option', { name: '音乐' }));
  fireEvent.click(screen.getByRole('option', { name: '照片' }));
  const last = () => requests.filter((u) => u.pathname === '/api/admin/resources').at(-1)?.searchParams;
  await waitFor(() => expect(last()?.get('tags')).toBe(JSON.stringify(['游戏', '音乐', '照片'])));
  expect(last()?.get('tag_mode')).toBe('all');
  expect(last()?.get('media')).toBe('photo');
  fireEvent.click(screen.getByText('符合任一'));
  await waitFor(() => expect(last()?.get('tag_mode')).toBe('any'));
  fireEvent.click(await screen.findByRole('button', { name: '下一页' }));
  await waitFor(() => expect(last()?.get('page')).toBe('2'));
  expect(last()?.get('tag_mode')).toBe('any');
  fireEvent.click(screen.getByRole('button', { name: '移除标签「照片」' }));
  await waitFor(() => expect(last()?.get('page')).toBe('1'));
  fireEvent.focus(picker);
  fireEvent.keyDown(picker, { key: 'Escape' });
  expect(picker.getAttribute('aria-expanded')).toBe('false');
  fireEvent.click(screen.getByRole('button', { name: '清除筛选' }));
  await waitFor(() => expect(last()?.has('tags')).toBe(false));
});

it('keeps bulk actions after the list, selects a range, exposes mixed state and exits with Escape', async () => {
  const { updates } = setup();
  const original = globalThis.fetch;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, opts?: RequestInit) => {
    const response = await original(input, opts);
    const body = (await response.clone().json()) as { items?: Record<string, unknown>[] };
    const first = body.items?.[0];
    if (!first) return response;
    const items = Array.from({ length: 5 }, (_, i) => ({
      ...first,
      title: '测试条目 ' + i,
      id: String(i),
      key: 'document:' + i,
    }));
    return Response.json({ ...body, items, total: items.length, page_size: 20 });
  });
  await renderWithProviders(<ResourceLibrary />, { path: '/admin/resources' });
  const item = (index: number) => screen.getByRole('checkbox', { name: '测试条目 ' + index });
  const all = await screen.findByRole('checkbox', { name: '全选本页可选内容' });
  fireEvent.click(item(1));
  expect(all.getAttribute('aria-checked')).toBe('mixed');
  expect(
    item(1).compareDocumentPosition(screen.getByRole('group', { name: '批量操作' })) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
  fireEvent.click(item(3), { shiftKey: true });
  expect(screen.getByText('已选 3 项')).toBeTruthy();
  expect(item(2).getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('button', { name: '选择「测试条目 4」' }));
  expect(screen.getByText('已选 4 项')).toBeTruthy();
  fireEvent.click(all);
  expect(screen.getByText('已选 5 项')).toBeTruthy();
  expect(all.getAttribute('aria-checked')).toBe('true');
  fireEvent.keyDown(item(1), { key: 'Escape' });
  expect(all.getAttribute('aria-checked')).toBe('false');
  expect(document.activeElement).toBe(item(1));
  expect(screen.queryByRole('group', { name: '批量操作' })).toBeNull();
  expect(updates).toHaveLength(0);
});
