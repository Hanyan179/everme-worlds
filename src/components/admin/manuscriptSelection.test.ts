// @vitest-environment jsdom
import { afterEach, expect, it } from 'vite-plus/test';
import { Editor, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import {
  captureWritingSelection,
  selectionRequest,
  applySelectionReplacement,
  applyComponentReplacement,
  restoreSelectionReplacement,
  parseTextReplacement,
} from './manuscriptSelection';

const editors: Editor[] = [];
function document(content = '<p>Before selected words after.</p><p>Untouched paragraph.</p>') {
  const editor = new Editor({ extensions: [StarterKit.configure({ trailingNode: false })], content });
  editors.push(editor);
  editor.commands.setTextSelection({ from: 8, to: 22 });
  return editor;
}
function selected(editor: Editor) {
  const selection = captureWritingSelection(editor.state);
  if (!selection) throw new Error('Expected a text selection in test document');
  return selection;
}
afterEach(() => {
  editors.forEach((editor) => editor.destroy());
  editors.length = 0;
});

it('captures a heading and both paragraphs as three blocks and requests all three', () => {
  const editor = document('<h2>Budget</h2><p>A takes 80 minutes.</p><p>B takes 140 minutes.</p>');
  editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
  const selection = selected(editor);
  expect(selection.blockType).toBe('multi_block');
  expect(selection.blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'paragraph']);
  const input = JSON.parse(selectionRequest(selection, 'Expand all selected content', 'en').article?.content ?? '{}');
  expect(input.replacement_target.blocks).toEqual([
    { id: 0, type: 'heading', text: 'Budget' },
    { id: 1, type: 'paragraph', text: 'A takes 80 minutes.' },
    { id: 2, type: 'paragraph', text: 'B takes 140 minutes.' },
  ]);
  expect(selectionRequest(selection, 'Expand all selected content', 'en').messages[0].content).toContain('"id":2');
});

it('rewrites Markdown headings, paragraphs and list text while retaining their block structure', () => {
  const editor = new Editor({
    extensions: [StarterKit.configure({ trailingNode: false }), Markdown],
    content: '## Budget\n\nPlan A takes 80 minutes.\n\n- Plan B takes 140 minutes.',
    contentType: 'markdown',
  });
  editors.push(editor);
  editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 3 });
  const snapshot = selected(editor);
  const before = editor.getJSON();
  expect(snapshot.blocks.map((block) => block.type)).toEqual(['heading', 'paragraph', 'paragraph']);
  expect(
    applySelectionReplacement(editor, snapshot, ['Weekly budget', 'A needs 80 minutes.', 'B needs 140 minutes.']),
  ).toBe(true);
  expect(editor.getMarkdown()).toBe('## Weekly budget\n\nA needs 80 minutes.\n\n- B needs 140 minutes.');
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
});

it('rewrites text across UI components without changing or sending their source', () => {
  const originalBlock = Node.create({
    name: 'evermeOriginal',
    group: 'block',
    atom: true,
    addAttributes: () => ({ source: { default: '' }, format: { default: 'mdx' }, origin: { default: 8 } }),
    renderHTML: () => ['div'],
  });
  const editor = new Editor({
    extensions: [StarterKit.configure({ trailingNode: false }), originalBlock],
    content: {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Old heading' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Before UI.' }] },
        {
          type: 'evermeOriginal',
          attrs: { source: '<Note>Preserve component-only phrase</Note>', format: 'mdx', origin: 8 },
        },
        { type: 'paragraph', content: [{ type: 'text', text: 'After UI.' }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Outside selection.' }] },
      ],
    },
  });
  editors.push(editor);
  const end = [0, 1, 2, 3].reduce((sum, index) => sum + editor.state.doc.child(index).nodeSize, 0) - 1;
  editor.commands.setTextSelection({ from: 1, to: end });
  const snapshot = selected(editor);
  const before = editor.getJSON();
  expect(snapshot.preservedComponents).toBe(1);
  expect(snapshot.blocks.map((block) => block.text)).toEqual(['Old heading', 'Before UI.', 'After UI.']);
  expect(JSON.stringify(selectionRequest(snapshot, 'Rewrite the text', 'en'))).not.toContain('component-only phrase');
  expect(applySelectionReplacement(editor, snapshot, ['New heading', 'New before.', 'New after.'])).toBe(true);
  expect(editor.getJSON().content?.[2]).toEqual(before.content?.[2]);
  expect(editor.getJSON().content?.[4]).toEqual(before.content?.[4]);
  const after = editor.getJSON();
  // Manual deletion remains a separate undo step after an accepted AI change.
  const start = [0, 1, 2].reduce((sum, index) => sum + editor.state.doc.child(index).nodeSize, 0);
  editor.commands.deleteRange({ from: start, to: start + editor.state.doc.child(3).nodeSize });
  expect(editor.getText()).not.toContain('New after.');
  expect(restoreSelectionReplacement(editor, editor.schema.nodeFromJSON(after))).toBe(false);
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(after);
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
});

