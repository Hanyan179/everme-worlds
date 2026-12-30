// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, cleanup, waitFor, fireEvent, render, screen, act } from '@testing-library/react';
import { createRef, type ReactNode } from 'react';
import type { SceneDetail } from '@everme/api-types';
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vite-plus/test';
import { useScenePreview } from './useScenePreview';
import { RailBoard } from './RailBoard';
import { LandscapeObject } from './LandscapeObject';
import { visitorKey, futurePages } from './usePublicScenery';

vi.mock('./OpticalGlassSurface', () => ({
  OpticalGlassSurface: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('./SceneDocument', () => ({ default: ({ id }: { id: number }) => <h2>Document {id}</h2> }));
vi.mock('@/i18n/locale-link', () => ({
  LocaleLink: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));
const access = vi.hoisted(() => ({ isOwner: false }));
vi.mock('@/contexts/auth', () => ({ useAuth: () => access }));
vi.mock('@/hooks/useLocale', () => ({ useLocale: () => 'zh-CN', localizedPath: (url: string) => url }));
vi.mock('@/data/siteConfig', () => ({ useSiteConfig: () => ({ disabled_pages: [] }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, args?: { title: string }) => (key === 'worlds.studio.select' ? key + ' ' + args?.title : key),
  }),
}));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));

