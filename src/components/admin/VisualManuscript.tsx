import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { useEffect, useRef, useState } from 'react';
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from '@tiptap/react';
import { Extension, Node, type Editor, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import {
  Type,
  Plus,
  Bold,
  Italic,
  Heading2,
  List,
  TextQuote,
  ImagePlus,
  Table2,
  Code,
  Undo2,
  Link as LinkIcon,
  Sparkles,
} from 'lucide-react';
import { AdminButton, AdminInput } from './AdminGlass';
import type { ComponentHistory } from '@everme/api-types';
import { toast } from './adminToast';
import { useAdminT } from '@/i18n/admin-i18n';
import { manuscriptBlocks } from '@/lib/mdx/mdx-compile';
import { uploadManuscriptImage } from '@/data/manuscriptImages';
import { PostPreview } from './PostPreview';
import { ManuscriptImage } from './ManuscriptImage';
import { WritingMenu } from './WritingMenu';
import PostLinkModal from './PostLinkModal';
import PhotoSelectorModal from './PhotoSelectorModal';
import { SelectionWriting } from './SelectionWriting';
import { isWritingComponent, selectionCustomMeta } from './manuscriptSelection';
import {
  ComponentVersions,
  bindComponentVersions,
  collectComponentVersions,
  componentHistory,
  emptyComponentVersions,
} from './componentVersions';
import { ComponentVersionControl } from './ComponentVersionControl';

function OriginalBlock({ node, editor, getPos, selected }: NodeViewProps) {
  const attrs = node.attrs as { source: string; format: string };
  const { t } = useAdminT();
  return (
    <NodeViewWrapper
      className="writing-original"
      contentEditable={false}
      data-selected={selected || undefined}
      data-versioned={(componentHistory(editor, node)?.versions.length ?? 0) > 1 || undefined}
    >
      {editor.isEditable && isWritingComponent(node) && (
        <div className="writing-original-actions">
          <ComponentVersionControl node={node} editor={editor} getPos={getPos} />
          <AdminButton
            size="sm"
            variant="secondary"
            icon={<Sparkles size={14} />}
            onClick={() => {
              const position = getPos();
              if (typeof position === 'number')
                editor.chain().focus().setNodeSelection(position).setMeta(selectionCustomMeta, true).run();
            }}
          >
            {t('writing.selectionEditComponent')}
          </AdminButton>
        </div>
      )}
      <PostPreview content={attrs.source} format={attrs.format} />
    </NodeViewWrapper>
  );
}
function ImageView({ node }: NodeViewProps) {
  const attrs = node.attrs as { src: string; alt?: string; title?: string };
  return (
    <NodeViewWrapper as="span" className="writing-image" contentEditable={false}>
      <ManuscriptImage editing {...attrs} />
    </NodeViewWrapper>
  );
}
const originalBlock = Node.create({
  name: 'evermeOriginal',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes: () => ({ source: { default: '' }, format: { default: 'markdown' } }),
  renderHTML: () => ['div', { 'data-everme-original': '' }],
  addNodeView: () => ReactNodeViewRenderer(OriginalBlock),
});
const sourceIndex = Extension.create({
  name: 'manuscriptOrigin',
  addGlobalAttributes: () => [
    {
      types: [
        'paragraph',
        'heading',
        'bulletList',
        'orderedList',
        'blockquote',
        'codeBlock',
        'horizontalRule',
        'table',
        'evermeOriginal',
      ],
      attributes: { origin: { default: null, rendered: false, keepOnSplit: false } },
    },
  ],
});
const extensions = [
  StarterKit.configure({ link: { openOnClick: false }, underline: false, trailingNode: false }),
  Image.extend({ addNodeView: () => ReactNodeViewRenderer(ImageView, { as: 'span' }) }).configure({ inline: true }),
  TableKit,
  Markdown,
  originalBlock,
  sourceIndex,
  ComponentVersions,
];

interface Original {
  raw: string;
  gap: string;
  json: string;
}
function serialize(editor: Editor, originals: Original[], suffix: string) {
  const markdown = editor.markdown;
  if (!markdown) throw new Error('Markdown editor was not initialized');
  let previous = -2;
  const blocks = editor.getJSON().content;
  return (
    blocks
      .map((node, i) => {
        const id = node.attrs?.origin as number | null | undefined;
        const orig = typeof id === 'number' ? originals[id] : undefined;
        const gap = orig && (i === 0 ? id === 0 : id === previous + 1) ? orig.gap : i === 0 ? '' : '\n\n';
        previous = typeof id === 'number' ? id : -2;
        const raw =
          orig?.json === JSON.stringify(node)
            ? orig.raw
            : node.type === 'evermeOriginal'
              ? String(node.attrs?.source ?? '')
              : markdown.serialize({ type: 'doc', content: [node] });
        return gap + raw;
      })
      .join('') + suffix
  );
}

export default function VisualManuscript({
  value = '',
  format = 'markdown',
  onChange,
  canUpload = true,
  readOnly = false,
  onUploading,
  language = 'zh-CN',
  componentVersions = emptyComponentVersions,
}: {
  value?: string;
  format?: string;
  onChange: (v: string, versions: ComponentHistory[]) => void;
  componentVersions?: ComponentHistory[];
  canUpload?: boolean;
  readOnly?: boolean;
  onUploading?: (busy: boolean) => void;
  language?: string;
}) {
  const { t } = useAdminT();
  const linkRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const originalRef = useRef<Original[]>([]);
  const suffixRef = useRef('');
  const currentRef = useRef<{ value: string; format: string; versions: string } | null>(null);
  const versionRef = useRef(0);
  const writeRef = useRef(onChange);
  const readOnlyRef = useRef(readOnly);
  const [uploading, setUploading] = useState(false);
  const uploadsRef = useRef(0);
  const switchesRef = useRef(0);
  useEffect(() => () => onUploading?.(false), [onUploading]);
  const [choosingLink, setChoosingLink] = useState(false);
  const [choosingImage, setChoosingImage] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    writeRef.current = onChange;
  }, [onChange]);
  const insertImageRef = useRef<(file: File, pos?: number) => void>(() => undefined);
  const linkOpen = url !== null;
  useEffect(() => {
    if (linkOpen) linkRef.current?.focus();
  }, [linkOpen]);
  const label = t('writing.body');
  const editor = useEditor({
    extensions,
    immediatelyRender: false,
    editable: false,
    editorProps: {
      attributes: { class: 'writing-prose', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label },
      handleKeyDown: (view, event) => {
        // Chrome can report selectionchange a frame after an arrow key. Do not replace the preceding selection on Enter.
        if (event.key !== 'Enter' || event.isComposing || view.composing || view.state.selection.empty) return false;
        const caret = view.dom.ownerDocument.getSelection();
        if (caret?.isCollapsed && caret.anchorNode && view.dom.contains(caret.anchorNode)) {
          const at = view.posAtDOM(caret.anchorNode, caret.anchorOffset);
          view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at))));
        }
        return false;
      },
      handlePaste: (_view, event) => {
        const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
        if (!file || !canUpload) return false;
        insertImageRef.current(file);
        return true;
      },
      handleDrop: (view, event) => {
        const file = Array.from(event.dataTransfer?.files ?? []).find((f) => f.type.startsWith('image/'));
        if (!file || !canUpload) return false;
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        insertImageRef.current(file, pos);
        return true;
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (!currentRef.current || !ed.isEditable) return;
      const next = serialize(ed, originalRef.current, suffixRef.current);
      const versions = collectComponentVersions(ed);
      currentRef.current = { ...currentRef.current, value: next, versions: JSON.stringify(versions) };
      writeRef.current(next, versions);
    },
  });
  useEffect(() => {
    if (!editor) return;
    editor.storage.componentVersions.onSwitching = (busy) => {
      switchesRef.current = Math.max(0, switchesRef.current + (busy ? 1 : -1));
      onUploading?.(uploadsRef.current > 0 || switchesRef.current > 0);
    };
    return () => {
      editor.storage.componentVersions.onSwitching = undefined;
    };
  }, [editor, onUploading]);
  useEffect(() => {
    readOnlyRef.current = readOnly;
    if (editor && !editor.isDestroyed) {
      editor.setEditable(ready && !readOnly, false);
      editor.view.dom.setAttribute('aria-readonly', String(readOnly));
    }
  }, [editor, readOnly, ready]);
  useEffect(() => {
    const versionSnapshot = JSON.stringify(componentVersions);
    if (
      !editor ||
      (currentRef.current?.value === value &&
        currentRef.current.format === format &&
        currentRef.current.versions === versionSnapshot)
    )
      return;
    let active = true;
    versionRef.current++;
    editor.setEditable(false, false);
    // The server re-parses only external changes. Lock the toolbar until the matching document is ready.
    // eslint-disable-next-line @eslint-react/set-state-in-effect, react/set-state-in-effect
    setReady(false);
    const load = async () => {
      const parts = value ? await manuscriptBlocks({ data: { source: value, format } }) : { blocks: [], suffix: '' };
      if (!active || editor.isDestroyed) return;
      const originals: Original[] = [];
      const parsedNodes: JSONContent[] = parts.blocks.map((block, i) => {
        const parsed = block.protected ? null : editor.markdown?.parse(block.raw).content;
        const node =
          parsed?.length === 1 ? parsed[0] : { type: 'evermeOriginal', attrs: { source: block.raw, format } };
        node.attrs = { ...node.attrs, origin: i };
        originals.push({ raw: block.raw, gap: block.gap, json: '' });
        return node;
      });
      const nodes = bindComponentVersions(parsedNodes, componentVersions);
      editor.storage.componentVersions.histories = new Map(componentVersions.map((history) => [history.id, history]));
      editor.commands.setContent(
        { type: 'doc', content: nodes.length ? nodes : [{ type: 'paragraph' }] },
        { emitUpdate: false },
      );
      editor.getJSON().content.forEach((node, i) => {
        if (originals[i]) originals[i].json = JSON.stringify(node);
      });
      originalRef.current = originals;
      suffixRef.current = parts.suffix;
      currentRef.current = { value, format, versions: versionSnapshot };
      editor.setEditable(!readOnlyRef.current, false);
      setReady(true);
    };
    void load().catch(() => {
      if (active) toast.error(t('writing.loadFailed'));
    });
    return () => {
      active = false;
    };
  }, [editor, value, format, componentVersions, t]);
  useEffect(() => {
    if (!editor) return;
    insertImageRef.current = (file, pos) => {
      if (!editor.isEditable) return;
      if (file.size > 8 * 1024 * 1024) {
        toast.error(t('writing.imageSize'));
        return;
      }
      const version = versionRef.current;
      if (pos !== undefined) editor.commands.setTextSelection(pos);
      let bookmark = editor.state.selection.getBookmark();
      const map = ({ transaction }: { transaction: Transaction }) => {
        bookmark = bookmark.map(transaction.mapping);
      };
      editor.on('transaction', map);
      uploadsRef.current++;
      setUploading(true);
      onUploading?.(true);
      void uploadManuscriptImage(file)
        .then((src) => {
          if (editor.isDestroyed || !editor.isEditable || versionRef.current !== version) return;
          const selection = bookmark.resolve(editor.state.doc);
          editor
            .chain()
            .focus()
            .setTextSelection({ from: selection.from, to: selection.to })
            .setImage({ src, alt: file.name.replace(/\.[^.]+$/, '') })
            .run();
        })
        .catch(() => {
          if (!editor.isDestroyed) toast.error(t('writing.imageFailed'));
        })
        .finally(() => {
          editor.off('transaction', map);
          uploadsRef.current--;
          if (!editor.isDestroyed && uploadsRef.current === 0) {
            setUploading(false);
            onUploading?.(switchesRef.current > 0);
          }
        });
    };
  }, [editor, t, onUploading]);
  const action = (key: string, icon: typeof Bold, run: () => unknown) => ({
    label: t('writing.' + key),
    icon,
    run: () => {
      run();
    },
  });
  return (
    <div className="writing-visual">
      {choosingLink && (
        <PostLinkModal
          isOpen
          onClose={() => setChoosingLink(false)}
          onSelect={({ url: href, title }) => {
            if (editor?.isEditable) {
              if (editor.state.selection.empty)
                editor
                  .chain()
                  .focus()
                  .insertContent({ type: 'text', text: title, marks: [{ type: 'link', attrs: { href } }] })
                  .run();
              else editor.chain().focus().setLink({ href }).run();
            }
            setChoosingLink(false);
          }}
        />
      )}
      {choosingImage && (
        <PhotoSelectorModal
          isOpen
          onClose={() => setChoosingImage(false)}
          onSelect={(photo) => {
            if (editor?.isEditable)
              editor
                .chain()
                .focus()
                .setImage({ src: photo.url, alt: photo.caption || photo.document_title })
                .run();
            setChoosingImage(false);
          }}
        />
      )}
      <div className="writing-tools">
        <WritingMenu
          focusAction
          icon={Type}
          label={t('writing.format')}
          disabled={!ready || readOnly}
          items={
            editor
              ? [
                  action('heading', Heading2, () => editor.chain().focus().toggleHeading({ level: 2 }).run()),
                  action('bold', Bold, () => editor.chain().focus().toggleBold().run()),
                  action('italic', Italic, () => editor.chain().focus().toggleItalic().run()),
                  action('list', List, () => editor.chain().focus().toggleBulletList().run()),
                  action('quote', TextQuote, () => editor.chain().focus().toggleBlockquote().run()),
                  action('undo', Undo2, () => editor.chain().focus().undo().run()),
                ]
              : []
          }
        />
        <WritingMenu
          focusAction
          icon={Plus}
          label={t('writing.insert')}
          disabled={!ready || readOnly}
          items={
            editor
              ? [
                  ...(canUpload
                    ? [
                        action('image', ImagePlus, () => fileRef.current?.click()),
                        { label: t('monaco.toolbar.nas'), icon: ImagePlus, run: () => setChoosingImage(true) },
                      ]
                    : []),
                  { label: t('resources.choose'), icon: LinkIcon, run: () => setChoosingLink(true) },
                  action('link', LinkIcon, () => setUrl('')),
                  action('table', Table2, () =>
                    editor.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run(),
                  ),
                  action('codeBlock', Code, () => editor.chain().focus().toggleCodeBlock().run()),
                ]
              : []
          }
        />
        {uploading && <output>{t('writing.uploading')}</output>}
        {editor && <SelectionWriting editor={editor} language={language} disabled={!ready || readOnly} />}
        {url !== null && (
          <AdminInput
            ref={linkRef}
            aria-label={t('writing.linkAddress')}
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onBlur={() => setUrl(null)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setUrl(null);
                editor?.commands.focus();
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                const href = url.trim();
                if (!/^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(href)) return;
                if (editor?.state.selection.empty)
                  editor
                    .chain()
                    .focus()
                    .insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] })
                    .run();
                else editor?.chain().focus().setLink({ href }).run();
                setUrl(null);
              }
            }}
          />
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          accept="image/png,image/jpeg,image/webp,image/gif"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) insertImageRef.current(f);
            e.target.value = '';
          }}
        />
      </div>
      <EditorContent editor={editor} aria-busy={!ready} />
    </div>
  );
}
