// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { setAdminLang } from '@/i18n/admin-i18n';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import ThoughtsManager from './ThoughtsManager';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('opens the record picker only on demand and keeps the chosen platform when saving an attachment', async () => {
  await setAdminLang('zh-CN');
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const calls: string[] = [];
  const saved: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request, opts?: RequestInit) => {
      const url = new URL(
        typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
        'http://localhost',
      );
      calls.push(url.pathname);
      if (url.pathname === '/api/admin/thoughts/page')
        return Response.json({ thoughts: [], page: 1, page_size: 20, total: 0 });
      if (url.pathname === '/api/books')
        return Response.json({ books: [{ id: 42, title: '测试书目', reading_status: 'read' }] });
      if (['/api/admin/tags', '/api/admin/categories', '/api/admin/thoughts/linked-records'].includes(url.pathname))
        return Response.json([]);
      if (url.pathname === '/api/admin/thoughts' && opts?.method === 'POST') {
        saved.push(JSON.parse(String(opts.body)));
        return Response.json({ id: 1 });
      }
      return Response.json({});
    }),
  );
  await renderWithProviders(<ThoughtsManager />, { path: '/admin/thoughts' });
  const type = await screen.findByRole('combobox', { name: '类型' });
  expect(type.textContent).toContain('本站');
  expect(calls).not.toContain('/api/books');
  expect(calls).not.toContain('/api/admin/collection');
  expect(screen.queryByRole('heading', { name: '可关联记录' })).toBeNull();
  fireEvent.keyDown(type, { key: 'ArrowDown' });
  fireEvent.click(await screen.findByRole('option', { name: '飞书' }));
  fireEvent.click(screen.getByRole('button', { name: '阅读' }));
  const picker = await screen.findByRole('region', { name: '可关联记录' });
  fireEvent.click(await within(picker).findByRole('button', { name: /关联〈测试书目〉/ }));
  expect(screen.queryByRole('heading', { name: '可关联记录' })).toBeNull();
  const preview = screen.getByRole('region', { name: '内容预览' });
  expect(within(preview).getByText('飞书')).toBeTruthy();
  expect(within(preview).getByText('测试书目')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /保存到我的内容/ }));
  await waitFor(() => expect(saved).toHaveLength(1));
  expect(saved[0]).toMatchObject({
    status: 'draft',
    content_origin: { platform: 'feishu' },
    ref: { json: { key: 'book:42' } },
  });
});
