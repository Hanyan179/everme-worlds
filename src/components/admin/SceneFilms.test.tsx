// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { FilmPlan, FilmScene } from '@everme/api-types';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { setAdminLang } from '@/i18n/admin-i18n';
import { TOKEN_KEY } from '@/lib/authToken';
import SceneFilms from './SceneFilms';
import FilmEditor from './FilmEditor';
import { landscapeShot } from './sceneFilm';

const source = {
  key: 'document:1',
  kind: 'document',
  origin: 'document',
  revision: 2,
  title: '同一份原件',
  status: 'draft',
  modified: false,
} as const;
const scenes: FilmScene[] = [
  { id: 'a'.repeat(32), name: '山水来信', place: 'alpine', look: 'look-ink-flight', revision: 3, sources: [source] },
  { id: 'b'.repeat(32), name: '海底重逢', place: 'coast', look: 'look-night-drift', revision: 7, sources: [source] },
];
const plan: FilmPlan = {
  id: 'f'.repeat(32),
  revision: 5,
  title: '原题',
  stage: 'draft',
  goal: 'build',
  channel: 'douyin',
  shots: [{ ...landscapeShot({ place: 'orbit', look: '' }), direction: 'Wide shot' }],
};
const url = '/api/admin/scene-films';
const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollIntoView');
beforeEach(async () => {
  await setAdminLang('zh-CN');
  vi.spyOn(window, 'scrollTo').mockImplementation(vi.fn());
  localStorage.setItem(TOKEN_KEY, 'test-only');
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

function mockBoard(conflict: 'onSave' | 'onRead' | 'none' = 'none', owner = true) {
  let stored: FilmPlan | undefined;
  const calls: string[] = [];
  const writes: FilmPlan[] = [];
  const review = (p: FilmPlan) => ({ plan: p, changed: [], missing: [], applied: true, private_count: 0 });
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, opts) => {
      const path = new URL(input instanceof Request ? input.url : String(input), 'http://test.invalid').pathname;
      if (path === '/api/auth/me') return Response.json({ id: 3, role: owner ? 'OWNER' : 'GUEST', provider: 'admin' });
      if (!path.startsWith(url)) return Response.json([]);
      calls.push((opts?.method ?? 'GET') + ' ' + path.slice(url.length));
      if (path === url) return Response.json({ scenes, films: stored ? [review(stored)] : [] });
      if (path === url + '/preview') return Response.json(review(JSON.parse(String(opts?.body))));
      if (opts?.method === 'PUT') {
        const next = JSON.parse(String(opts.body)) as FilmPlan;
        writes.push(next);
        if (conflict === 'onSave') return Response.json({ code: 'film_changed' }, { status: 409 });
        stored = { ...next, revision: next.revision + 1 };
        return Response.json(review(stored));
      }
      if (stored && path === url + '/' + stored.id)
        return Response.json(review(conflict === 'onRead' ? { ...stored, title: '其他人改过的题目' } : stored));
      return Response.json([]);
    }),
  );
  return { calls, writes };
}

it('lets an owner turn one original into two independently versioned shots, without copying text', async () => {
  const { calls, writes } = mockBoard();
  await renderWithProviders(<SceneFilms view="sources" />, { path: '/admin/scene-films?view=sources' });
  const toggle = await screen.findByRole('button', { name: /关联场景 2 · 同一份原件/ });
  expect(screen.getAllByText('同一份原件')).toHaveLength(1);
  fireEvent.click(toggle);
  const map = within(screen.getByRole('region', { name: '关联场景 2' }));
  expect(map.getByRole('link', { name: /同一份原件/ }).getAttribute('href')).toBe('/admin/resources?item=document%3A1');
  for (const s of scenes) {
    const link = map.getByRole('link', { name: new RegExp(s.name) }).getAttribute('href');
    expect(link).toContain('studio=' + s.id);
    expect(link).toContain('edition=private');
  }
  fireEvent.click(map.getByRole('button', { name: '生成 2 个镜头' }));
  expect(writes).toHaveLength(0);
  fireEvent.change(screen.getByLabelText('选题名称'), { target: { value: '同一份记录，两处风景' } });
  expect((screen.getByLabelText('画面字幕') as HTMLInputElement).value).toBe('');
  fireEvent.change(screen.getByLabelText('镜头说明'), { target: { value: '船靠岸' } });
  fireEvent.click(screen.getByRole('button', { name: '保存分镜' }));
  expect(writes).toHaveLength(0);
  // A missing direction in the second shot takes the editor straight there.
  expect((screen.getByLabelText('镜头说明') as HTMLTextAreaElement).value).toBe('');
  fireEvent.change(screen.getByLabelText('镜头说明'), { target: { value: '鲸浮上来' } });
  fireEvent.click(screen.getByRole('button', { name: '保存分镜' }));
  await waitFor(() => expect(writes).toHaveLength(1));
  const [input] = writes;
  expect(input.shots.map((s) => [s.key, s.revision, s.scene_id, s.scene_revision, s.line, s.direction])).toEqual(
    scenes.map((s, i) => [source.key, source.revision, s.id, s.revision, '', ['船靠岸', '鲸浮上来'][i]]),
  );
  await waitFor(() => expect(calls).toContain('GET /' + input.id));
  expect(calls.indexOf('POST /preview')).toBeLessThan(calls.indexOf('PUT /' + input.id));
  expect(calls.lastIndexOf('GET ')).toBeGreaterThan(calls.indexOf('GET /' + input.id));
});

it.each(['onSave', 'onRead'] as const)(
  'keeps the edited title after a conflict %s and never retries a write',
  async (conflict) => {
    const { writes } = mockBoard(conflict);
    const onSaved = vi.fn();
    await renderWithProviders(
      <FilmEditor
        initial={plan}
        scenes={scenes}
        onCancel={vi.fn()}
        onSaved={onSaved}
        refresh={vi.fn()}
        refreshing={false}
      />,
      { path: '/admin/scene-films' },
    );
    fireEvent.change(await screen.findByLabelText('选题名称'), { target: { value: '保留这次修改' } });
    fireEvent.click(screen.getByRole('button', { name: '保存分镜' }));
    await screen.findByRole('button', { name: '另存为新选题' });
    expect(screen.getByDisplayValue('保留这次修改')).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
    expect(writes).toHaveLength(1);
    expect(writes[0].revision).toBe(5);
  },
);

it('does not request the private board for a guest', async () => {
  const { calls } = mockBoard('none', false);
  await renderWithProviders(<SceneFilms view="sources" />, { path: '/admin/scene-films' });
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(calls).toEqual([]);
});
