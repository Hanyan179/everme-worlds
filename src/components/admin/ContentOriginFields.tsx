import { useId } from 'react';
import './ContentOriginFields.css';
import type { ContentOrigin, OriginPlatform } from '@everme/api-types';
import { originIcons } from '@/components/common/contentOrigins';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminSelect } from './AdminFields';
import { AdminCheckbox, AdminInput } from './AdminGlass';

const platforms: OriginPlatform[] = ['site', 'x', 'feishu', 'douyin', 'xiaohongshu', 'other'];

export default function ContentOriginFields({
  value,
  onChange,
  label,
}: {
  value: ContentOrigin | null | undefined;
  label?: string;
  onChange: (value: ContentOrigin | null) => void;
}) {
  const { t } = useAdminT();
  const urlId = useId();
  const showId = useId();
  const fieldLabel = label ?? t('origin.label');
  const hasUrl = Boolean(value?.url?.trim());
  return (
    <div className="adm-origin-fields">
      <AdminSelect
        showLabel
        size="md"
        label={fieldLabel}
        value={value?.platform ?? ''}
        onChange={(key) => onChange(key ? { platform: key as OriginPlatform, url: null, show_url: false } : null)}
        options={[
          { value: '', label: t('origin.unknown') },
          ...platforms.map((key) => ({
            value: key,
            label: t(`origin.platform.${key}`),
            icon: originIcons[key],
          })),
        ]}
      />
      {value && (
        <>
          <div className="adm-field">
            <label htmlFor={urlId} className="adm-select-field-label">
              {t('origin.url')}
            </label>
            <AdminInput
              id={urlId}
              size="md"
              type="url"
              placeholder="https://"
              value={value.url ?? ''}
              onChange={(event) => {
                const url = event.target.value;
                onChange({ ...value, url: url || null, show_url: Boolean(url.trim()) && !!value.show_url });
              }}
            />
          </div>
          <label
            htmlFor={showId}
            className="adm-origin-visibility adm-checkbox-row"
            data-disabled={!hasUrl || undefined}
          >
            <AdminCheckbox
              id={showId}
              size="sm"
              checked={!!value.show_url}
              disabled={!hasUrl}
              onCheckedChange={(checked) => onChange({ ...value, show_url: checked })}
            />
            <span>{t('origin.showUrl')}</span>
          </label>
        </>
      )}
    </div>
  );
}
