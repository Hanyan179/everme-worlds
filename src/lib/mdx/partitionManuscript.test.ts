// @vitest-environment node
import { expect, it } from 'vite-plus/test';
import { partitionManuscript } from '@everme/mdx-core';

it('keeps exact source ranges for mixed Markdown and nested MDX while allowing nearby prose edits', async () => {
  const src =
    '## Section\r\n\r\nFirst **paragraph**.\r\n\r\n<Tabs labels={["A"]}>\r\n<Tab>an example</Tab>\r\n</Tabs>\r\n\r\n| Left | Right |\r\n| --- | --- |\r\n| 1 | 2 |\r\n';
  const { blocks, suffix } = await partitionManuscript(src, 'mdx');
  expect(blocks.map((b) => b.gap + b.raw).join('') + suffix).toBe(src);
  expect(blocks.map((b) => b.protected)).toEqual([false, false, true, false]);
});

it('keeps incomplete MDX available to repair in source mode', async () => {
  const src = '<Chart data={\n';
  const { blocks } = await partitionManuscript(src, 'mdx');
  expect(blocks).toEqual([{ raw: src, gap: '', protected: true }]);
});
