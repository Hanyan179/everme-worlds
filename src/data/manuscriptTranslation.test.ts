// @vitest-environment node
import { expect, it, vi } from 'vite-plus/test';
import { translateArticle } from './articleChat';
import { generateTranslation } from './manuscriptTranslation';

vi.mock('./articleChat', () => ({ translateArticle: vi.fn() }));
vi.mock('@/components/mdx/mdx-blocks-registry', () => ({ MDX_BLOCKS: { DataTable: true, Interactive: true } }));
vi.mock('@/lib/mdx/mdx-compile', async () => {
  const { compileMdxToHastJson, markdownToHastJson } = await import('@everme/mdx-core');
  return {
    compileMdx: ({ data }: { data: string }) => compileMdxToHastJson(data),
    compileMarkdown: ({ data }: { data: string }) => markdownToHastJson(data),
  };
});

const markdown = '请查看 [文档](/read)。\n\n```js\nconst total = 3;\n```';
const translated = 'Read the [documentation](/read).\n\n```js\nconst total = 3;\n```';
function translate(content: string, out: string, format: string) {
  vi.mocked(translateArticle).mockResolvedValue({ title: 'English', content: out, excerpt: '' });
  return generateTranslation(
    { title: '原稿', content, excerpt: '' },
    'zh-CN',
    'en',
    format,
    new AbortController().signal,
  );
}

it('accepts translated prose and link labels around unchanged code', async () => {
  await expect(translate(markdown, translated, 'markdown')).resolves.toMatchObject({ content: translated });
});

it.each([translated.replace('/read', '/other'), translated.replace('total = 3', 'total = 5')])(
  'rejects changed code or a different link destination',
  async (modified) => {
    await expect(translate(markdown, modified, 'markdown')).rejects.toMatchObject({ code: 'ai_translation_invalid' });
  },
);

it('keeps literal data inside a registered MDX component', async () => {
  const block = '<DataTable title="Table" columns={[{"key":"value","label":"Count"}]} rows={[{"value":12}]} />';
  await expect(translate('原稿\n\n' + block, 'Translated\n\n' + block, 'mdx')).resolves.toBeTruthy();
  await expect(
    translate('原稿\n\n' + block, 'Translated\n\n' + block.replace('12', '21'), 'mdx'),
  ).rejects.toMatchObject({ code: 'ai_translation_invalid' });
});

it('rejects a translation that silently drops a table row', async () => {
  const original = '| 项目 | 数量 |\n| --- | --- |\n| 甲 | 2 |\n| 乙 | 3 |';
  const translated = '| Item | Count |\n| --- | --- |\n| A | 2 |';
  await expect(translate(original, translated, 'markdown')).rejects.toMatchObject({ code: 'ai_translation_invalid' });
});

const interactive = (view: unknown) => '<Interactive view={' + JSON.stringify(view) + '} />';
const chineseView = {
  kind: 'explore',
  title: '方案对比',
  source: '虚构演示 https://example.com/source',
  items: [
    { label: '方案甲', title: '每周 2 篇', body: '合计 80 分钟。', details: [{ label: '篇数', value: '2 篇' }] },
    { label: '方案乙', title: '每周 4 篇', body: '合计 140 分钟。' },
  ],
};
const englishView = {
  kind: 'explore',
  title: 'Compare plans',
  source: 'Fictional demo https://example.com/source',
  items: [
    {
      label: 'Plan A',
      title: '2 pieces weekly',
      body: '80 minutes total.',
      details: [{ label: 'Pieces', value: '2 pieces' }],
    },
    { label: 'Plan B', title: '4 pieces weekly', body: '140 minutes total.' },
  ],
};
it.each(['explore', 'checklist'])('accepts localized %s display text while preserving quantities', async (kind) => {
  await expect(
    translate(interactive({ ...chineseView, kind }), interactive({ ...englishView, kind }), 'mdx'),
  ).resolves.toBeTruthy();
});
it.each([
  { ...englishView, items: englishView.items.slice(0, 1) },
  { ...englishView, items: [...englishView.items].reverse() },
  { ...englishView, items: [{ ...englishView.items[0], body: '90 minutes total.' }, englishView.items[1]] },
  { ...englishView, source: 'Fictional demo https://example.com/changed' },
  { ...englishView, kind: 'checklist' },
])('rejects changed interactive data, links, order and kind', async (changed) => {
  await expect(translate(interactive(chineseView), interactive(changed), 'mdx')).rejects.toMatchObject({
    code: 'ai_translation_invalid',
  });
});
const calculator = {
  kind: 'calculator',
  title: '每周时间',
  inputs: [{ id: 'pieces', label: '篇数', min: 1, max: 10, step: 1, initial: 3, unit: '篇' }],
  outputs: [{ label: '总时间', unit: '分钟', base: 20, terms: [{ input: 'pieces', factor: 30 }] }],
};
const translatedCalculator = {
  ...calculator,
  title: 'Weekly time',
  inputs: [{ ...calculator.inputs[0], label: 'Pieces', unit: 'pieces' }],
  outputs: [{ ...calculator.outputs[0], label: 'Total time', unit: 'minutes' }],
};
it('localizes calculator labels and units without changing its formula', async () => {
  await expect(translate(interactive(calculator), interactive(translatedCalculator), 'mdx')).resolves.toBeTruthy();
});
it.each([
  { ...translatedCalculator, inputs: [{ ...translatedCalculator.inputs[0], initial: 4 }] },
  { ...translatedCalculator, outputs: [{ ...translatedCalculator.outputs[0], base: 30 }] },
  {
    ...translatedCalculator,
    outputs: [{ ...translatedCalculator.outputs[0], terms: [{ input: 'pieces', factor: 40 }] }],
  },
  {
    ...translatedCalculator,
    inputs: [{ ...translatedCalculator.inputs[0], id: 'count' }],
    outputs: [{ ...translatedCalculator.outputs[0], terms: [{ input: 'count', factor: 30 }] }],
  },
])('rejects modified calculator behavior', async (changed) => {
  await expect(translate(interactive(calculator), interactive(changed), 'mdx')).rejects.toMatchObject({
    code: 'ai_translation_invalid',
  });
});
it('compares literal component values independently of JSON whitespace and key order', async () => {
  const compact = '<DataTable title="Table" columns={[{"key":"value","label":"Count"}]} rows={[{"value":12}]} />';
  const spaced = `<DataTable rows={[{ value: 12 }]} columns={[{ label: 'Count', key: 'value' }]} title={'Table'} />`;
  await expect(translate(compact, spaced, 'mdx')).resolves.toBeTruthy();
});

it('rejects a translated display quantity that loses its negative sign', async () => {
  const original = {
    ...chineseView,
    items: [{ ...chineseView.items[0], body: '变化 −20 分钟' }, chineseView.items[1]],
  };
  const correct = {
    ...englishView,
    items: [{ ...englishView.items[0], body: 'Change: - 20 minutes' }, englishView.items[1]],
  };
  await expect(translate(interactive(original), interactive(correct), 'mdx')).resolves.toBeTruthy();
  const wrong = { ...correct, items: [{ ...correct.items[0], body: 'Change: 20 minutes' }, correct.items[1]] };
  await expect(translate(interactive(original), interactive(wrong), 'mdx')).rejects.toMatchObject({
    code: 'ai_translation_invalid',
  });
});