let client: QueryClient;
const request = vi.fn<(path: string) => Promise<Response>>();
const notes = Array.from({ length: 9 }, (_, i) => ({
  id: 91 + i,
  status: 'published',
  verb: i === 0 ? 'listened' : null,
  content: 'Note ' + i,
  created_at: '2026-02-03T12:00:00Z',
  images: [],
  ref: null,
  ref_type: null,
}));
const emptyFeed = { thoughts: [], months: [], next_cursor: null };
function reply(path: string) {
  if (path === '/api/pages/worlds')
    return Response.json([{ id: 'earth', resource: { reference: { kind: 'page', id: 'about' } } }]);
  if (path.startsWith('/api/thoughts/feed?'))
    return Response.json({ ...emptyFeed, thoughts: [...notes, { ...notes[0], id: 20, status: 'draft' }] });
  if (path.startsWith('/api/pages/places/') || path === '/api/pages/library') return Response.json([]);
  if (path.startsWith('/api/posts?'))
    return Response.json({ posts: [], pagination: { total: 0, page: 1, totalPages: 1, limit: 20 } });
  if (path === '/api/pages/profile') return Response.json({ chapters: [] });
  throw Error('Unexpected URL ' + path);
}
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const dialog = HTMLDialogElement.prototype;
const addedMethods: string[] = [];
beforeEach(() => {
  // jsdom exposes the element but may omit its modal methods.
  const methods = {
    showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    },
    close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    },
  };
  for (const [name, value] of Object.entries(methods)) {
    if (name in dialog) continue;
    Object.defineProperty(dialog, name, { configurable: true, value });
    addedMethods.push(name);
  }
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.stubGlobal(
    'fetch',
    request.mockImplementation((path) => Promise.resolve(reply(path))),
  );
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});
afterEach(() => {
  cleanup();
  access.isOwner = false;
  client.clear();
  request.mockReset();
  vi.unstubAllGlobals();
  for (const key of addedMethods.splice(0)) Reflect.deleteProperty(dialog, key);
});
it('keeps named links private, moves within the selection, and drops stale paths on a failed refresh', async () => {
  const items = ['First', 'Second'].map((title, i) => ({
    key: 'resource:item' + i,
    kind: 'resource',
    id: 'item' + i,
    title,
    summary: 'Caption ' + i,
    tags: [],
    revision: 1,
    category: null,
  }));
  const studio: SceneDetail = {
    scene: {
      name: 'Clips',
      id: 'c'.repeat(32),
      revision: 1,
      summary: '',
      place: 'coast',
      look: '',
      rule: null,
      keys: items.map((item) => item.key),
    },
    items,
    total: 2,
    applied: false,
    missing: [],
    source_missing: false,
  };
  const view = () => <LandscapeObject place="coast" edition="private" studio={studio} quiet={false} />;
  const { container, rerender } = render(view(), { wrapper });
  expect(container.childElementCount).toBe(0);
  expect(request).not.toHaveBeenCalled();

  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const refs = items.map(({ id }) => ({ kind: 'resource', id }));
  const project = { kind: 'product', id: 'work' };
  const catalog = {
    choices: [
      { scene: 'alpine', items: items.map(({ title }, i) => ({ title, reference: refs[i] })) },
      { scene: 'comet', items: [{ title: 'Work', reference: project }] },
    ],
    config: {
      revision: 1,
      links: [
        {
          from: { scene: 'alpine', reference: refs[0] },
          to: { scene: 'alpine', reference: refs[1] },
          caption: 'Next clip',
        },
        {
          from: { scene: 'alpine', reference: refs[1] },
          to: { scene: 'comet', reference: project },
          caption: 'Making of',
        },
      ],
    },
  };
  access.isOwner = true;
  request.mockImplementation((path) => {
    expect(path).toBe('/api/admin/pages/world-links/editor/private');
    return Promise.resolve(Response.json(catalog));
  });
  rerender(view());
  fireEvent.click(screen.getByRole('button', { name: 'worlds.studio.select First', pressed: false }));
  const next = await screen.findByRole('button', { name: /Second.*Next clip/ });
  fireEvent.click(next);
  expect(screen.getByRole('heading', { name: 'Second' })).toBeTruthy();
  const link = screen.getByRole('link', { name: /Making of/ });
  expect(link.getAttribute('href')).toBe('/worlds/comet?place=comet&edition=private');
  request.mockResolvedValueOnce(new Response(null, { status: 403 }));
  await act(() => client.refetchQueries({ queryKey: ['admin', 'pages', 'world-links', 'private'] }));
  await waitFor(() => expect(screen.queryByRole('link', { name: /Making of/ })).toBeNull());
  expect(screen.getByRole('heading', { name: 'Second' })).toBeTruthy();
});
it('does not request a closed ticket or an owner list as a visitor', () => {
  const { result, rerender } = renderHook(
    (open: boolean) => useScenePreview({ place: 'coast' }, open ? 'private' : 'public', open),
    { wrapper, initialProps: false },
  );
  expect(result.current).toBeUndefined();
  rerender(true);
  expect(result.current).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
});
it('keeps the room player and the dive on one published listening list, even if the feed contains a draft', async () => {
  const { result } = renderHook(
    () => [
      useScenePreview({ place: 'saturn', look: 'look-side-b' }, 'public', true),
      useScenePreview({ place: 'coast', look: 'look-night-drift' }, 'public', true),
    ],
    { wrapper },
  );
  await waitFor(() => expect(result.current[0]).toEqual([{ key: 'thought:91', title: 'Note 0' }]));
  expect(result.current[1]).toEqual(result.current[0]);
  expect(request.mock.calls.some(([p]) => p.includes('places/saturn') || p.includes('/admin/'))).toBe(false);
});
it('keeps a hovered link mounted during map preloading but removes it on an actual unbinding', async () => {
  const { result, rerender } = renderHook(() => useScenePreview({ place: 'prairie' }, 'public', true), { wrapper });
  await waitFor(() => expect(result.current).toHaveLength(7));
  let resolve!: (value: Response) => void;
  const pending = new Promise<Response>((done) => {
    resolve = done;
  });
  request.mockImplementation((path) => (path === '/api/pages/worlds' ? pending : Promise.resolve(reply(path))));
  const fetching = client.refetchQueries({ queryKey: ['worlds'], exact: true });
  rerender();
  expect(result.current).toHaveLength(7);
  await act(() => {
    resolve(Response.json([]));
    return fetching;
  });
  await waitFor(() => expect(result.current).toEqual([]));
});
it('rechecks public selections on reopening instead of offering a withdrawn cached title', async () => {
  const { result, rerender } = renderHook((open: boolean) => useScenePreview({ place: 'prairie' }, 'public', open), {
    wrapper,
    initialProps: true,
  });
  await waitFor(() => expect(result.current).toHaveLength(7));
  rerender(false);
  let resolve!: (value: Response) => void;
  const pending = new Promise<Response>((done) => {
    resolve = done;
  });
  request.mockImplementation((path) =>
    path.startsWith('/api/thoughts/feed?') ? pending : Promise.resolve(reply(path)),
  );
  rerender(true);
  expect(result.current).toBeUndefined();
  await act(() => {
    resolve(Response.json(emptyFeed));
    return pending.then(() => undefined);
  });
  await waitFor(() => expect(result.current).toEqual([]));
});
it('distinguishes a new memory at an old fragment and skips empty plans', () => {
  const chapter = {
    section: 'memory-1',
    reference: { kind: 'page', id: 'about' },
    url: '/about?space=earth#memory-1',
    title: 'Home',
    summary: 'A station',
  } as const;
  expect(visitorKey(chapter)).not.toBe(visitorKey({ ...chapter, summary: 'A cove' }));
  expect(futurePages([{ year: 'NEXT', title: {}, line: {} }], 'zh-CN')).toEqual([]);
});
it('filters titles without boarding, restores the ticket, then boards with the selected record', async () => {
  const board = vi.fn();
  const open = createRef<() => void>();
  render(<RailBoard openRef={open} board={board} edition="public" home stop="prairie" />, { wrapper });
  expect(request).not.toHaveBeenCalled();
  expect(document.querySelector('dialog')).toBeNull();
  act(() => open.current?.());
  const find = await screen.findByRole('button', { name: 'worlds.voyage.findTitle' });
  fireEvent.click(find);
  const input = screen.getByRole('searchbox');
  fireEvent.change(input, { target: { value: 'Note 6' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(board).not.toHaveBeenCalled();
  const chosen = screen.getByRole('button', { name: /Note 6/ });
  fireEvent.click(chosen);
  expect(board).toHaveBeenCalledExactlyOnceWith('thought:97');
  expect(document.querySelector('dialog')).toBeNull();
  let release!: (value: Response) => void;
  const map = new Promise<Response>((resolve) => {
    release = resolve;
  });
  request.mockImplementation((path) => (path === '/api/pages/worlds' ? map : Promise.resolve(reply(path))));
  act(() => open.current?.());
  await waitFor(() => expect(client.isFetching({ queryKey: ['worlds', 'places'] })).toBe(0));
  expect(screen.queryByText(/Note [0-9]/)).toBeNull();
  await act(() => {
    release(Response.json([]));
    return map.then(() => undefined);
  });
  await waitFor(() => expect(screen.getAllByText('worlds.voyage.sceneryOnly').length).toBeGreaterThan(0));
  expect(screen.queryByText(/Note [0-9]/)).toBeNull();
});

it('puts an ordered public selection ahead of feed items and rechecks it on withdrawal', async () => {
  const pages = [
    { reference: { kind: 'document', id: 9 }, title: 'Sound journal', summary: '', url: '/blog/sound' },
    { reference: { kind: 'thought', id: 91 }, title: 'Close to the sea', summary: '', url: '/thinking/91' },
  ];
  let actual = [pages[1], pages[0], pages[1]];
  request.mockImplementation((path) =>
    Promise.resolve(path === '/api/pages/places/coast' ? Response.json(actual) : reply(path)),
  );
  const { result } = renderHook(() => useScenePreview({ place: 'coast', look: 'look-night-drift' }, 'public', true), {
    wrapper,
  });
  await waitFor(() => expect(result.current?.map((v) => v.key)).toEqual(['thought:91', 'document:9']));
  expect(request.mock.calls.some(([p]) => p.includes('thoughts/feed') || p.includes('/admin/'))).toBe(false);
  actual = [pages[0]];
  await act(() => client.refetchQueries({ queryKey: ['worlds', 'places', 'coast'] }));
  await waitFor(() => expect(result.current).toEqual([{ key: 'document:9', title: 'Sound journal' }]));
});

async function showWhales(count: number, firstTitle: string) {
  const entries = Array.from({ length: count }, (_, n) => ({
    reference: { kind: 'document', id: 41 + n },
    title: 'Journal ' + (41 + n),
    summary: 'Excerpt ' + (41 + n),
    url: '/blog/' + (41 + n),
  }));
  request.mockImplementation((path) =>
    Promise.resolve(path === '/api/pages/places/coast' ? Response.json(entries) : reply(path)),
  );
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const { container } = render(
    <LandscapeObject place="coast" look="look-night-drift" edition="public" quiet={false} />,
    { wrapper },
  );
  if (!Reflect.has(HTMLElement.prototype, 'scrollIntoView')) {
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, value: vi.fn() });
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'scrollIntoView');
    });
  }
  const calf = await screen.findByRole('button', { name: 'worlds.voyage.openWhale · ' + firstTitle });
  fireEvent.click(calf);
  return container;
}

