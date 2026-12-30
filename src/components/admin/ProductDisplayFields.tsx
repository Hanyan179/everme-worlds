import { useId, type ReactNode } from 'react';
import type { ProductKind, ProductShowcase } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminSelect } from './AdminFields';
import { AdminTextarea, AdminInput, AdminButton, AdminSwitch } from './AdminGlass';
import { RowActions } from './pageEditorKit';
import { move, replaceAt } from './pageDraft';
import { Link2 } from 'lucide-react';

const kinds: ProductKind[] = ['enterprise', 'personal', 'interactive'];
const empty: ProductShowcase = { kind: 'personal', summary: '', links: [], published: false };

export default function ProductDisplayFields({
  value,
  mode = 'basic',
  nameField,
  tagField,
  onChange,
}: {
  value: ProductShowcase | null | undefined;
  mode?: 'basic' | 'links';
  nameField?: ReactNode;
  tagField?: ReactNode;
  onChange: (v: ProductShowcase) => void;
}) {
  const { t } = useAdminT();
  const fieldsId = useId();
  const data = value ?? empty;
  const update = (patch: Partial<ProductShowcase>) => onChange({ ...data, ...patch });
  if (mode === 'links')
    return (
      <div className="adm-stack project-links">
        {!data.links.length && (
          <div className="project-blank">
            <Link2 size={25} aria-hidden />
            <strong>{t('projects.noLinks')}</strong>
            <p>{t('projects.linkHint')}</p>
          </div>
        )}
        {data.links.map((link, j) => (
          // eslint-disable-next-line @eslint-react/no-array-index-key -- controlled links have no persisted identifier
          <div className="project-link-line" key={j}>
            {(['label', 'url'] as const).map((k) => (
              <label key={k} className="adm-field">
                <span className="adm-caps">{t('profile.' + k)}</span>
                <AdminInput
                  type={k === 'url' ? 'url' : 'text'}
                  value={link[k]}
                  onChange={(e) => update({ links: replaceAt(data.links, j, { [k]: e.target.value }) })}
                />
              </label>
            ))}
            <RowActions
              index={j}
              length={data.links.length}
              name={link.label || t('profile.kinds.link')}
              onMove={(by) => update({ links: move(data.links, j, by) })}
              onRemove={() => update({ links: data.links.filter((_, k) => k !== j) })}
            />
          </div>
        ))}
        <div>
          <AdminButton onClick={() => update({ links: [...data.links, { label: '', url: '' }] })}>
            {t('profile.addLink')}
          </AdminButton>
        </div>
      </div>
    );
  return (
    <div className="project-info">
      <div className="project-pair">
        {nameField}
        <AdminSelect
          showLabel
          label={t('profile.type')}
          value={data.kind}
          options={kinds.map((k) => ({ value: k, label: t('profile.kinds.' + k) }))}
          onChange={(v) => update({ kind: v as ProductKind })}
        />
      </div>
      {tagField}
      <label className="adm-field" htmlFor={fieldsId + '-summary'}>
        <span className="project-label">
          <span>{t('profile.summary')}</span>
          <span className="adm-meta">{data.summary.length} / 1500</span>
        </span>
        <AdminTextarea
          id={fieldsId + '-summary'}
          aria-label={t('profile.summary')}
          rows={4}
          maxLength={1500}
          value={data.summary}
          onChange={(e) => update({ summary: e.target.value })}
        />
      </label>
      <label className="project-visibility" htmlFor={fieldsId + '-visibility'}>
        <span>
          <strong>{t('profile.publishProduct')}</strong>
          <small>{t('projects.publicHint')}</small>
        </span>
        <AdminSwitch
          id={fieldsId + '-visibility'}
          aria-label={t('profile.publishProduct')}
          checked={data.published}
          onCheckedChange={(published) => update({ published })}
        />
      </label>
    </div>
  );
}
