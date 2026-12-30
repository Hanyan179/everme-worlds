// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vite-plus/test';
import { cleanup, waitFor } from '@testing-library/react';
import { renderWithProviders } from '@/test-utils/renderWithProviders';
import { renderMermaidSvgs } from '@/lib/mdx/mermaidRender';
import { sketchKey } from '@/lib/mdx/mermaidFences';
import { PostPreview } from './PostPreview';

vi.mock('@/lib/mdx/mermaidRender', () => ({ renderMermaidSvgs: vi.fn() }));
vi.mock('@/lib/mdx/mdx-compile', async () => {
  const { compileMdxToHastJson } = await import('@everme/mdx-core');
  return { compileMdx: ({ data }: { data: string }) => compileMdxToHastJson(data, new Set(['Sketch'])) };
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
const chart = 'graph LR; A --> B';
const source = '<Sketch title="流程" chart="' + chart + '" />';

it('requests and displays a standalone Sketch without requiring a Mermaid fence', async () => {
  vi.mocked(renderMermaidSvgs).mockResolvedValue({ [sketchKey(chart)]: '<svg><title>流程</title></svg>' });
  const { container } = await renderWithProviders(<PostPreview content={source} format="mdx" />);
  await waitFor(() => expect(container.querySelector('.mdx-sketch svg')).toBeTruthy());
  expect(renderMermaidSvgs).toHaveBeenCalledWith({ data: source });
});
it('shows the diagram source instead of leaving a blank card on a failed render', async () => {
  vi.mocked(renderMermaidSvgs).mockRejectedValue(new Error('render interrupted'));
  const { container } = await renderWithProviders(<PostPreview content={source} format="mdx" />);
  await waitFor(() => expect(container.querySelector('.mdx-sketch-error pre')?.textContent).toContain(chart));
  expect(container.querySelector('.mdx-sketch-loading')).toBeNull();
});