it('opens a whale with one record directly even if other whales have several', async () => {
  const root = await showWhales(3, 'Journal 43');
  expect(root.querySelector('dialog[open]')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Journal 43' })).toBeTruthy();
  expect(screen.getByRole('link').getAttribute('href')).toContain('/blog/43?via=coast');
});

it('keeps the preview and full document inside the chosen whale through both page boundaries', async () => {
  const root = await showWhales(7, 'Journal 45');
  const sheet = root.querySelector('dialog[open]');
  expect(sheet?.querySelector('input')).toBeNull();
  expect(sheet?.querySelectorAll('.collection-row')).toHaveLength(3);
  expect(sheet?.textContent).not.toContain('Journal 44');
  fireEvent.click(screen.getByRole('button', { name: /Journal 47.*Excerpt 47/ }));
  expect(screen.getByRole('heading', { name: 'Journal 47' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'worlds.studio.more' }));
  expect(await screen.findByRole('heading', { name: 'Document 47' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Journal 45.*worlds.next/ }));
  expect(await screen.findByRole('heading', { name: 'Document 45' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'worlds.previous' }));
  expect(await screen.findByRole('heading', { name: 'Document 47' })).toBeTruthy();
  expect(request.mock.calls.some(([p]) => p.includes('/admin/'))).toBe(false);
});
