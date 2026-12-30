import { Fragment, useId, useState, useRef } from 'react';
import { SegmentedControl } from '@openai/apps-sdk-ui/components/SegmentedControl';
import { useTranslation } from 'react-i18next';
import { RotateCcw, ArrowUp } from 'lucide-react';
import { useArticleJump } from '@/components/blog/useArticleJump';
import { Checkbox } from '@openai/apps-sdk-ui/components/Checkbox';
import { interactiveViewSchema, type InteractiveView } from '@everme/mdx-core/interactive';
import './InteractiveView.css';

function Explorer({ view }: { view: Extract<InteractiveView, { kind: 'explore' }> }) {
  const [selected, setSelected] = useState('0');
  const id = useId();
  const item = view.items[Number(selected)] ?? view.items[0];
  return (
    <>
      <div className="ev-interactive-tabs">
        <SegmentedControl
          className="ev-interactive-choices"
          value={selected}
          onChange={setSelected}
          aria-label={view.title}
          size="md"
        >
          {view.items.map((entry, i) => (
            <SegmentedControl.Option key={entry.label} value={String(i)}>
              {entry.label}
            </SegmentedControl.Option>
          ))}
        </SegmentedControl>
      </div>
      <section className="ev-interactive-detail" aria-labelledby={id} aria-live="polite">
        <h3 id={id}>{item.title}</h3>
        <p>{item.body}</p>
        {!!item.details?.length && (
          <dl>
            {item.details.map((detail) => (
              <div key={detail.label}>
                <dt>{detail.label}</dt>
                <dd>{detail.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </>
  );
}
function Checklist({ view }: { view: Extract<InteractiveView, { kind: 'checklist' }> }) {
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  return (
    <>
      <div className="ev-interactive-progress">
        <progress max={view.items.length} value={checked.size} aria-label={view.title} />
        <output aria-live="polite">
          {checked.size} / {view.items.length}
        </output>
      </div>
      <div className="ev-interactive-checks">
        {view.items.map((item, i) => (
          <div key={item.label} data-checked={checked.has(i)}>
            <Checkbox
              checked={checked.has(i)}
              onCheckedChange={(value) =>
                setChecked((current) => {
                  const next = new Set(current);
                  if (value) next.add(i);
                  else next.delete(i);
                  return next;
                })
              }
              label={
                <span>
                  <strong>{item.title}</strong>
                  <span className="ev-interactive-check-body">{item.body}</span>
                </span>
              }
            />
            {!!item.details?.length && (
              <details>
                <summary>{item.label}</summary>
                <dl>
                  {item.details.map((d) => (
                    <div key={d.label}>
                      <dt>{d.label}</dt>
                      <dd>{d.value}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
function NumericSlider({
  input,
  value,
  onChange,
}: {
  input: Extract<InteractiveView, { kind: 'calculator' }>['inputs'][number];
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  function commit(raw: string) {
    if (raw.trim() && Number.isFinite(Number(raw))) {
      const bounded = Math.max(input.min, Math.min(input.max, Number(raw)));
      const snapped = input.min + Math.round((bounded - input.min) / input.step) * input.step;
      onChange(Number(Math.max(input.min, Math.min(input.max, snapped)).toPrecision(15)));
    }
    setDraft(null);
  }
  return (
    <div className="ev-numeric-slider">
      <label htmlFor={id}>{input.label}</label>
      <span className="ev-numeric-value">
        <input
          id={id}
          type="number"
          min={input.min}
          max={input.max}
          step={input.step}
          value={draft ?? value}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              commit(event.currentTarget.value);
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              setDraft(null);
            }
          }}
        />
        {input.unit && <span>{input.unit}</span>}
      </span>
      <input
        type="range"
        aria-label={input.label}
        min={input.min}
        max={input.max}
        step={input.step}
        value={value}
        onChange={(event) => {
          setDraft(null);
          onChange(Number(event.currentTarget.value));
        }}
      />
    </div>
  );
}
function Calculator({ view }: { view: Extract<InteractiveView, { kind: 'calculator' }> }) {
  const [values, setValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(view.inputs.map((i) => [i.id, i.initial])),
  );
  return (
    <div className="ev-interactive-calculator">
      <div className="ev-interactive-inputs">
        {view.inputs.map((input) => (
          <NumericSlider
            key={input.id}
            input={input}
            value={values[input.id] ?? input.initial}
            onChange={(value) => setValues((current) => ({ ...current, [input.id]: value }))}
          />
        ))}
      </div>
      <div className="ev-interactive-outputs">
        {view.outputs.map((output) => (
          <div key={output.label}>
            <span>{output.label}</span>
            <output aria-live="polite">
              {new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(
                output.terms.reduce((sum, term) => sum + term.factor * (values[term.input] ?? 0), output.base),
              )}
              <small>{output.unit}</small>
            </output>
          </div>
        ))}
      </div>
    </div>
  );
}
function View({ view }: { view: InteractiveView }) {
  const id = useId();
  const { t } = useTranslation();
  const [version, setVersion] = useState(0);
  const rootRef = useRef<HTMLElement>(null);
  const jump = useArticleJump();
  return (
    <section
      className="ev-interactive"
      id={'activity-' + id}
      tabIndex={-1}
      ref={rootRef}
      aria-labelledby={id}
      data-interactive-kind={view.kind}
    >
      <header>
        <div className="ev-interactive-heading">
          <h2 id={id}>{view.title}</h2>
          <button
            type="button"
            className="ev-interactive-reset"
            onClick={() => setVersion((v) => v + 1)}
            title={t('blog.resetActivity')}
            aria-label={t('blog.resetActivity') + ' · ' + view.title}
          >
            <RotateCcw size={15} aria-hidden />
          </button>
        </div>
        {view.description && <p>{view.description}</p>}
      </header>
      <Fragment key={version}>
        {view.kind === 'explore' ? (
          <Explorer view={view} />
        ) : view.kind === 'checklist' ? (
          <Checklist view={view} />
        ) : (
          <Calculator view={view} />
        )}
      </Fragment>
      <footer>
        {view.source && <span>{view.source}</span>}
        <button
          type="button"
          className="ev-to-guide"
          onClick={() => {
            const source = rootRef.current;
            const host = source?.closest('.ar-col');
            if (!host || !source) return;
            const button = Array.from(host.querySelectorAll<HTMLButtonElement>('.ar-guide button[data-activity]')).find(
              (el) => el.getAttribute('aria-controls') === source.id,
            );
            if (!button) return;
            button.focus({ preventScroll: true });
            jump(button.closest<HTMLElement>('.ar-guide'));
          }}
        >
          {t('blog.toGuide')}
          <ArrowUp size={13} aria-hidden />
        </button>
      </footer>
    </section>
  );
}
export default function InteractiveBlock({ view }: { view?: unknown }) {
  const parsed = interactiveViewSchema.safeParse(view);
  if (!parsed.success)
    return (
      <div className="mdx-error" role="alert">
        Interactive · Invalid component data
      </div>
    );
  return <View key={JSON.stringify(parsed.data)} view={parsed.data} />;
}
