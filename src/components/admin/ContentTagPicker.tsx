import { useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminSearchInput, AdminTabs } from './AdminGlass';

export interface TagOption {
  label: string;
  value: string;
}

export function ContentTagPicker({
  options,
  selected,
  onChange,
  label,
  disabled = false,
}: {
  options: TagOption[];
  selected: TagOption[];
  onChange: (tags: TagOption[]) => void;
  label?: string;
  disabled?: boolean;
}) {
  const { t } = useAdminT();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const title = label ?? t('editor.side.tags');
  // Historical document options may have different identifiers for the same label.
  const names = new Set(selected.map((tag) => tag.label));
  const needle = query.trim().toLowerCase();
  const matches = options.filter((tag) => !names.has(tag.label) && tag.label.toLowerCase().includes(needle));
  const visible = open && !disabled;
  const focus = () => rootRef.current?.querySelector('input')?.focus();
  const close = () => {
    setOpen(false);
    setActive(-1);
  };
  function choose(tag: TagOption) {
    onChange([...selected, tag]);
    setQuery('');
    setActive(-1);
    focus();
    setOpen(matches.length > 1 || !!needle);
  }
  return (
    <div
      className="adm-field adm-tag-picker"
      ref={rootRef}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      {selected.length > 0 && (
        <ul className="adm-chips" aria-label={title}>
          {selected.map((tag) => (
            <li key={tag.label} className="adm-chip">
              <span>{tag.label}</span>
              <button
                type="button"
                className="adm-chip-x"
                disabled={disabled}
                aria-label={t('taxonomy.removeTag', { name: tag.label })}
                onClick={() => {
                  onChange(selected.filter((item) => item.label !== tag.label));
                  focus();
                  close();
                }}
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <AdminSearchInput
          fullWidth
          size="md"
          role="combobox"
          aria-label={title}
          aria-expanded={visible}
          aria-autocomplete="list"
          aria-controls={visible ? id : undefined}
          aria-activedescendant={visible && matches[active] ? id + '-' + active : undefined}
          disabled={disabled}
          autoComplete="off"
          placeholder={label ?? t('editor.tagSearchPlaceholder')}
          value={query}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onValueChange={(next) => {
            setQuery(next);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === 'Escape' && visible) {
              e.preventDefault();
              e.stopPropagation();
              close();
              return;
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setOpen(true);
              if (!matches.length) return;
              const next =
                e.key === 'ArrowDown' ? (active + 1) % matches.length : active <= 0 ? matches.length - 1 : active - 1;
              setActive(next);
              document.getElementById(id + '-' + next)?.scrollIntoView?.({ block: 'nearest' });
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              const tag = matches[active] ?? (needle ? matches[0] : undefined);
              if (visible && tag) choose(tag);
              else setOpen(true);
            }
          }}
        />
        {visible && (
          <div className="adm-tag-suggestions" role="listbox" id={id} aria-label={title}>
            {matches.length === 0 ? (
              <span className="adm-meta" role="option" aria-disabled="true" aria-selected="false">
                {t('editor.tagNotFound')}
              </span>
            ) : (
              matches.map((tag, i) => (
                <button
                  key={tag.value}
                  type="button"
                  role="option"
                  id={id + '-' + i}
                  tabIndex={-1}
                  aria-selected={i === active}
                  className="adm-tag-option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(tag)}
                >
                  {tag.label}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export interface TagFilter {
  tags: string[];
  tag_mode: 'all' | 'any';
}
export function TagFilterField({
  options,
  value,
  onChange,
}: {
  options: { name: string }[];
  value: TagFilter;
  onChange: (next: TagFilter) => void;
}) {
  const { t } = useAdminT();
  const option = (name: string) => ({ value: name, label: name });
  return (
    <div className="adm-tag-filter">
      <ContentTagPicker
        label={t('resources.allTags')}
        options={options.map(({ name }) => option(name))}
        selected={value.tags.map(option)}
        onChange={(items) =>
          onChange({ tags: items.map((i) => i.value), tag_mode: items.length > 1 ? value.tag_mode : 'all' })
        }
      />
      {value.tags.length > 1 && (
        <AdminTabs<'all' | 'any'>
          size="sm"
          aria-label={t('resources.allTags')}
          value={value.tag_mode}
          options={[
            { value: 'all', label: t('resources.matchAll') },
            { value: 'any', label: t('resources.matchAny') },
          ]}
          onValueChange={(tag_mode) => onChange({ tags: value.tags, tag_mode })}
        />
      )}
    </div>
  );
}