it('preserves partial boundaries and unselected inline marks across blocks', () => {
  const editor = document('<h2>Keep Old heading</h2><p>Old paragraph <strong>tail</strong></p><p>Outside.</p>');
  editor.commands.setTextSelection({ from: 6, to: editor.state.doc.child(0).nodeSize + 1 + 'Old paragraph'.length });
  const before = editor.getJSON();
  const snapshot = selected(editor);
  expect(snapshot.blocks.map((b) => b.text)).toEqual(['Old heading', 'Old paragraph']);
  expect(applySelectionReplacement(editor, snapshot, ['New heading', 'New paragraph'])).toBe(true);
  expect(editor.getHTML()).toBe('<h2>Keep New heading</h2><p>New paragraph <strong>tail</strong></p><p>Outside.</p>');
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
});

it('keeps list and quote containers while replacing their selected text', () => {
  const editor = document(
    '<h2>Title</h2><ul><li><p>One</p></li><li><p>Two</p></li></ul><blockquote><p>Quote</p></blockquote>',
  );
  let end = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText) end = pos + node.nodeSize;
  });
  editor.commands.setTextSelection({ from: 1, to: end });
  const before = editor.getJSON();
  expect(applySelectionReplacement(editor, selected(editor), ['New title', 'New one', 'New two', 'New quote'])).toBe(
    true,
  );
  expect(editor.getHTML()).toBe(
    '<h2>New title</h2><ul><li><p>New one</p></li><li><p>New two</p></li></ul><blockquote><p>New quote</p></blockquote>',
  );
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
});

it.each([
  'Only a heading',
  '{"blocks":[{"id":0,"text":"Only a heading"}]}',
  '{"blocks":[{"id":0,"text":"Heading"},{"id":0,"text":"Duplicated id"}]}',
  '{"blocks":[{"id":1,"text":"Reordered"},{"id":0,"text":"Heading"}]}',
  '{"blocks":[{"id":0,"text":"Heading"},{"id":1,"text":""}]}',
])('rejects an incomplete or ambiguous multi-block reply: %s', (output) => {
  const editor = document('<h2>Heading</h2><p>Body must survive.</p>');
  editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 });
  const before = editor.getJSON();
  expect(() => parseTextReplacement(selected(editor), output)).toThrow();
  expect(applySelectionReplacement(editor, selected(editor), 'Only a heading')).toBe(false);
  expect(editor.getJSON()).toEqual(before);
});

it('separates the replacement target from nearby read-only context, preserving the target language', () => {
  const editor = document();
  const selection = selected(editor);
  expect(selection.text).toBe('selected words');
  const request = selectionRequest(selection, 'shorten', 'ja');
  expect(request.article?.language).toBe('ja');
  const reference = JSON.parse(request.article?.content ?? '{}');
  expect(reference.replacement_target).toEqual({ kind: 'text', block_type: 'paragraph', content: 'selected words' });
  expect(reference.reference_only).toEqual({
    heading: '',
    before: 'Before ',
    after: ' after.\n\nUntouched paragraph.',
  });
  expect(request.purpose).toBe('basic');
});

it('bounds context to the current section and adjacent blocks, never the whole manuscript', () => {
  const editor = document(
    '<p>Distant secret</p><h2>Time budget</h2><p>' +
      'a'.repeat(3000) +
      '</p><p>It takes 90 minutes.</p><p>' +
      'b'.repeat(3000) +
      '</p><p>Far away</p>',
  );
  let target = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === 'It takes 90 minutes.') target = pos;
  });
  editor.commands.setTextSelection({ from: target, to: target + 19 });
  const snapshot = selected(editor);
  expect(snapshot.context.heading).toBe('Time budget');
  expect(snapshot.context.before.length).toBe(1200);
  expect(snapshot.context.after.length).toBe(1200);
  expect(JSON.stringify(selectionRequest(snapshot, 'expand', 'en'))).not.toMatch(/Distant secret|Far away/);
});

it('identifies headings and uses the user-edited instruction', () => {
  const editor = document('<h2>Readers first</h2><p>Our audience wants the comparison.</p><h2>Other section</h2>');
  editor.commands.setTextSelection({ from: 1, to: 14 });
  const request = selectionRequest(selected(editor), 'Make this more concrete.', 'en');
  expect(JSON.parse(request.article?.content ?? '{}').replacement_target.block_type).toBe('heading');
  expect(request.messages[0].content).toContain('Make this more concrete.');
  expect(JSON.stringify(request)).not.toContain('Other section');
});

