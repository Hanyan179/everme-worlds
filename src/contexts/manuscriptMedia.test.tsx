// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { ManuscriptMediaPreviewContext, useManuscriptImageSource } from './manuscriptMedia';

vi.mock('@/lib/authToken', () => ({ authHeaders: () => ({ Authorization: 'Bearer fixture-only' }) }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function Image({ source }: { source: string }) {
  const src = useManuscriptImageSource(source);
  return <img alt="preview" src={src} />;
}
const source = '/api/manuscript-images/12345678901234567890123456789012';
it('resolves owner-preview images privately and revokes their object URLs on unmount', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(new Blob(['fixture'])));
  const revoke = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:preview';
      static revokeObjectURL = revoke;
    },
  );
  const view = render(
    <ManuscriptMediaPreviewContext value={true}>
      <Image source={source} />
    </ManuscriptMediaPreviewContext>,
  );
  await waitFor(() => expect(screen.getByAltText('preview').getAttribute('src')).toBe('blob:preview'));
  expect(fetcher).toHaveBeenCalledWith(
    source.replace('/api/', '/api/admin/'),
    expect.objectContaining({ headers: { Authorization: 'Bearer fixture-only' } }),
  );
  view.unmount();
  expect(revoke).toHaveBeenCalledWith('blob:preview');
});
it('keeps public and external images direct without sending credentials', () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const view = render(<Image source={source} />);
  expect(screen.getByAltText('preview').getAttribute('src')).toBe(source);
  view.rerender(
    <ManuscriptMediaPreviewContext value={true}>
      <Image source="https://example.com/test.png" />
    </ManuscriptMediaPreviewContext>,
  );
  expect(screen.getByAltText('preview').getAttribute('src')).toBe('https://example.com/test.png');
  expect(fetcher).not.toHaveBeenCalled();
});
