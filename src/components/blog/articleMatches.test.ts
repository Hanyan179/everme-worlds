// @vitest-environment jsdom
import { expect, it } from 'vite-plus/test';
import { articleMatches } from './articleMatches';

function sample() {
  const root = document.createElement('article');
  root.innerHTML = `
    <p>前言 <strong>API</strong> 文<em>档</em>与 api 文档。a[0] + 1 🌓</p>
    <p>跨</p><p>段</p>
    <section hidden>读者不可见</section><span inert>读者不可见</span>
    <button>查找控件</button><textarea>查找控件</textarea>
    <details><summary>查看详情</summary><p>读者不可见</p></details>
    <p aria-hidden="true">读者不可见</p>`;
  return root;
}
it('finds literal matches across marks without replacing the original nodes', () => {
  const root = sample();
  const strong = root.querySelector('strong');
  expect(articleMatches(root, ' API 文档 ').map((range) => range.toString())).toEqual(['API 文档', 'api 文档']);
  expect(articleMatches(root, '[0] + 1 🌓').at(0)?.toString()).toBe('[0] + 1 🌓');
  expect(articleMatches(root, '跨段')).toHaveLength(0);
  expect(articleMatches(root, '  ')).toHaveLength(0);
  expect(root.querySelector('strong')).toBe(strong);
});
it('keeps form controls and closed or hidden text out of the reading results', () => {
  const root = sample();
  expect(articleMatches(root, '读者不可见')).toHaveLength(0);
  expect(articleMatches(root, '查找控件')).toHaveLength(0);
  expect(articleMatches(root, '查看详情')).toHaveLength(1);
  root.querySelector('details')?.setAttribute('open', '');
  expect(articleMatches(root, '读者不可见')).toHaveLength(1);
});
