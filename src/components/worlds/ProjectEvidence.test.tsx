// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { ProjectEvidence } from './ProjectEvidence';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('finds a source across all pages without losing an unknown year or retaining the query', () => {
  const events = Array.from({ length: 250 }, (_, i) => ({
    occurred: i === 203 ? '' : String(2000 + Math.floor(i / 10)),
    fact: 'Note ' + (i + 1),
    source: i === 203 ? 'A notebook on the coast, volume 1, pages 90–96.' : '',
  }));
  const positions = new Map<string, number>();
  const props = { id: 'garden', events, positions };
  const view = render(<ProjectEvidence {...props} />);
  const search = screen.getByRole('searchbox');
  const years = screen.getByRole('combobox', { name: 'worlds.story.allYears' });
  fireEvent.change(search, { target: { value: 'coast' } });
  const hit = screen.getByRole('listitem');
  expect(within(hit).getByText('Note 204')).toBeTruthy();
  expect(hit.querySelector('details')?.open).toBe(true);
  fireEvent.change(years, { target: { value: '2000' } });
  expect(screen.queryByRole('listitem')).toBeNull();
  fireEvent.change(years, { target: { value: '-' } });
  expect(screen.getByRole('listitem').textContent).toContain('Note 204');
  view.unmount();
  render(<ProjectEvidence {...props} />);
  expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('');
  expect(screen.getByText('Note 1')).toBeTruthy();
});

it('uses only intentional web links for citations, leaving other evidence as text', () => {
  const sources = ['https://example.org/paper/3', 'file:///private/notebook', 'javascript:void(0)', 'A notebook page'];
  const events = sources.map((source) => ({ source, fact: 'Trace', occurred: '2026-01' }));
  render(<ProjectEvidence id="traces" events={events} positions={new Map()} />);
  const link = screen.getByRole('link');
  expect(link.getAttribute('href')).toBe(sources[0]);
  expect(link.getAttribute('rel')).toContain('noreferrer');
  for (const source of sources.slice(1)) expect(screen.getByText(source)).toBeTruthy();
});

it('keeps the version and its documentation separately accessible even on the same host', () => {
  const urls = ['https://example.org/archive/' + '1234abcd'.repeat(5), 'https://example.org/README.md'];
  const events = [{ source: urls.join(' · '), fact: 'Sketch', occurred: '2026' }];
  render(<ProjectEvidence id="sketch" events={events} positions={new Map()} />);
  const links = screen.getAllByRole('link');
  expect(links.map((link) => link.getAttribute('href'))).toEqual(urls);
  expect(links.map((link) => link.textContent)).toEqual(['example.org · 1234abcd', 'example.org · README.md']);
});
