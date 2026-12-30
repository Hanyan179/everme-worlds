import { useRef, useState, type AriaAttributes, type ComponentType, type FocusEventHandler, type Ref } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectLabel,
  SelectList,
  SelectTrigger,
  SelectValue,
} from '@ui-sdk/react/select';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { DayPicker } from 'react-day-picker';
import { enUS, ja, ko, zhCN, zhTW } from 'date-fns/locale';
import { format, isValid, parse } from 'date-fns';
import AiProviderIcon from './AiProviderIcon';
import { Search, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, type LucideProps } from 'lucide-react';

import { adminLang, at } from '@/i18n/admin-i18n';
import { cn } from '@/lib/utils';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { AdminTabs, AdminTabCount } from './AdminGlass';
import { normalizeDate, normalizeTime } from './adminFormat';
import './AdminFields.css';

// 後台的表單零件：下拉、日期、時間。換掉瀏覽器原生的 <select>、<input type="date"> 與
// datetime-local——那三個展開後的選單與月曆是瀏覽器畫的，白底、圓角、系統字，CSS 改不到。
// 控件共用后台的黑白主题；日期和数字保留等宽字体。

/** Keep the same choice and label when a segmented group cannot fit a phone. */
export function AdminAdaptiveTabs<T extends string>({
  options,
  value,
  onChange,
  label,
  disabled,
  size,
}: {
  options: readonly { value: T; label: string; lang?: string; count?: number; countText?: string }[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const mobile = useMediaQuery('(max-width:640px)');
  if (mobile)
    return (
      <AdminSelect
        value={value}
        label={label}
        disabled={disabled}
        options={options.map((option) => ({
          ...option,
          label: option.count ? option.label + ' · ' + option.count : option.label,
        }))}
        onChange={(choice) => {
          const entry = options.find((o) => o.value === choice);
          if (entry) onChange(entry.value);
        }}
      />
    );
  return (
    <AdminTabs<T>
      value={value}
      aria-label={label}
      size={size}
      onValueChange={(selection) => {
        if (!disabled) onChange(selection);
      }}
      options={options.map((o) => ({
        value: o.value,
        disabled,
        label: (
          <>
            <span lang={o.lang}>{o.label}</span>
            {!!o.count && (
              <AdminTabCount>
                <span aria-hidden>{o.count}</span>
                <span className="sr-only">{o.countText ?? o.count}</span>
              </AdminTabCount>
            )}
          </>
        ),
      }))}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  lang?: string;
  icon?: ComponentType<LucideProps>;
}

export interface AdminSelectProps {
  size?: 'sm' | 'md' | 'lg';
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  /** Accessible name; the visible field label can also reference id. */
  label: string;
  disabled?: boolean;
  id?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: AriaAttributes['aria-invalid'];
  placeholder?: string;
  /** Render the library label above the field when the caller does not provide one. */
  showLabel?: boolean;
  required?: boolean;
  name?: string;
  onBlur?: FocusEventHandler<HTMLButtonElement>;
  ref?: Ref<HTMLButtonElement>;
}

// Encode every value, including an actual empty option. JSON string encoding is
// injective, so no caller value can collide with a reserved empty-value sentinel.
const selectValue = (value: string) => JSON.stringify(value);

/** A single select implementation for admin forms, filters, and preferences. */
export function AdminSelect({
  value,
  onChange,
  options,
  label,
  disabled,
  id,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  placeholder,
  showLabel = false,
  required,
  name,
  onBlur,
  ref: forwardedRef,
  size = 'md',
}: AdminSelectProps) {
  const selected = options.find((option) => option.value === value);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [nativeInvalid, setNativeInvalid] = useState(false);
  // In WebKit cancelling pointerdown on a touch option also cancels its click.
  // Let the list own focus for a touch visit, then restore keyboard navigation.
  const [touchVisit, setTouchVisit] = useState(false);
  const missing = required && (!selected || selected.value === '');
  const invalidState = (nativeInvalid && Boolean(missing)) || invalid === true || invalid === 'true';

  const renderChoice = (option: SelectOption) => (
    <span className="adm-select-choice" lang={option.lang}>
      {option.icon && <option.icon size={16} strokeWidth={1.8} aria-hidden="true" />}
      <span className="adm-select-label" title={option.label}>
        {option.label}
      </span>
    </span>
  );

  return (
    <>
      <Select
        value={selected ? selectValue(selected.value) : null}
        placeholder={placeholder ?? label}
        disabled={disabled}
        virtualFocus={!touchVisit}
        onOpenChange={(open) => {
          if (!open) setTouchVisit(false);
        }}
        presentation="popover"
        onValueChange={(encoded: unknown) => {
          const raw = typeof encoded === 'string' ? encoded : null;
          const option = raw === null ? undefined : options.find((o) => selectValue(o.value) === raw);
          if (
            !disabled &&
            !triggerRef.current?.matches(':disabled') &&
            option &&
            !option.disabled &&
            option.value !== value
          ) {
            setNativeInvalid(false);
            onChange(option.value);
          }
        }}
      >
        <div className="adm-select" data-adm-glass="">
          {showLabel && <SelectLabel className="adm-select-field-label">{label}</SelectLabel>}
          <SelectTrigger
            id={id}
            ref={(node: HTMLButtonElement | null) => {
              triggerRef.current = node;
              if (typeof forwardedRef === 'function') return forwardedRef(node);
              if (forwardedRef) forwardedRef.current = node;
            }}
            data-adm-glass=""
            aria-label={label}
            aria-describedby={describedBy}
            aria-invalid={invalidState ? 'true' : undefined}
            aria-required={required ? 'true' : undefined}
            aria-disabled={disabled ? 'true' : undefined}
            onBlur={onBlur}
            onPointerDownCapture={(event) => setTouchVisit(event.pointerType === 'touch')}
            onKeyDownCapture={() => setTouchVisit(false)}
            className={cn(
              'adm-select-trigger',
              size === 'sm' && 'adm-select-trigger-sm',
              size === 'md' && 'adm-select-trigger-md',
              size === 'lg' && 'adm-select-trigger-lg',
              invalidState && 'adm-select-trigger-invalid',
            )}
          >
            <SelectValue placeholder={placeholder ?? label}>
              {(state) =>
                selected ? renderChoice(selected) : state.placeholder ? (placeholder ?? label) : state.label
              }
            </SelectValue>
            <ChevronDown className="adm-select-chevron" size={16} aria-hidden="true" />
          </SelectTrigger>
        </div>
        <SelectContent data-glass-skip="" data-adm-glass="" sideOffset={8} className="adm-select-popup">
          <SelectList className="adm-select-list">
            {options.map((o) => (
              <SelectItem
                key={o.value}
                value={selectValue(o.value)}
                label={o.label}
                disabled={o.disabled}
                className="adm-select-item"
              >
                {renderChoice(o)}
                {selected?.value === o.value && <Check className="adm-select-check" size={14} aria-hidden="true" />}
              </SelectItem>
            ))}
          </SelectList>
        </SelectContent>
      </Select>
      {(name !== undefined || required) && (
        <select
          className="adm-select-native"
          aria-hidden="true"
          tabIndex={-1}
          name={name}
          value={selected?.value ?? ''}
          required={required}
          disabled={disabled}
          onChange={(event) => {
            const option = options.find((item) => item.value === event.target.value);
            if (!disabled && option && !option.disabled) {
              setNativeInvalid(false);
              onChange(option.value);
            }
          }}
          onInvalid={(event) => {
            event.preventDefault();
            setNativeInvalid(true);
            triggerRef.current?.focus();
          }}
        >
          {/* Liquid Glass owns the popup; this field submits and validates unencoded values. */}
          {!options.some((option) => option.value === '') && <option value="">{placeholder ?? label}</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled} lang={option.lang}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

/** parse 要一個參考日期補缺的欄位；格式是完整的年月日，所以給哪天都一樣（固定一個，render 才是純的） */
const PARSE_REF = new Date(2000, 0, 1);

/** 月曆的月份與星期名跟著後台語言 */
const DATE_LOCALES = { 'zh-TW': zhTW, 'zh-CN': zhCN, en: enUS, ja, ko } as const;

/** 字串欄位：打字時照打，離開欄位才整理成標準寫法；認不得就還原 */
function useDraft(value: string, normalize: (text: string) => string | null, onChange: (v: string) => void) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const next = normalize(draft);
    if (next !== null && next !== value) onChange(next);
    setDraft(null);
  };
  return { text: draft ?? value, setDraft, commit };
}

/**
 * 日期：可以直接打（2026-10-26），也可以按右邊的月曆挑。值是 `yyyy-MM-dd` 或空字串。
 */
export function AdminDateField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const { text, setDraft, commit } = useDraft(value, normalizeDate, onChange);
  const selected = value ? parse(value, 'yyyy-MM-dd', PARSE_REF) : undefined;
  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <span className="adm-datefield">
        <input
          className="adm-datefield-input"
          aria-label={label}
          value={text}
          placeholder="yyyy-mm-dd"
          inputMode="numeric"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commit();
            }
          }}
        />
        <PopoverPrimitive.Trigger className="adm-datefield-btn" aria-label={at('common.openCalendar', { label })}>
          <CalendarDays aria-hidden="true" />
        </PopoverPrimitive.Trigger>
      </span>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content className="adm-cal-pop" sideOffset={4} align="end">
          <DayPicker
            mode="single"
            locale={DATE_LOCALES[adminLang()]}
            selected={selected && isValid(selected) ? selected : undefined}
            defaultMonth={selected && isValid(selected) ? selected : undefined}
            onSelect={(d) => {
              if (d) onChange(format(d, 'yyyy-MM-dd'));
              setOpen(false);
            }}
            showOutsideDays
            classNames={CAL_CLASSES}
            components={{ Chevron: CalChevron }}
          />
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** 時間：24 小時制，打 `HH:mm`（930、9:30 也收）。值是 `HH:mm` 或空字串 */
export function AdminTimeField({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const { text, setDraft, commit } = useDraft(value, normalizeTime, onChange);
  return (
    <span className="adm-datefield adm-timefield">
      <input
        className="adm-datefield-input"
        aria-label={label}
        value={text}
        placeholder="HH:mm"
        inputMode="numeric"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          }
        }}
      />
    </span>
  );
}

