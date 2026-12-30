// @vitest-environment jsdom
import { afterEach, expect, it } from 'vite-plus/test';
import { Editor, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { ComponentVersions, bindComponentVersions, collectComponentVersions } from './componentVersions';
import { applyComponentReplacement, captureWritingSelection } from './manuscriptSelection';

const editors: Editor[] = [];
const block = Node.create({
  name: 'evermeOriginal',
  group: 'block',
  atom: true,
  addAttributes: () => ({
    source: { default: '<Note>Original</Note>' },
    format: { default: 'mdx' },
    origin: { default: 0 },
  }),
  renderHTML: () => ['div'],
});
function setup() {
  const editor = new Editor({
    extensions: [StarterKit.configure({ trailingNode: false }), block, ComponentVersions],
    content: {
      type: 'doc',
      content: [
        { type: 'evermeOriginal' },
        { type: 'paragraph', content: [{ type: 'text', text: 'Keep this paragraph.' }] },
      ],
    },
  });
  editors.push(editor);
  return editor;
}
function change(editor: Editor, source: string) {
  editor.commands.setNodeSelection(0);
  const selection = captureWritingSelection(editor.state);
  if (!selection) throw new Error('Missing selected component');
  return applyComponentReplacement(editor, selection, source, 'Change this component');
}
afterEach(() => {
  editors.forEach((e) => e.destroy());
  editors.length = 0;
});
it('keeps all versions through undo, switching back and a new AI branch', () => {
  const editor = setup();
  expect(change(editor, '<Note>Second</Note>')).toBe(true);
  const id = editor.state.doc.firstChild?.attrs.versionId;
  expect(collectComponentVersions(editor)[0]).toMatchObject({
    id,
    active: 2,
    versions: [
      { number: 1, source: '<Note>Original</Note>' },
      { number: 2, source: '<Note>Second</Note>' },
    ],
  });
  editor.commands.undo();
  expect(editor.state.doc.firstChild?.attrs.source).toBe('<Note>Original</Note>');
  expect(collectComponentVersions(editor)[0]).toMatchObject({
    id,
    active: 1,
    versions: [{ number: 1 }, { number: 2 }],
  });
  expect(change(editor, '<Note>Third</Note>')).toBe(true);
  expect(collectComponentVersions(editor)[0]).toMatchObject({
    id,
    active: 3,
    versions: [{ number: 1 }, { number: 2 }, { number: 3 }],
  });
  expect(change(editor, '<Note>Second</Note>')).toBe(true);
  expect(collectComponentVersions(editor)[0]).toMatchObject({ id, active: 2 });
  expect(collectComponentVersions(editor)[0].versions).toHaveLength(3);
  expect(editor.state.doc.lastChild?.textContent).toBe('Keep this paragraph.');
});
it('restores persisted history identity after a normal reload or moving a unique block', () => {
  const editor = setup();
  change(editor, '<Note>Second</Note>');
  const history = collectComponentVersions(editor);
  const nodes = [
    { type: 'paragraph', content: [{ type: 'text', text: 'Inserted before' }] },
    { type: 'evermeOriginal', attrs: { source: '<Note>Second</Note>', format: 'mdx' } },
  ];
  const bound = bindComponentVersions(nodes, history);
  expect(bound[1].attrs?.versionId).toBe(history[0].id);
  const other = setup();
  other.storage.componentVersions.histories = new Map(history.map((h) => [h.id, h]));
  other.commands.setContent({ type: 'doc', content: bound });
  expect(collectComponentVersions(other)[0]).toMatchObject({ id: history[0].id, block_index: 1, active: 2 });
});
it('never merges two identical components and leaves an unknown source unbound', () => {
  const editor = setup();
  change(editor, '<Note>Second</Note>');
  const history = collectComponentVersions(editor);
  const nodes = bindComponentVersions(
    [
      { type: 'evermeOriginal', attrs: { source: '<Note>Second</Note>' } },
      { type: 'evermeOriginal', attrs: { source: '<Note>Second</Note>' } },
      { type: 'evermeOriginal', attrs: { source: '<Note>Unrelated</Note>' } },
    ],
    history,
  );
  expect(nodes[0].attrs?.versionId).toBe(history[0].id);
  expect(nodes[1].attrs?.versionId).toBeUndefined();
  expect(nodes[2].attrs?.versionId).toBeUndefined();
});
it('does not create a version or an undoable edit for identical output', () => {
  const editor = setup();
  const before = editor.getJSON();
  expect(change(editor, '<Note>Original</Note>')).toBe(false);
  expect(collectComponentVersions(editor)).toHaveLength(0);
  expect(editor.getJSON()).toEqual(before);
});

it('allows deleting an AI-modified component and undoing the deletion with its versions intact', () => {
  const editor = setup();
  expect(change(editor, '<Note>Second</Note>')).toBe(true);
  const modified = editor.getJSON();
  const history = collectComponentVersions(editor);
  editor.commands.setNodeSelection(0);
  editor.commands.deleteSelection();
  expect(editor.getText()).toBe('Keep this paragraph.');
  expect(collectComponentVersions(editor)).toEqual([]);
  editor.commands.undo();
  expect(editor.getJSON()).toEqual(modified);
  expect(collectComponentVersions(editor)).toEqual(history);
  editor.commands.redo();
  expect(collectComponentVersions(editor)).toEqual([]);
  expect(editor.getText()).toBe('Keep this paragraph.');
});
