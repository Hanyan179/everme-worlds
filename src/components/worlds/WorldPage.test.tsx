// @vitest-environment jsdom
// SPDX-License-Identifier: AGPL-3.0-only
import type { ComponentProps } from 'react';
import {
  createControlledPromise,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import WorldPage from './WorldPage';
import type { EarthLandscape } from './EarthLandscape';

vi.mock('@/contexts/auth', () => ({ useAuth: () => ({ isOwner: true, loading: false }) }));
vi.mock('@/data/siteConfig', () => ({ useSiteConfig: () => ({ disabled_pages: [] }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('./EarthLandscape', () => ({
  EarthLandscape: ({ place, look, edition, inlet }: ComponentProps<typeof EarthLandscape>) => (
    <output>{[place, inlet ? 'boat' : look, edition].join('/')}</output>
  ),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('keeps the active scene and its edition together until the next destination has loaded', async () => {
  vi.stubGlobal('scrollTo', vi.fn());
  const waiting = createControlledPromise<void>();
  const started = createControlledPromise<void>();
  const root = createRootRoute();
  const route = createRoute({
    getParentRoute: () => root,
    path: '/worlds/$worldId',
    validateSearch: (search) => ({ place: search.place === 'coast' ? ('coast' as const) : ('prairie' as const) }),
    loaderDeps: ({ search }) => ({ place: search.place }),
    loader: async ({ deps }) => {
      if (deps.place === 'coast') {
        started.resolve();
        await waiting;
      }
      return deps.place;
    },
    component: () => <WorldPage landscape={route.useLoaderData()} />,
  });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: ['/worlds/earth?place=prairie&look=look-daybreak'] }),
  });
  await router.load();
  render(<RouterProvider router={router as unknown as ComponentProps<typeof RouterProvider>['router']} />);
  expect(screen.getByRole('status').textContent).toBe('prairie/look-daybreak/public');
  let arrived: Promise<void>;
  await act(async () => {
    arrived = router.navigate({ href: '/worlds/earth?place=coast&via=boat&edition=private' });
    await started;
  });
  try {
    expect(screen.getByRole('status').textContent).toBe('prairie/look-daybreak/public');
  } finally {
    await act(async () => {
      waiting.resolve();
      await arrived;
    });
  }
  expect(screen.getByRole('status').textContent).toBe('coast/boat/private');
});
