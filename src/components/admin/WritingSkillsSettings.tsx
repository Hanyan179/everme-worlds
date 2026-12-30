import { useAdminT } from '@/i18n/admin-i18n';
import { skillSize } from '@/lib/skillDocument';
import type { StyleEditor } from './useWritingStyles';
import { AdminInput, AdminSwitch, AdminTextarea } from './AdminGlass';
import { AdminSelect } from './AdminFields';
export function WritingSkillFields({ editor }: { editor: StyleEditor }) {
  const { t } = useAdminT();
  const { current: item, styles, update } = editor;
  if (!item) return null;
  const bytes = skillSize(item.instructions);
  return (
    <>
      <div className="sl-pair">
        <AdminSelect
          showLabel
          label={t('skills.choose')}
          value={item.id}
          options={styles.map((s) => ({ value: s.id, label: '@' + (s.name || t('skills.unnamed')) }))}
          onChange={editor.select}
          disabled={editor.busy}
        />
        <label className="sl-field">
          <span>{t('skills.name')}</span>
          <AdminInput
            readOnly={editor.conflict}
            maxLength={48}
            value={item.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
      </div>
      <label className="sl-field">
        <span>
          {t('skills.instructions')}
          <small aria-hidden>{t('skills.length', { bytes: bytes.toLocaleString() })}</small>
        </span>
        <AdminTextarea
          readOnly={editor.conflict}
          rows={10}
          value={item.instructions}
          aria-label={t('skills.instructions')}
          aria-invalid={bytes > 24000}
          onChange={(e) => update({ instructions: e.target.value })}
        />
      </label>
      <div className="sl-checks">
        <label>
          <span>{t('skills.enabled')}</span>
          <AdminSwitch
            checked={item.enabled}
            aria-label={t('skills.enabled')}
            disabled={editor.busy || editor.conflict}
            onCheckedChange={(enabled) => update({ enabled })}
          />
        </label>
        <label>
          <span>{t('skills.tools')}</span>
          <AdminSwitch
            checked={item.tools}
            aria-label={t('skills.tools')}
            disabled={editor.busy || editor.conflict}
            onCheckedChange={(tools) => update({ tools })}
          />
        </label>
      </div>
    </>
  );
}
