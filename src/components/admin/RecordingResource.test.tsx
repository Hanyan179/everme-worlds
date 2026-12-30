// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import { saveRecording } from '@/data/resources';
import ResourceLibrary from './ResourceLibrary';

beforeEach(async () => {
  await setAdminLang('zh-CN');
  localStorage.setItem(TOKEN_KEY, 'fixture');
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const item = {
  id: '1',
  key: 'recording:1',
  kind: 'recording',
  status: 'draft',
  title: '合成样例',
  tags: ['记录'],
  notes: '',
  revision: 1,
  updated_at: '2026-12-12 10:00:00',
  usages: 0,
  modified: false,
  category: null,
};
const recording = {
  scope: 'test',
  custom_title: null,
  source_title: item.title,
  audio_mime: 'audio/wav',
  audio_bytes: 900,
  transcript: '<b>原始文字</b>',
  notes: '',
};

it('does not load audio before a click or expose publication actions in the recording inspector', async () => {
  const audio = vi.fn(() => Response.json({}, { status: 401 }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(input instanceof Request ? input.url : String(input), 'http://example.test');
      if (url.pathname === '/api/auth/me') return Response.json({ role: 'OWNER' });
      if (decodeURIComponent(url.pathname) === '/api/admin/resources/recording:1')
        return Response.json({ item, recording, used_by: [] });
      if (url.pathname.endsWith('/audio')) return audio();
      return Response.json([]);
    }),
  );
  await renderWithProviders(<ResourceLibrary item={item.key} />, { path: '/admin/resources?item=recording%3A1' });
  const play = await screen.findByRole('button', { name: '播放原音' });
  expect(screen.queryByRole('button', { name: '发布' })).toBeNull();
  expect(screen.getByText('<b>原始文字</b>').querySelector('b')).toBeNull();
  expect(audio).not.toHaveBeenCalled();
  fireEvent.click(play);
  await waitFor(() => expect(audio).toHaveBeenCalledTimes(1));
  expect((await screen.findByRole('alert')).textContent).toContain('无法读取原音');
  expect(play.hasAttribute('disabled')).toBe(false);
});

it('can save a note across a late transcript without sending original fields back', async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(
      Response.json({ item: { ...item, revision: 2 }, recording: { ...recording, transcript: '迟到的转写' } }),
    )
    .mockResolvedValueOnce(Response.json({ ...item, revision: 3 }));
  vi.stubGlobal('fetch', send);
  const base = { title: '', tags: ['记录'], notes: '' };
  const saved = await saveRecording('1', { ...base, revision: 1, notes: '留住批注' }, base);
  expect(saved.revision).toBe(3);
  expect(JSON.parse(send.mock.calls[2][1].body)).toEqual({ ...base, notes: '留住批注', revision: 2 });
});

it('retains new automatic tags during annotation, even when the owner removed a different tag', async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(
      Response.json({
        item: { ...item, revision: 2, tags: ['记录', '会议'] },
        recording: { ...recording, analysis: { automatic_tags: ['会议'] } },
      }),
    )
    .mockResolvedValueOnce(Response.json({ ...item, revision: 3, tags: ['会议'] }));
  vi.stubGlobal('fetch', send);
  const base = { title: '', notes: '', tags: ['记录'] };
  await saveRecording('1', { title: '', notes: '留住批注', revision: 1, tags: [] }, base);
  expect(JSON.parse(send.mock.calls[2][1].body)).toEqual({ title: '', notes: '留住批注', revision: 2, tags: ['会议'] });
});

it('does not assign simultaneous speech to an enrolled speaker or post consent on read', async () => {
  const writes: string[] = [];
  const analysis = {
    state: 'done',
    owner_number: 1,
    automatic_tags: ['会议'],
    result: {
      scene: 'meeting',
      speakers: [
        { number: 1, role: 'host' },
        { number: 2, role: 'presenter' },
      ],
      segments: [
        { speaker: 1, start_ms: 0, end_ms: 1300, overlap: false, text: '开始会议' },
        { speaker: 0, start_ms: 1300, end_ms: 1800, overlap: true, text: '同时说话的部分' },
        { speaker: 2, start_ms: 1800, end_ms: 2200, overlap: false, text: '我来汇报' },
      ],
    },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
      const path = decodeURIComponent(
        new URL(input instanceof Request ? input.url : String(input), 'http://example.test').pathname,
      );
      if (options?.method && options.method !== 'GET') writes.push(path);
      if (path === '/api/auth/me') return Response.json({ role: 'OWNER' });
      if (path === '/api/admin/resources/recording:1')
        return Response.json({ item, recording: { ...recording, analysis }, used_by: [] });
      if (path === '/api/admin/recordings/voiceprint')
        return Response.json({ enabled: true, enrolled: true, revision: 3 });
      return Response.json([]);
    }),
  );
  await renderWithProviders(<ResourceLibrary item={item.key} />, { path: '/admin/resources?item=recording%3A1' });
  expect(await screen.findByText('可能是我 · 主持人')).toBeTruthy();
  expect(screen.getByText('同时发言')).toBeTruthy();
  expect(screen.getByText('说话人 2 · 汇报人')).toBeTruthy();
  expect(screen.getAllByText(/可能是我/)).toHaveLength(1);
  expect(writes).toEqual([]);
});

it.each(['title', 'notes', 'tags', 'trash'])('does not retry over another owner change to %s', async (field) => {
  const remote = {
    item: {
      ...item,
      revision: 2,
      status: field === 'trash' ? 'trashed' : 'draft',
      tags: field === 'tags' ? ['别的标签'] : item.tags,
    },
    recording: {
      ...recording,
      custom_title: field === 'title' ? '已改名' : null,
      notes: field === 'notes' ? '另一处批注' : '',
    },
  };
  const send = vi
    .fn()
    .mockResolvedValueOnce(Response.json({}, { status: 409 }))
    .mockResolvedValueOnce(Response.json(remote));
  vi.stubGlobal('fetch', send);
  const base = { title: '', tags: item.tags, notes: '' };
  await expect(saveRecording('1', { ...base, revision: 1, notes: '不要覆盖' }, base)).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(2);
});
