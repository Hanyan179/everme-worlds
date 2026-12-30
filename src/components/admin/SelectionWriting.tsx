import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { BubbleMenu, type BubbleMenuProps } from '@tiptap/react/menus';
import { Expand, Shrink, PencilLine, Sparkles, Undo2 } from 'lucide-react';
import { AdminButton } from './AdminGlass';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useAdminT } from '@/i18n/admin-i18n';
import { sendArticleChat } from '@/data/articleChat';
import { validateSelectionComponent } from '@/lib/mdx/mdx-compile';
import {
  applyComponentReplacement,
  applySelectionReplacement,
  captureWritingSelection,
  IncompleteTextReplacement,
  parseTextReplacement,
  restoreSelectionReplacement,
  selectionIsCurrent,
  selectionRequest,
  selectionCustomMeta,
  type WritingSelection,
} from './manuscriptSelection';
import { TextChangePreview } from './TextChangePreview';
import './SelectionWriting.css';

const menuKey = 'everme-selection-actions';
interface AppliedReplacement {
  doc: ProseMirrorNode;
  from: number;
  to: number;
}
interface TextReview {
  selection: WritingSelection;
  replacement: string[];
  phase: 'preview' | 'accepted' | 'restored';
  after?: AppliedReplacement;
}
export function SelectionWriting({
  editor,
  language,
  disabled,
}: {
  editor: Editor;
  language: string;
  disabled: boolean;
}) {
  const { t } = useAdminT();
  const [selection, setSelection] = useState<WritingSelection | null>(null);
  const [target, setTarget] = useState<WritingSelection | null>(null);
  const [applied, setApplied] = useState<AppliedReplacement | null>(null);
  const [review, setReview] = useState<TextReview | null>(null);
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const instructionRef = useRef<HTMLTextAreaElement>(null);
  const reviewActionRef = useRef<HTMLButtonElement>(null);
  const dismissedRef = useRef<WritingSelection | null>(null);
  const targetRef = useRef(target);
  const appliedRef = useRef(applied);
  const reviewRef = useRef(review);
  const applyingRef = useRef(false);
  const disabledRef = useRef(disabled);
  targetRef.current = target;
  appliedRef.current = applied;
  reviewRef.current = review;
  disabledRef.current = disabled;

  useEffect(() => {
    const update = ({ transaction }: { transaction: Transaction }) => {
      const next = captureWritingSelection(editor.state);
      setSelection((previous) =>
        previous?.from === next?.from && previous?.to === next?.to && previous?.doc === next?.doc ? previous : next,
      );
      if (
        dismissedRef.current?.from !== next?.from ||
        dismissedRef.current?.to !== next?.to ||
        dismissedRef.current?.doc !== next?.doc
      )
        dismissedRef.current = null;
      if (applyingRef.current) return;
      const textReview = reviewRef.current;
      if (textReview) {
        const atOriginal = textReview.selection.doc.eq(editor.state.doc);
        const atResult = textReview.after?.doc.eq(editor.state.doc);
        const phase = atOriginal
          ? textReview.after
            ? 'restored'
            : 'preview'
          : atResult
            ? 'accepted'
            : textReview.phase;
        setStale(!atOriginal && !atResult);
        if (phase !== textReview.phase) setReview({ ...textReview, phase });
        const range = atResult ? textReview.after : textReview.selection;
        if (
          next &&
          range &&
          editor.view.hasFocus() &&
          (((atOriginal || atResult) && (next.from !== range.from || next.to !== range.to)) ||
            (!atOriginal && !atResult && transaction.selectionSet && !transaction.docChanged))
        ) {
          setReview(null);
        }
      }
      const completed = appliedRef.current;
      if (
        completed &&
        (!completed.doc.eq(editor.state.doc) ||
          completed.from !== editor.state.selection.from ||
          completed.to !== editor.state.selection.to)
      )
        setApplied(null);
      if (next && transaction.getMeta(selectionCustomMeta)) {
        requestIdRef.current++;
        controllerRef.current?.abort();
        setBusy(false);
        setTarget(next);
        setApplied(null);
        setReview(null);
        setInstruction('');
        setError('');
        setStale(false);
        return;
      }
      const pending = targetRef.current;
      if (!pending) return;
      if (next && pending.doc === next.doc && (pending.from !== next.from || pending.to !== next.to)) {
        requestIdRef.current++;
        controllerRef.current?.abort();
        setBusy(false);
        setTarget(null);
        setInstruction('');
        setError('');
      } else setStale(!selectionIsCurrent(pending, editor.state));
    };
    editor.on('transaction', update);
    return () => {
      editor.off('transaction', update);
      controllerRef.current?.abort();
    };
  }, [editor]);

  function prepare(preset: 'expand' | 'shorten' | 'polish' | 'custom') {
    if (!selection || disabled || busy) return;
    setTarget(selection);
    setApplied(null);
    setReview(null);
    setInstruction(
      preset === 'custom'
        ? ''
        : t(
            {
              expand: 'writing.selectionExpandInstruction',
              shorten: 'writing.selectionShortenInstruction',
              polish: 'writing.selectionPolishInstruction',
            }[preset],
          ),
    );
    setStale(false);
    setError('');
  }
  async function requestChange() {
    const captured = target;
    if (disabled || busy || !captured || !instruction.trim()) return;
    if (!selectionIsCurrent(captured, editor.state)) {
      setStale(true);
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    const id = ++requestIdRef.current;
    setBusy(true);
    setError('');
    setStale(false);
    let validating = false;
    try {
      const result = await sendArticleChat(selectionRequest(captured, instruction, language), controller.signal);
      if (id !== requestIdRef.current || controller.signal.aborted || editor.isDestroyed) return;
      if (!result.text.trim()) throw new Error('empty');
      if (captured.kind === 'text') {
        const replacement = parseTextReplacement(captured, result.text);
        if (replacement.every((text, index) => text === captured.blocks[index].text)) {
          setError(t('writing.selectionUnchanged'));
          return;
        }
        if (!selectionIsCurrent(captured, editor.state)) {
          setStale(true);
          return;
        }
        targetRef.current = null;
        setTarget(null);
        setReview({ selection: captured, replacement, phase: 'preview' });
        return;
      }
      validating = captured.kind === 'component';
      const text = validating ? await validateSelectionComponent({ data: result.text }) : result.text.trim();
      if (id !== requestIdRef.current || controller.signal.aborted || editor.isDestroyed || disabledRef.current) return;
      if (!selectionIsCurrent(captured, editor.state)) {
        setStale(true);
        return;
      }
      applyingRef.current = true;
      try {
        const replaced = applyComponentReplacement(editor, captured, text, instruction);
        if (!replaced) {
          setError(t('writing.selectionUnchanged'));
          return;
        }
        const after = editor.state.doc;
        // Keep the changed component selected so Restore stays beside the actual result.
        editor.commands.setNodeSelection(captured.from);
        targetRef.current = null;
        const completed = { doc: after, from: editor.state.selection.from, to: editor.state.selection.to };
        appliedRef.current = completed;
        setTarget(null);
        setApplied(completed);
        setInstruction('');
        editor.commands.focus();
      } finally {
        applyingRef.current = false;
      }
    } catch (failure) {
      if (id === requestIdRef.current && !editor.isDestroyed && !controller.signal.aborted)
        setError(
          t(
            failure instanceof IncompleteTextReplacement
              ? 'writing.selectionIncomplete'
              : validating
                ? 'writing.selectionInvalidComponent'
                : 'writing.failed',
          ),
        );
    } finally {
      if (id === requestIdRef.current && !controller.signal.aborted) setBusy(false);
    }
  }
  function acceptText() {
    if (!review || disabled || busy || stale) return;
    if (!selectionIsCurrent(review.selection, editor.state)) {
      setStale(true);
      return;
    }
    applyingRef.current = true;
    try {
      if (!applySelectionReplacement(editor, review.selection, review.replacement)) return;
      const doc = editor.state.doc;
      const from = review.selection.from;
      const to = review.selection.to + doc.content.size - review.selection.doc.content.size;
      editor.commands.setTextSelection({ from, to });
      const next: TextReview = { ...review, after: { doc, from, to }, phase: 'accepted' };
      reviewRef.current = next;
      setReview(next);
    } finally {
      applyingRef.current = false;
    }
  }
  function restoreText() {
    if (!review?.after || disabled || busy || stale) return;
    applyingRef.current = true;
    try {
      if (!restoreSelectionReplacement(editor, review.after.doc)) {
        setStale(true);
        return;
      }
      editor.commands.setTextSelection({ from: review.selection.from, to: review.selection.to });
      const next: TextReview = { ...review, phase: 'restored' };
      reviewRef.current = next;
      setReview(next);
    } finally {
      applyingRef.current = false;
    }
  }
  function restore() {
    if (!applied || disabled || busy) return;
    if (restoreSelectionReplacement(editor, applied.doc)) {
      appliedRef.current = null;
      setApplied(null);
      editor.commands.focus();
    }
  }
  function dismiss() {
    requestIdRef.current++;
    controllerRef.current?.abort();
    targetRef.current = null;
    appliedRef.current = null;
    reviewRef.current = null;
    setBusy(false);
    setTarget(null);
    setApplied(null);
    setReview(null);
    setInstruction('');
    setError('');
    dismissedRef.current = captureWritingSelection(editor.state);
    editor.commands.setMeta(menuKey, 'hide');
    editor.view.focus();
  }
  const options = useMemo<NonNullable<BubbleMenuProps['options']>>(
    () => ({
      placement: 'top',
      strategy: 'fixed',
      offset: 8,
      flip: { padding: 8 },
      shift: { padding: 8, crossAxis: true },
      hide: true,
      onShow: () => {
        if (targetRef.current) instructionRef.current?.focus();
      },
      scrollTarget: editor.view.dom.closest<HTMLElement>('.pe-document-scroll') ?? window,
    }),
    [editor],
  );
  const appendTo = useCallback(() => editor.view.dom.ownerDocument.body, [editor]);
  const shouldShow = useCallback<NonNullable<BubbleMenuProps['shouldShow']>>(
    ({ view, state, element }) => {
      const current = captureWritingSelection(state);
      const dismissed = dismissedRef.current;
      const completed = appliedRef.current;
      const textReview = reviewRef.current;
      const textRange = textReview?.phase === 'accepted' ? textReview.after : textReview?.selection;
      const showingResult =
        (completed?.doc.eq(state.doc) &&
          completed.from === state.selection.from &&
          completed.to === state.selection.to) ||
        (textRange?.doc.eq(state.doc) &&
          textRange.from === state.selection.from &&
          textRange.to === state.selection.to);
      if (disabled || !editor.isEditable || view.composing || (!current && !showingResult)) return false;
      if (current && dismissed?.from === current.from && dismissed?.to === current.to && dismissed?.doc === current.doc)
        return false;
      return view.hasFocus() || element.contains(view.dom.ownerDocument.activeElement);
    },
    [disabled, editor],
  );
  useEffect(() => {
    if (!editor.isDestroyed) editor.commands.setMeta(menuKey, 'updatePosition');
  }, [editor, target, applied, review, busy, error, stale]);
  useEffect(() => {
    const element = menuRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!editor.isDestroyed) editor.commands.setMeta(menuKey, 'updatePosition');
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [editor]);
  useEffect(() => {
    if (target && !busy) instructionRef.current?.focus();
  }, [target, busy]);
  useEffect(() => {
    if (review?.phase) reviewActionRef.current?.focus();
  }, [review?.phase]);
  useEffect(() => {
    const document = editor.view.dom.ownerDocument;
    const keydown = (event: KeyboardEvent) => {
      if (event.altKey && event.key === 'F10' && editor.view.hasFocus() && captureWritingSelection(editor.state)) {
        event.preventDefault();
        menuRef.current?.querySelector<HTMLButtonElement>('button:not([aria-disabled="true"])')?.focus();
        return;
      }
      if (
        event.key !== 'Escape' ||
        !(event.target instanceof Node) ||
        (!editor.view.dom.contains(event.target) && !menuRef.current?.contains(event.target))
      )
        return;
      event.preventDefault();
      requestIdRef.current++;
      controllerRef.current?.abort();
      targetRef.current = null;
      appliedRef.current = null;
      reviewRef.current = null;
      setBusy(false);
      setTarget(null);
      setApplied(null);
      setReview(null);
      setInstruction('');
      setError('');
      dismissedRef.current = captureWritingSelection(editor.state);
      editor.commands.setMeta(menuKey, 'hide');
      editor.view.focus();
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [editor]);
  const component = (target ?? selection)?.kind === 'component';
  return (
    <BubbleMenu
      editor={editor}
      ref={menuRef}
      pluginKey={menuKey}
      updateDelay={80}
      options={options}
      appendTo={appendTo}
      shouldShow={shouldShow}
      className="writing-selection-bubble"
      data-astryx-theme="neutral"
      data-editing={target ? 'true' : undefined}
      data-review={review ? 'true' : undefined}
      onMouseDown={(event) => {
        if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
      }}
    >
      {review ? (
        <section className="writing-text-review" aria-label={t('writing.reviewTitle')}>
          <TextChangePreview selection={review.selection} replacement={review.replacement} />
          {stale && <output>{t('writing.selectionStale')}</output>}
          <div className="writing-selection-actions">
            {review.phase !== 'preview' && (
              <output className="writing-review-status">
                {t(review.phase === 'accepted' ? 'writing.reviewAccepted' : 'writing.reviewRestored')}
              </output>
            )}
            <AdminButton size="sm" variant="ghost" onClick={dismiss}>
              {t(review.phase === 'preview' ? 'writing.reviewKeepOriginal' : 'writing.selectionDone')}
            </AdminButton>
            {review.phase === 'accepted' ? (
              <AdminButton
                ref={reviewActionRef}
                size="sm"
                variant="secondary"
                icon={<Undo2 size={14} />}
                disabled={disabled || busy || stale}
                onClick={restoreText}
              >
                {t('writing.selectionRestore')}
              </AdminButton>
            ) : (
              <AdminButton
                ref={reviewActionRef}
                size="sm"
                variant="primary"
                disabled={disabled || busy || stale}
                onClick={acceptText}
              >
                {t(review.phase === 'restored' ? 'writing.reviewReapply' : 'writing.reviewAccept')}
              </AdminButton>
            )}
          </div>
        </section>
      ) : applied ? (
        <div className="writing-selection-complete">
          <output>{t('writing.selectionReplaced')}</output>
          <AdminButton
            size="sm"
            variant="secondary"
            icon={<Undo2 size={14} />}
            disabled={disabled}
            onClick={restore}
          >
            {t('writing.selectionRestore')}
          </AdminButton>
          <AdminButton size="sm" variant="ghost" onClick={dismiss}>
            {t('writing.selectionDone')}
          </AdminButton>
        </div>
      ) : target ? (
        <section className="writing-selection-editor" aria-label={t('writing.selectionAI')} aria-busy={busy}>
          {!component && (
            <p className="writing-selection-scope">
              {t('writing.reviewScope', { count: target.blocks.length })}
              {target.preservedComponents > 0 && ` · ${t('writing.reviewPreserveComponents')}`}
            </p>
          )}
          <TextArea
            ref={instructionRef}
            label={t('writing.selectionInstruction')}
            placeholder={t(component ? 'writing.selectionComponentPlaceholder' : 'writing.selectionTextPlaceholder')}
            value={instruction}
            onChange={setInstruction}
            rows={3}
            maxLength={2000}
            isDisabled={disabled || busy || stale}
          />
          {error && <p role="alert">{error}</p>}
          {stale && <output>{t('writing.selectionStale')}</output>}
          {busy && <output>{t(component ? 'writing.selectionReplacing' : 'writing.reviewPreparing')}</output>}
          <div className="writing-selection-actions">
            <AdminButton size="sm" variant="ghost" onClick={dismiss}>
              {t('writing.selectionDiscard')}
            </AdminButton>
            <AdminButton
              size="sm"
              variant="primary"
              loading={busy}
              disabled={disabled || stale || !instruction.trim()}
              onClick={() => void requestChange()}
            >
              {t(component ? 'writing.selectionReplace' : 'writing.reviewPreview')}
            </AdminButton>
          </div>
        </section>
      ) : (
        <fieldset className="writing-selection-quick" aria-label={t('writing.selectionAI')} aria-keyshortcuts="Alt+F10">
          {!component && (
            <>
              <AdminButton
                size="sm"
                variant="ghost"
                icon={<Expand size={14} />}
                disabled={disabled || !selection}
                onClick={() => prepare('expand')}
              >
                {t('writing.expand')}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="ghost"
                icon={<Shrink size={14} />}
                disabled={disabled || !selection}
                onClick={() => prepare('shorten')}
              >
                {t('writing.shorten')}
              </AdminButton>
              <AdminButton
                size="sm"
                variant="ghost"
                icon={<PencilLine size={14} />}
                disabled={disabled || !selection}
                onClick={() => prepare('polish')}
              >
                {t('writing.polish')}
              </AdminButton>
            </>
          )}
          <AdminButton
            size="sm"
            variant="ghost"
            icon={<Sparkles size={14} />}
            disabled={disabled || !selection}
            onClick={() => prepare('custom')}
          >
            {t(component ? 'writing.selectionEditComponent' : 'writing.selectionCustom')}
          </AdminButton>
        </fieldset>
      )}
    </BubbleMenu>
  );
}
