import { assertRenderable, mdxToHast, partitionManuscript } from '@everme/mdx-core';
import { BLOCK_NAMES } from '../../../packages/mcp-server/src/blocks';

/** Validate before offering a generated component for preview or adoption. Server-only. */
export async function validateSelectionComponentSource(output: string): Promise<string> {
  const source = output
    .trim()
    .replace(/^```(?:mdx|jsx)?\s*\n([\s\S]*?)\n```$/i, '$1')
    .trim();
  const name = /^<([A-Z]\w*)\b/.exec(source)?.[1];
  if (!source || source.length > 12000 || !name || !BLOCK_NAMES.has(name))
    throw new Error('Expected one registered component');
  const tree = await mdxToHast(source);
  assertRenderable(tree, BLOCK_NAMES);
  const roots = (tree.children ?? []).filter(
    (child) => child.type !== 'text' || (typeof child.value === 'string' && child.value.trim()),
  );
  if (roots.length !== 1 || roots[0].name !== name) throw new Error('Expected one root component');
  const { blocks } = await partitionManuscript(source, 'mdx');
  if (blocks.length !== 1 || !blocks[0].protected)
    throw new Error('Expected one component, without surrounding document content');
  return source;
}
