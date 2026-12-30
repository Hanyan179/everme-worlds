import { useId, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { AtSign, ArrowUp, Paperclip, Square, X, Check, Settings2 } from 'lucide-react';
import type { WritingModelChoice, WritingSkill } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { ChatComposer, ChatSendButton } from '@astryxdesign/core/Chat';
import { AdminButton } from './AdminGlass';
import { AdminModelSelect } from './AdminFields';
import type { writingModels } from '@/data/writingSkills';

interface Props {
  input: string;
  onInput: (v: string) => void;
  skill: WritingSkill | undefined;
  skillId: string | null;
  onSkill: (id: string | null) => void;
  skills: WritingSkill[];
  model: WritingModelChoice | null;
  onModel: (model: WritingModelChoice | null) => void;
  models: ReturnType<typeof writingModels>;
  busy: boolean;
  disabled: boolean;
  loading: boolean;
  include: boolean;
  onInclude: () => void;
  onStop: () => void;
  onSend: () => void;
}
interface Mention {
  from: number;
  to: number;
  query: string;
}
export function ArticleComposer({
  input,
  onInput,
  skill,
  skillId,
  onSkill,
  skills,
  model,
  onModel,
  models,
  busy,
  disabled,
  loading,
  include,
  onInclude,
  onStop,
  onSend,
}: Props) {
  const { t } = useAdminT();
  const listId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [mention, setMention] = useState<Mention | null>(null);
  const [cursor, setCursor] = useState(0);
  const styles = skills.filter(
    (s) =>
      s.enabled &&
      (!mention?.query || [s.name, s.id].some((n) => n.toLowerCase().includes(mention.query.toLowerCase()))),
  );
  const preview = styles.at(Math.min(cursor, styles.length - 1));
  const descriptionId = listId + '-description';
  const introduction = preview?.instructions.trim().split(/\r?\n/u)[0] ?? '';
  const description = introduction.length > 220 ? introduction.slice(0, 220) + '…' : introduction;
  const selected = model ? JSON.stringify([model.provider_id, model.model_id]) : '';
  const missingModel = !!model && !models.some((m) => m.value === selected);
  const unavailable = missingModel || (!!skillId && !skill?.enabled);
  function inspect(text: string, at: number) {
    const match = /(?<![a-zA-Z0-9_.%+-])@([^\s@，。；、！？]*)$/u.exec(text.slice(0, at));
    setCursor(0);
    setMention(match ? { from: at - match[0].length, to: at, query: match[1] } : null);
  }
  function choose(id: string) {
    if (busy) return;
    const pos = mention?.from ?? -1;
    if (mention && pos >= 0) onInput(input.slice(0, pos) + input.slice(mention.to));
    onSkill(id);
    setMention(null);
    inputRef.current?.focus();
    if (pos >= 0) requestAnimationFrame(() => inputRef.current?.setSelectionRange(pos, pos));
  }
  const open = !!mention && !busy;
  const sendable = !!input.trim() && !disabled && !unavailable && !loading;
  return (
    <div className="skill-composer">
      {skillId && (
        <div className="writing-skill-chip">
          <AtSign size={13} aria-hidden />
          {skill?.name ?? t('skills.unavailable')}
          <button type="button" aria-label={t('skills.clear')} disabled={busy} onClick={() => onSkill(null)}>
            <X size={13} />
          </button>
        </div>
      )}
      {open && (
        <div className="skill-mention-popup" data-has-preview={preview ? 'true' : undefined}>
          <div className="skill-mention-choices">
            {/* Keep keyboard focus in the multiline writing field. */}
            {/* eslint-disable-next-line jsx-a11y/prefer-tag-over-role */}
            <div role="listbox" id={listId} aria-label={t('skills.choose')}>
              {styles.map((s, i) => (
                <button
                  key={s.id}
                  id={listId + '-' + i}
                  type="button"
                  // Keyboard selection and active descendant belong to the writing field.
                  // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
                  role="option"
                  tabIndex={-1}
                  aria-selected={s.id === preview?.id}
                  aria-describedby={s.id === preview?.id ? descriptionId : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setCursor(i)}
                  onClick={() => choose(s.id)}
                >
                  <span>@{s.name}</span>
                  {skillId === s.id && <Check size={14} />}
                </button>
              ))}
              {!styles.length && (
                <span className="skill-mention-empty">{t(loading ? 'skills.loading' : 'skills.noMatch')}</span>
              )}
            </div>
            <Link to="/admin/skills" search={{ id: 'style:' + (skillId ?? 'studio') }} className="skill-manage-link">
              <Settings2 size={14} />
              {t('skills.manage')}
            </Link>
          </div>
          {preview && (
            <section className="skill-mention-description" aria-label={t('skills.styleDescription')}>
              <h3>{preview.name}</h3>
              <p id={descriptionId}>{description}</p>
              <small>{t(preview.tools ? 'skills.withTools' : 'skills.textOnly')}</small>
            </section>
          )}
        </div>
      )}
      <ChatComposer
        value={input}
        onChange={onInput}
        onSubmit={() => {
          if (!busy && sendable) onSend();
        }}
        onStop={onStop}
        isStopShown={busy}
        elevation="none"
        density="compact"
        input={
          <textarea
            className="writing-composer-input"
            ref={inputRef}
            rows={3}
            aria-label={t('chat.message')}
            aria-autocomplete="list"
            aria-controls={open ? listId : undefined}
            aria-activedescendant={open && preview ? listId + '-' + styles.indexOf(preview) : undefined}
            placeholder={t('skills.placeholder')}
            value={input}
            onBlur={(e) => {
              if (!e.currentTarget.closest('.skill-composer')?.contains(e.relatedTarget)) setMention(null);
            }}
            onClick={(e) => {
              if (mention && mention.from >= 0) inspect(input, e.currentTarget.selectionStart);
            }}
            onChange={(e) => {
              onInput(e.target.value);
              if (!busy) inspect(e.target.value, e.target.selectionStart);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return;
              if (open) {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setMention(null);
                  return;
                }
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && styles.length) {
                  e.preventDefault();
                  setCursor((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + styles.length) % styles.length);
                  return;
                }
                if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && preview)) {
                  e.preventDefault();
                  if (preview) choose(preview.id);
                  return;
                }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!busy && sendable) onSend();
              }
            }}
          />
        }
        footerActions={
          <div className="writing-composer-options">
            <AdminModelSelect
              label={t('skills.model')}
              value={selected}
              options={models}
              disabled={busy}
              searchLabel={t('skills.searchModels')}
              emptyLabel={t('skills.noModels')}
              defaultLabel={t('skills.defaultTag')}
              unavailableLabel={t('skills.unavailable')}
              onChange={(v) => onModel(models.find((m) => m.value === v)?.choice ?? null)}
            />
          </div>
        }
        sendActions={
          <AdminButton
            variant="ghost"
            size="sm"
            iconOnly
            icon={<Paperclip size={16} />}
            aria-label={t('chat.include')}
            title={t('chat.include')}
            aria-pressed={include}
            disabled={busy}
            onClick={onInclude}
          />
        }
        sendButton={
          <ChatSendButton
            aria-label={t(busy ? 'chat.stop' : 'chat.send')}
            isStopShown={busy}
            isDisabled={!busy && !sendable}
            onSend={onSend}
            onStop={onStop}
            sendIcon={<ArrowUp size={18} />}
            stopIcon={<Square size={14} />}
          />
        }
      />
    </div>
  );
}
