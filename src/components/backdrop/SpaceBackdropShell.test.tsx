// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';

const state = vi.hoisted(
  (): {
    hardware: boolean | null;
    location: { pathname: string; search: Record<string, unknown> };
  } => ({ hardware: null, location: { pathname: '/', search: {} } }),
);
vi.mock('@/hooks/useHardwareGpu', () => ({ useHardwareGpu: () => state.hardware }));
vi.mock('@tanstack/react-router', () => ({
  useRouterState: ({ select }: { select: (s: { location: typeof state.location }) => unknown }) => select(state),
}));
vi.mock('./prewarm', () => ({
  dropSpaceWorker: vi.fn(),
  loadHorizon: vi.fn(() => import('@/components/home/EvermeHorizonWorld')),
}));
import { loadHorizon } from './prewarm';
vi.mock('@/components/home/EvermeHorizonWorld', () => ({
  default: ({ paused, season, initialScene }: { paused: boolean; season: string; initialScene: string }) => (
    <div data-testid="world-renderer" data-paused={String(paused)} data-season={season} data-scene={initialScene} />
  ),
}));
import SpaceBackdropShell from './SpaceBackdropShell';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  state.hardware = null;
  state.location = { pathname: '/', search: {} };
});

it('keeps the CSS fallback while GPU support is pending or unavailable', () => {
  const view = render(<SpaceBackdropShell />);
  expect(screen.queryByTestId('world-renderer')).toBeNull();
  state.hardware = false;
  view.rerender(<SpaceBackdropShell />);
  expect(screen.queryByTestId('world-renderer')).toBeNull();
  expect(document.documentElement.classList.contains('no-gpu')).toBe(true);
  expect(loadHorizon).not.toHaveBeenCalled();
  view.unmount();
  expect(document.documentElement.classList.contains('no-gpu')).toBe(false);
});

it('uses the static scene for preview clients even on hardware that supports WebGL', () => {
  state.hardware = true;
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Site preview');
  const view = render(<SpaceBackdropShell />);
  expect(document.documentElement.classList.contains('no-gpu')).toBe(true);
  expect(loadHorizon).not.toHaveBeenCalled();
  view.unmount();
  expect(document.documentElement.classList.contains('no-gpu')).toBe(false);
});

it('keeps the content available when the renderer cannot load', async () => {
  state.hardware = true;
  vi.mocked(loadHorizon).mockRejectedValueOnce(new Error('Renderer unavailable'));
  render(
    <>
      <SpaceBackdropShell />
      <article>Readable</article>
    </>,
  );
  await waitFor(() => expect(document.documentElement.classList.contains('no-gpu')).toBe(true));
  expect(screen.queryByTestId('world-renderer')).toBeNull();
  expect(screen.getByText('Readable')).toBeTruthy();
});

it('keeps a direct journal visit lightweight and starts the sky only when the visitor returns', async () => {
  state.hardware = true;
  state.location = { pathname: '/thinking', search: {} };
  const view = render(<SpaceBackdropShell />);
  expect(loadHorizon).not.toHaveBeenCalled();
  state.location = { pathname: '/worlds/earth', search: {} };
  view.rerender(<SpaceBackdropShell />);
  const stage = await screen.findByTestId('world-renderer');
  expect(stage.getAttribute('data-scene')).toBe('earth-orbit');
  state.location = { pathname: '/thinking/22', search: {} };
  view.rerender(<SpaceBackdropShell />);
  expect(screen.getByTestId('world-renderer')).toBe(stage);
  expect(stage.getAttribute('data-paused')).toBe('true');
  expect(loadHorizon).toHaveBeenCalledTimes(1);
});

it('runs the study scene for blog routes, pauses scenery for reading, and resumes the destination with its local climate', async () => {
  state.hardware = true;
  state.location = { pathname: '/blog', search: {} };
  const view = render(<SpaceBackdropShell />);
  expect((await screen.findByTestId('world-renderer')).getAttribute('data-paused')).toBe('false');
  expect(screen.getByTestId('world-renderer').getAttribute('data-scene')).toBe('hearth-ridge');
  state.location = { pathname: '/blog/guide', search: {} };
  view.rerender(<SpaceBackdropShell />);
  expect(screen.getByTestId('world-renderer').getAttribute('data-paused')).toBe('false');
  expect(screen.getByTestId('world-renderer').getAttribute('data-scene')).toBe('hearth-ridge');
  state.location = { pathname: '/photos', search: {} };
  view.rerender(<SpaceBackdropShell />);
  expect(screen.getByTestId('world-renderer').getAttribute('data-paused')).toBe('true');
  for (const pathname of ['/products', '/products/example']) {
    state.location = { pathname, search: {} };
    view.rerender(<SpaceBackdropShell />);
    expect(screen.getByTestId('world-renderer').getAttribute('data-paused')).toBe('false');
    expect(screen.getByTestId('world-renderer').getAttribute('data-scene')).toBe('comet-orbit');
  }
  state.location = { pathname: '/library', search: {} };
  view.rerender(<SpaceBackdropShell />);
  expect(screen.getByTestId('world-renderer').getAttribute('data-paused')).toBe('false');
  state.location = { pathname: '/about', search: { place: 'valley' } };
  view.rerender(<SpaceBackdropShell />);
  expect(screen.getByTestId('world-renderer').getAttribute('data-season')).toBe('autumn');
  expect(loadHorizon).toHaveBeenCalledTimes(1);
});
