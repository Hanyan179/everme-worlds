import { Extension, type Editor, type JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { ComponentHistory } from '@everme/api-types';

interface ComponentVersionStorage {
  histories: Map<string, ComponentHistory>;
  onSwitching?: (busy: boolean) => void;
}
declare module '@tiptap/core' {
  interface Storage {
    componentVersions: ComponentVersionStorage;
  }
}

export const ComponentVersions = Extension.create({
  name: 'componentVersions',
  addStorage: () => ({ histories: new Map<string, ComponentHistory>() }),
  addGlobalAttributes: () => [
    { types: ['evermeOriginal'], attributes: { versionId: { default: null, rendered: false } } },
  ],
});
export const emptyComponentVersions: ComponentHistory[] = [];

/** Bind by exact source and original position; uniquely matching moved blocks keep their identity. */
export function bindComponentVersions(nodes: JSONContent[], histories: ComponentHistory[]): JSONContent[] {
  const used = new Set<string>();
  return nodes.map((node, index) => {
    if (node.type !== 'evermeOriginal') return node;
    const matches = histories.filter(
      (history) => !used.has(history.id) && history.versions.some((v) => v.source === node.attrs?.source),
    );
    const history = matches.find((h) => h.block_index === index) ?? (matches.length === 1 ? matches[0] : undefined);
    if (!history) return node;
    used.add(history.id);
    return { ...node, attrs: { ...node.attrs, versionId: history.id } };
  });
}

export function componentHistory(editor: Editor, node: ProseMirrorNode): ComponentHistory | undefined {
  const id = node.attrs.versionId as string | null;
  return id ? editor.storage.componentVersions?.histories.get(id) : undefined;
}

/** The ledger stays outside undo history; reverting content must not erase an AI version. */
export function rememberComponentVersion(editor: Editor, from: number, source: string, instruction: string) {
  const store = editor.storage.componentVersions;
  const node = editor.state.doc.nodeAt(from);
  if (!store || !node || node.type.name !== 'evermeOriginal') return;
  const id = (node.attrs.versionId as string | null) ?? crypto.randomUUID();
  const now = new Date().toISOString();
  const history = store.histories.get(id) ?? {
    id,
    block_index: 0,
    active: 1,
    versions: [{ number: 1, source: String(node.attrs.source), created_at: now, instruction: '' }],
  };
  const existing = history.versions.find((v) => v.source === source);
  const number = existing?.number ?? (history.versions.at(-1)?.number ?? 0) + 1;
  store.histories.set(id, {
    ...history,
    active: number,
    versions: existing
      ? history.versions
      : [
          ...history.versions,
          {
            number,
            source,
            created_at: now,
            instruction: instruction.trim().slice(0, 2000),
          },
        ],
  });
  if (!node.attrs.versionId) {
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(from, undefined, { ...node.attrs, versionId: id }).setMeta('addToHistory', false),
    );
  }
}

export function collectComponentVersions(editor: Editor): ComponentHistory[] {
  const histories: ComponentHistory[] = [];
  editor.state.doc.forEach((node, _offset, index) => {
    const history = componentHistory(editor, node);
    const active = history?.versions.find((v) => v.source === node.attrs.source)?.number;
    if (history && active) histories.push({ ...history, block_index: index, active });
  });
  return histories;
}
