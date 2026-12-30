// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import type { Thought } from '@/types/thought';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import MomentPost from './MomentPost';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('renders the platform on a published update without exposing its private original link or legacy activity', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url.includes('/api/categories')) return Promise.resolve(Response.json({ categories: [] }));
      if (url.includes('/api/tags')) return Promise.resolve(Response.json({ tags: [] }));
      return Promise.resolve(Response.json([]));
    }),
  );
  const th: Thought = {
    id: 123,
    status: 'published',
    content: '示例',
    created_at: '2024-06-01 00:00:00',
    updated_at: null,
    edited: false,
    likes: 0,
    dislikes: 0,
    comment_count: 0,
    verb: 'played',
    category: null,
    tags: [],
    ref: null,
    ref_type: null,
    ref_url: null,
    ref_json: null,
    content_origin: { platform: 'douyin', url: null, show_url: false },
  };
  await renderWithProviders(<MomentPost th={th} detail />, { locale: 'zh-CN', path: '/zh-cn/thinking/123' });
  expect(await screen.findByText('抖音')).toBeTruthy();
  expect(screen.queryByRole('link', { name: '抖音' })).toBeNull();
  expect(screen.queryByText('游戏')).toBeNull();
  expect(screen.queryByText('动态记录')).toBeNull();
});
