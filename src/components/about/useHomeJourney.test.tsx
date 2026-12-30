// @vitest-environment jsdom
import { useRouterState } from '@tanstack/react-router';
import { cleanup, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vite-plus/test';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { useJournalPages } from './useHomeJourney';

function Journal({ publicVisit = true }: { publicVisit?: boolean }) {
  const journal = useJournalPages(3, true, publicVisit);
  const url = useRouterState({ select: (s) => s.location });
  return (
    <>
      <output>
        {url.href} | {url.state.__TSR_index} | {journal.index}
      </output>
      <button type="button" onClick={() => journal.select(2)}>
        Turn
      </button>
      <button type="button" onClick={() => journal.turn(1, false)}>
        Garden
      </button>
    </>
  );
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('restores a public page and updates its bookmark without adding a step before returning to the ring', async () => {
  const view = await renderWithProviders(<Journal />, { path: '/about?via=saturn#memory-1' });
  const read = () => view.getByRole('status').textContent;
  expect(read()).toBe('/about?via=saturn#memory-1 | 0 | 1');
  fireEvent.click(view.getByText('Turn'));
  await waitFor(() => expect(read()).toBe('/about?via=saturn#memory-2 | 0 | 2'));
  fireEvent.click(view.getByText('Garden'));
  expect(read()).toBe('/about?via=saturn#memory-2 | 0 | 1');
});

it('keeps the page selection in the room during a private visit', async () => {
  const view = await renderWithProviders(<Journal publicVisit={false} />, { path: '/about?edition=private' });
  fireEvent.click(view.getByText('Turn'));
  expect(view.getByRole('status').textContent).toBe('/about?edition=private | 0 | 2');
});
