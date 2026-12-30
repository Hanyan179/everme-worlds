// SPDX-License-Identifier: AGPL-3.0-only
// Match the visible article, including words split across inline tags.
// Keep live DOM nodes and event handlers intact; never send text to search.
export function articleMatches(root: HTMLElement, value: string) {
  const term = value.trim();
  const ranges: Range[] = [];
  if (!term) return ranges;
  const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let block: Element | null = null;
  const nodes: { node: Text; at: number }[] = [];
  let text = '';
  const flush = () => {
    pattern.lastIndex = 0;
    let i = 0,
      match: RegExpExecArray | null;
    while ((match = pattern.exec(text))) {
      const end = match.index + match[0].length;
      while (nodes[i + 1] && nodes[i + 1].at <= match.index) i++;
      const range = document.createRange();
      range.setStart(nodes[i].node, match.index - nodes[i].at);
      while (nodes[i + 1] && nodes[i + 1].at < end) i++;
      range.setEnd(nodes[i].node, end - nodes[i].at);
      ranges.push(range);
    }
    nodes.length = 0;
    text = '';
  };
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (
      !el ||
      !n.nodeValue ||
      el.closest(
        'script,style,input,textarea,button,[hidden],[inert],[aria-hidden="true"],.sr-only,.anchor-link,svg,canvas',
      )
    )
      continue;
    if (el.closest('details:not([open])') && !el.closest('summary')) continue;
    const parent = el.closest('p,pre,blockquote,td,th,h1,h2,h3,h4,h5,h6,li,dt,dd,summary,div,section') ?? root;
    if (parent !== block) {
      flush();
      block = parent;
    }
    nodes.push({ node: n as Text, at: text.length });
    text += n.nodeValue;
  }
  flush();
  return ranges;
}
