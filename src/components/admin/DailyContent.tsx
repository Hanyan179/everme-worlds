import { useAdminT } from '@/i18n/admin-i18n';
import type { DailyContent, DailyCoverage, DailyDevice } from '@everme/api-types';
import { AdminBadge, AdminButton, AdminInput, AdminSwitch, AdminTextarea } from './AdminGlass';
import { AdminSelect, AdminTimeField } from './AdminFields';

const devices = ['macbook', 'macStudio'] as const;
const statusKeys: DailyDevice[] = ['reported', 'noActivity', 'missing', 'unknown'];
function Coverage({ label, item }: { label: string; item: DailyCoverage }) {
  const { t } = useAdminT();
  const incomplete =
    item.status === 'missing' || item.status === 'unknown' || (item.status === 'reported' && !item.through);
  return (
    <div className="daily-device">
      <span className="adm-meta">{label}</span>
      <span>
        <AdminBadge tone={incomplete ? 'warning' : 'success'} size="sm">
          {t('daily.' + item.status)}
        </AdminBadge>
        {item.through ? (
          <span>{t('daily.through', { time: item.through })}</span>
        ) : item.status === 'reported' ? (
          <span>{t('daily.noTime')}</span>
        ) : null}
      </span>
    </div>
  );
}

// Deliberately no HTML, external embeds, Markdown renderer or clickable links.
function Prose({ text }: { text: string }) {
  return (
    <div className="daily-prose" dir="auto">
      <p>{text}</p>
    </div>
  );
}

export function DailyBody({ content, corrected = false }: { content: DailyContent; corrected?: boolean }) {
  const { t } = useAdminT();
  const { note } = content;
  const supplied = devices.filter(name => content[name].status !== 'unknown');
  return (
    <>
      <article className="daily-reading">
        <header>
          <h2>{t('daily.heading')}</h2>
          <div className="daily-inline">
            <span className="adm-meta">
              {t('daily.credit')}
              {corrected ? ' · ' + t('daily.editedLabel') : ''}
            </span>
            {content.noActivity && <AdminBadge tone="neutral">{t('daily.noActivity')}</AdminBadge>}
          </div>
        </header>
        <Prose text={content.body} />
        {note?.author ? (
          <section className="daily-postscript">
            <h3>{t('daily.journal')}</h3>
            <p className="adm-meta">{t('daily.by', { author: note.author })}</p>
            <Prose text={note.text} />
          </section>
        ) : note ? (
          <output className="daily-caution">{t('daily.uncertain')}</output>
        ) : null}
      </article>
      {(supplied.length > 0 || content.gaps.length > 0) && <section className="daily-coverage">
        <h3>{t('daily.coverage')}</h3>
        <div className="daily-devices">
          {supplied.map((name) => (
            <Coverage key={name} label={t('daily.' + name)} item={content[name]} />
          ))}
        </div>
        {content.gaps.length > 0 && (
          <div>
            <h4>{t('daily.gaps')}</h4>
            <ul>
              {Array.from(new Set(content.gaps)).map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
          </div>
        )}
      </section>}
    </>
  );
}

export function DailyEditFields({
  value,
  onChange,
}: {
  value: DailyContent;
  onChange: (content: DailyContent) => void;
}) {
  const { t } = useAdminT();
  const { note } = value;
  return (
    <>
      <label className="adm-field">
        <span>{t('daily.heading')}</span>
        <AdminTextarea
          aria-label={t('daily.heading')}
          required
          rows={9}
          value={value.body}
          onChange={(e) => onChange({ ...value, body: e.target.value })}
        />
      </label>
      <label className="daily-inline">
        <AdminSwitch
          aria-label={t('daily.noActivity')}
          checked={value.noActivity}
          onCheckedChange={(noActivity) => onChange({ ...value, noActivity })}
        />
        {t('daily.noActivity')}
      </label>
      {!note && (
        <div>
          <AdminButton type="button" onClick={() => onChange({ ...value, note: { author: null, text: '' } })}>
            {t('daily.separate')}
          </AdminButton>
        </div>
      )}
      {note && (
        <section className="adm-stack">
          <h3>{t('daily.journal')}</h3>
          {!note.author && <p className="adm-form-note">{t('daily.uncertain')}</p>}
          <label className="adm-field">
            <span>{t('daily.author')}</span>
            <AdminInput
              maxLength={60}
              value={note.author ?? ''}
              onChange={(e) => onChange({ ...value, note: { ...note, author: e.target.value || null } })}
            />
          </label>
          <label className="adm-field">
            <span>{t('daily.journalText')}</span>
            <AdminTextarea
              aria-label={t('daily.journalText')}
              rows={5}
              value={note.text}
              onChange={(e) => onChange({ ...value, note: { ...note, text: e.target.value } })}
            />
          </label>
          {!note.text && !note.author && (
            <div>
              <AdminButton type="button" size="sm" onClick={() => onChange({ ...value, note: null })}>
                {t('tasks.cancel')}
              </AdminButton>
            </div>
          )}
        </section>
      )}
      <details className="adm-stack" open={devices.some(name => value[name].status !== 'unknown') || value.gaps.length > 0}>
        <summary>{t('daily.coverage')}</summary>
        {devices.map((name) => {
          const row = value[name];
          const change = (next: DailyCoverage) => onChange({ ...value, [name]: next });
          const label = t('daily.' + name);
          return (
            <div className="daily-device-form" key={name}>
              <span>{label}</span>
              <AdminSelect
                label={t('daily.statusFor', { device: label })}
                options={statusKeys.map((status) => ({ value: status, label: t('daily.' + status) }))}
                value={row.status}
                onChange={(v) => {
                  const status = statusKeys.find((s) => s === v);
                  if (status)
                    change({ status, through: status === 'missing' || status === 'unknown' ? null : row.through });
                }}
              />
              {row.status !== 'missing' && row.status !== 'unknown' && (
                <AdminTimeField
                  label={t('daily.timeFor', { device: label })}
                  value={row.through ?? ''}
                  onChange={(through) => change({ ...row, through: through || null })}
                />
              )}
            </div>
          );
        })}
        <label className="adm-field">
          <span>{t('daily.gapLines')}</span>
          <AdminTextarea
            aria-label={t('daily.gapLines')}
            value={value.gaps.join('\n')}
            rows={3}
            onChange={(e) => onChange({ ...value, gaps: e.target.value.split('\n') })}
          />
        </label>
      </details>
    </>
  );
}