it('replaces the captured component only, preserves its source identity and can undo once', () => {
  const originalBlock = Node.create({
    name: 'evermeOriginal',
    group: 'block',
    atom: true,
    selectable: true,
    addAttributes: () => ({ source: { default: '' }, format: { default: 'mdx' }, origin: { default: null } }),
    renderHTML: () => ['div'],
  });
  const editor = new Editor({
    extensions: [StarterKit, originalBlock],
    content: {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Before.' }] },
        { type: 'evermeOriginal', attrs: { source: '<Note>Old</Note>', format: 'mdx', origin: 7 } },
        { type: 'paragraph', content: [{ type: 'text', text: 'After.' }] },
      ],
    },
  });
  editors.push(editor);
  editor.commands.setNodeSelection(editor.state.doc.child(0).nodeSize);
  const snapshot = selected(editor);
  expect(snapshot.kind).toBe('component');
  expect(snapshot.context).toEqual({ heading: '', before: 'Before.', after: 'After.' });
  const before = editor.getJSON();
  // Moving the cursor without editing must not change the replacement target.
  editor.commands.setTextSelection(2);
  expect(applyComponentReplacement(editor, snapshot, '<Note>New</Note>')).toBe(true);
  expect(editor.getJSON().content?.[1].attrs).toEqual({ source: '<Note>New</Note>', format: 'mdx', origin: 7 });
  expect(editor.getText()).toContain('Before.');
  expect(editor.getText()).toContain('After.');
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
  editor.commands.insertContentAt(1, 'changed');
  expect(applyComponentReplacement(editor, snapshot, '<Note>Rejected</Note>')).toBe(false);
});
it('replaces only the selection and undo restores the exact document in one step', () => {
  const editor = document();
  const before = editor.getJSON();
  expect(applySelectionReplacement(editor, selected(editor), 'replacement')).toBe(true);
  expect(editor.getText()).toBe('Before replacement after.\n\nUntouched paragraph.');
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
});
it('rejects an old suggestion after manual edits even outside the selection', () => {
  const editor = document();
  const selection = selected(editor);
  editor.commands.insertContentAt(1, 'New ');
  const changed = editor.getJSON();
  expect(applySelectionReplacement(editor, selection, 'replacement')).toBe(false);
  expect(editor.getJSON()).toEqual(changed);
});
it('treats model HTML as literal text and preserves multiline output', () => {
  const editor = document();
  applySelectionReplacement(editor, selected(editor), '<img src=x>\nsecond line');
  expect(editor.getHTML()).toContain('&lt;img src=x&gt;');
  expect(editor.getHTML()).toContain('<br>second line');
  expect(editor.getHTML()).not.toContain('<img');
});
it('does not enable rewriting code or empty selections', () => {
  const editor = document('<pre><code>const protectedCode = true;</code></pre>');
  expect(captureWritingSelection(editor.state)).toBeNull();
  editor.commands.setTextSelection(2);
  expect(captureWritingSelection(editor.state)).toBeNull();
});
it('preserves the preceding paragraph when native selection begins at its closing boundary', () => {
  const editor = document('<p>Keep first.</p><p>Rewrite second.</p>');
  const before = editor.getJSON();
  const first = editor.state.doc.child(0);
  const second = editor.state.doc.child(1);
  editor.commands.setTextSelection({ from: first.nodeSize - 1, to: first.nodeSize + second.nodeSize - 1 });
  expect(editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, '\n')).toBe(
    '\nRewrite second.',
  );
  const selection = selected(editor);
  expect(selection.text).toBe('Rewrite second.');
  applySelectionReplacement(editor, selection, 'Shorter.');
  expect(editor.getHTML()).toBe('<p>Keep first.</p><p>Shorter.</p>');
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(before);
});
it('also preserves the following paragraph when selection includes its opening boundary', () => {
  const editor = document('<p>Keep first.</p><p>Rewrite second.</p><p>Keep third.</p>');
  const first = editor.state.doc.child(0);
  const second = editor.state.doc.child(1);
  editor.commands.setTextSelection({ from: first.nodeSize - 1, to: first.nodeSize + second.nodeSize + 1 });
  applySelectionReplacement(editor, selected(editor), 'Shorter.');
  expect(editor.getHTML()).toBe('<p>Keep first.</p><p>Shorter.</p><p>Keep third.</p>');
});

it('restores only the AI replacement and refuses to undo later manual changes', () => {
  const editor = document();
  const before = editor.getJSON();
  applySelectionReplacement(editor, selected(editor), 'Replacement');
  const applied = editor.state.doc;
  editor.commands.insertContent('!');
  expect(restoreSelectionReplacement(editor, applied)).toBe(false);
  editor.commands.undo();
  expect(editor.state.doc.eq(applied)).toBe(true);
  expect(restoreSelectionReplacement(editor, applied)).toBe(true);
  expect(editor.getJSON()).toEqual(before);
});
