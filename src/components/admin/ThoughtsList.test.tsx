// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { setAdminLang } from '@/i18n/admin-i18n';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { ThoughtsList } from './ThoughtsList';

beforeEach(async () => {
  await setAdminLang('zh-CN');
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(conflict = false) {
  const submissions: { items: { id: number; revision: number }[] }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
        'http://local.test',
      );
      if (url.pathname === '/api/admin/thoughts/page') {
        const page = Number(url.searchParams.get('page'));
        const size = Number(url.searchParams.get('page_size'));
        const total = url.searchParams.get('status') === 'draft' ? 41 : 0;
        const start = (page - 1) * size;
        const thoughts = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, index) => {
          const id = index + start + 1;
          return {
            id,
            revision: id + 10,
            status: 'draft',
            content: `fixture ${id}`,
            verb: 'played',
            content_origin:
              id === 1 ? { platform: 'douyin', url: 'https://www.douyin.com/video/123', show_url: true } : null,
            tags: [],
            likes: 0,
            created_at: '2024-01-01 00:00:00',
            comment_count: 0,
          };
        });
        return Response.json({ total, page, page_size: size, thoughts });
      }
      if (url.pathname === '/api/admin/thoughts/batch-publish') {
        const body = JSON.parse(String(init?.body));
        submissions.push(body);
        if (conflict) return Response.json({ conflicting_ids: [2] }, { status: 409 });
        return Response.json({ published: body.items.length, already_published: 0 });
      }
      return Response.json({});
    }),
  );
  const refresh = vi.fn();
  const render = () =>
    renderWithProviders(
      <ThoughtsList
        busy={false}
        onEdit={vi.fn()}
        onChangePublication={vi.fn()}
        onRemove={vi.fn()}
        onRefresh={refresh}
      />,
      { path: '/admin/thoughts' },
    );
  return { submissions, refresh, render };
}

it('shows the original platform once and preserves its link without the old activity label', async () => {
  await setup().render();
  const list = await screen.findByRole('list');
  const row = within(list).getAllByRole('listitem')[0];
  expect(within(row).getAllByText('抖音')).toHaveLength(1);
  expect(within(row).getByRole('link', { name: '抖音' }).getAttribute('href')).toBe('https://www.douyin.com/video/123');
  expect(within(list).queryByText('游戏')).toBeNull();
  expect(within(list).queryByText('动态记录')).toBeNull();
});

it('keeps explicit selections across bounded pages and submits only after confirmation', async () => {
  const { submissions, refresh, render } = setup();
  await render();
  fireEvent.click(await screen.findByRole('checkbox', { name: '全选本页' }));
  expect(screen.getAllByRole('listitem')).toHaveLength(20);
  fireEvent.click(screen.getAllByRole('button', { name: '下一页' })[0]);
  fireEvent.click(await screen.findByRole('checkbox', { name: '选择「fixture 21」' }));
  expect(screen.queryByText('fixture 1')).toBeNull();
  expect((screen.getByRole('checkbox', { name: '全选本页' }) as HTMLInputElement).indeterminate).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: '批量发布' }));
  const dialog = await screen.findByRole('alertdialog', { name: '发布选中的 21 条动态？' });
  fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
  expect(submissions).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: '批量发布' }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认发布' }));
  await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
  expect(submissions).toEqual([{ items: Array.from({ length: 21 }, (_, i) => ({ id: i + 1, revision: i + 11 })) }]);
  expect(screen.getByText('已选 0 条')).toBeTruthy();
});

it('removes stale selections on conflict and clears private selections when switching scope', async () => {
  const { submissions, render } = setup(true);
  await render();
  fireEvent.click(await screen.findByRole('checkbox', { name: '选择「fixture 1」' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '选择「fixture 2」' }));
  fireEvent.click(screen.getByRole('button', { name: '批量发布' }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: '确认发布' }));
  expect((await screen.findByRole('alert')).textContent).toContain('1 条动态已更改或删除');
  expect(screen.getByText('已选 1 条')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: '已发布' }));
  expect(await screen.findByText('暂无动态记录。')).toBeTruthy();
  fireEvent.click(screen.getByRole('radio', { name: '仅自己可见' }));
  expect(await screen.findByText('已选 0 条')).toBeTruthy();
  expect(submissions).toHaveLength(1);
});
