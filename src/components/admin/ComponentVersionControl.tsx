import { useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { toast } from './adminToast';
import { useAdminT } from '@/i18n/admin-i18n';
import { validateSelectionComponent } from '@/lib/mdx/mdx-compile';
import { AdminSelect } from './AdminFields';
import { componentHistory } from './componentVersions';
import { applyComponentReplacement, captureWritingSelection, selectionIsCurrent } from './manuscriptSelection';

export function ComponentVersionControl({ node, editor, getPos }: Pick<NodeViewProps, 'node' | 'editor' | 'getPos'>) {
  const { t } = useAdminT();
  const [busy, setBusy] = useState(false);
  const history = componentHistory(editor, node);
  const versions = history?.versions ?? [{ number: 1, source: String(node.attrs.source) }];
  const active = versions.find((v) => v.source === node.attrs.source)?.number ?? 1;
  async function switchVersion(value: string) {
    const target = versions.find((v) => String(v.number) === value);
    const pos = getPos();
    if (!target || typeof pos !== 'number' || busy || !editor.isEditable || target.number === active) return;
    editor.commands.setNodeSelection(pos);
    const captured = captureWritingSelection(editor.state);
    if (!captured) return;
    setBusy(true);
    editor.storage.componentVersions.onSwitching?.(true);
    try {
      const source = await validateSelectionComponent({ data: target.source });
      if (editor.isDestroyed) return;
      if (!selectionIsCurrent(captured, editor.state)) {
        toast.error(t('writing.selectionStale'));
        return;
      }
      applyComponentReplacement(editor, captured, source);
    } catch {
      toast.error(t('writing.selectionInvalidComponent'));
    } finally {
      editor.storage.componentVersions.onSwitching?.(false);
      if (!editor.isDestroyed) setBusy(false);
    }
  }
  return (
    <div className="writing-component-version">
      <AdminSelect
        label={t('writing.componentVersions')}
        size="sm"
        value={String(active)}
        disabled={!editor.isEditable || busy || versions.length === 1}
        options={[...versions].reverse().map((version) => ({
          value: String(version.number),
          label: `${t('writing.componentVersion')} V${version.number}`,
        }))}
        onChange={(value) => void switchVersion(value)}
      />
    </div>
  );
}