const CAL_CLASSES = {
  root: 'adm-cal',
  months: 'adm-cal-months',
  month: 'adm-cal-month',
  month_caption: 'adm-cal-caption',
  caption_label: 'adm-cal-caption-label',
  nav: 'adm-cal-nav',
  button_previous: 'adm-cal-navbtn',
  button_next: 'adm-cal-navbtn',
  month_grid: 'adm-cal-grid',
  weekdays: 'adm-cal-weekdays',
  weekday: 'adm-cal-weekday',
  week: 'adm-cal-week',
  day: 'adm-cal-day',
  day_button: 'adm-cal-daybtn',
  selected: 'adm-cal-selected',
  today: 'adm-cal-today',
  outside: 'adm-cal-outside',
  disabled: 'adm-cal-disabled',
  hidden: 'adm-cal-hidden',
  chevron: 'adm-cal-chevron',
};

function CalChevron({ orientation }: { orientation?: 'up' | 'down' | 'left' | 'right' }) {
  return orientation === 'left' ? <ChevronLeft aria-hidden="true" /> : <ChevronRight aria-hidden="true" />;
}

export interface ModelSelectOption {
  value: string;
  modelName: string;
  providerName: string;
  providerId: string;
  presetId: string;
  isDefault: boolean;
}

/** Searchable model picker. Keyboard focus stays in the dialog until a model is chosen. */
export function AdminModelSelect({
  value = '',
  options = [],
  disabled,
  label,
  searchLabel,
  emptyLabel,
  defaultLabel,
  unavailableLabel,
  onChange,
}: {
  value?: string;
  options?: readonly ModelSelectOption[];
  disabled?: boolean;
  label: string;
  searchLabel: string;
  emptyLabel: string;
  defaultLabel: string;
  unavailableLabel: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLFieldSetElement>(null);
  const selected = options.find((o) => (value ? o.value === value : o.isDefault));
  const filtered = options.filter((o) =>
    (o.modelName + ' ' + o.providerName).toLowerCase().includes(search.trim().toLowerCase()),
  );
  function move(event: React.KeyboardEvent) {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    if (!rows.length) return;
    event.preventDefault();
    const current = rows.indexOf(document.activeElement as HTMLButtonElement);
    const index =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? rows.length - 1
          : event.key === 'ArrowDown'
            ? (current + 1) % rows.length
            : (current - 1 + rows.length) % rows.length;
    rows[index]?.focus();
  }
  return (
    <PopoverPrimitive.Root
      open={open && !disabled}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setSearch('');
      }}
    >
      <PopoverPrimitive.Trigger asChild>
        <button
          type="button"
          className="adm-model-select"
          aria-label={label}
          title={selected?.modelName ?? label}
          disabled={disabled}
        >
          {selected && <AiProviderIcon presetId={selected.presetId} label={selected.providerName} />}
          <span>{selected?.modelName ?? (value ? unavailableLabel : label)}</span>
          <ChevronDown size={13} aria-hidden />
        </button>
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          className="adm-model-panel"
          side="top"
          align="start"
          sideOffset={8}
          collisionPadding={12}
          aria-label={label}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            searchRef.current?.focus();
          }}
        >
          <div className="adm-model-search">
            <Search size={15} aria-hidden />
            <input
              ref={searchRef}
              aria-label={searchLabel}
              placeholder={searchLabel}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={move}
            />
          </div>
          {/* Delegate arrow-key navigation from the model buttons in this field group. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
          <fieldset className="adm-model-list" ref={listRef} onKeyDown={move} aria-label={label}>
            {filtered.map((o) => (
              <button
                type="button"
                key={o.value}
                aria-pressed={selected?.value === o.value}
                onClick={() => {
                  onChange(o.isDefault ? '' : o.value);
                  setOpen(false);
                }}
              >
                <AiProviderIcon presetId={o.presetId} label={o.providerName} />
                <span className="adm-model-description">
                  <span>{o.modelName}</span>
                  <small>{o.providerName}</small>
                </span>
                {o.isDefault && <small className="adm-model-default">{defaultLabel}</small>}
                {selected?.value === o.value && <Check size={16} aria-hidden />}
              </button>
            ))}
            {!filtered.length && <p className="adm-model-empty">{emptyLabel}</p>}
          </fieldset>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
