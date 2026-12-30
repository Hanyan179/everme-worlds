import { useTabDraft } from '@/components/admin/useTabDraft';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { toast } from './adminToast';
import {
  adminBrandingQueryOptions,
  brandingQueryOptions,
  useAdminBranding,
  type BrandingConfig,
} from '@/data/branding';
import { authHeaders, jsonAuthHeaders } from '@/lib/authToken';
import { useAdminT } from '@/i18n/admin-i18n';
import SystemLogo from '@/components/common/SystemLogo';
import { useManuscriptImageSource } from '@/contexts/manuscriptMedia';
import { useAuth } from '@/contexts/auth';
import { ADMIN_ICON_DEFAULTS, ADMIN_ICON_OPTIONS, resolveIconId, type AdminIconKey } from './adminIconRegistry';
import { AdminIconPreview } from './adminIcons';
import {
  AdminAccordion,
  AdminAccordionContent,
  AdminAccordionItem,
  AdminAccordionTrigger,
  AdminButton,
} from './AdminGlass';
import { AdminSelect } from './AdminFields';
import UnsavedGuard from './UnsavedGuard';
import './BrandingSettings.css';

type ImageKey = 'avatar_url' | 'logo_url' | 'favicon_url';
const IMAGE_KEYS: ImageKey[] = ['avatar_url', 'logo_url', 'favicon_url'];
const ICON_KEYS = Object.keys(ADMIN_ICON_DEFAULTS) as AdminIconKey[];
const FORMATS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

export default function BrandingSettings() {
  const { t } = useAdminT();
  const { user } = useAuth();
  const query = useAdminBranding();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [edited, setEdited, draftUnavailable] = useTabDraft<BrandingConfig | null>('branding', null);
  const [uploading, setUploading] = useState<ImageKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const draft = edited ?? query.data;
  const dirty = edited !== null && JSON.stringify(edited) !== JSON.stringify(query.data);
  const busy = saving || uploading !== null;
  const name = user?.displayName ?? user?.name ?? 'Everme';

  const patch = (value: Partial<BrandingConfig>) => {
    if (draft) setEdited({ ...draft, ...value });
  };

  async function upload(key: ImageKey, file: File) {
    if (!draft) return;
    const extension = FORMATS[file.type];
    if (!extension || file.size > 4 * 1024 * 1024) {
      toast.error(t('branding.invalidImage'));
      return;
    }
    setUploading(key);
    try {
      const bitmap = await createImageBitmap(file);
      const valid = bitmap.width >= 16 && bitmap.height >= 16 && bitmap.width <= 4096 && bitmap.height <= 4096;
      bitmap.close();
      if (!valid) throw new Error(t('branding.invalidDimensions'));
      const form = new FormData();
      form.append('file', file, `branding.${extension}`);
      const response = await fetch('/api/admin/upload', { method: 'POST', headers: authHeaders(), body: form });
      if (!response.ok) throw new Error(t('branding.uploadFailed'));
      const result = (await response.json()) as { url?: string };
      const url = result.url?.split('#')[0];
      if (!url?.startsWith('/uploads/')) throw new Error(t('branding.uploadFailed'));
      setEdited({ ...draft, [key]: url });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('branding.uploadFailed'));
    } finally {
      setUploading(null);
    }
  }

  async function save() {
    if (!draft || busy) return;
    setSaving(true);
    try {
      const { revision, ...fields } = draft;
      const response = await fetch('/api/admin/site/branding', {
        method: 'PUT',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({ ...fields, expected_revision: revision }),
      });
      if (response.status === 409) {
        setConflict(true);
        return;
      }
      if (!response.ok) throw new Error(t('branding.saveFailed'));
      const saved = (await response.json()) as BrandingConfig;
      queryClient.setQueryData(adminBrandingQueryOptions.queryKey, saved);
      const { navigation_icons: _, ...publicFields } = saved;
      queryClient.setQueryData(brandingQueryOptions.queryKey, publicFields);
      setEdited(null);
      setConflict(false);
      await router.invalidate();
      toast.success(t('branding.saved'));
    } catch {
      toast.error(t('branding.saveFailed'));
    } finally {
      setSaving(false);
    }
  }

  async function reload() {
    const result = await query.refetch();
    if (result.data && !result.isError) {
      setEdited(null);
      setConflict(false);
    }
  }

  return (
    <section className="adm-branding" aria-labelledby="branding-heading">
      <div className="adm-branding-intro">
        <h2 id="branding-heading">{t('branding.title')}</h2>
        <p>{t('branding.description')}</p>
      </div>
      {query.isPending ? (
        <p>{t('branding.loading')}</p>
      ) : query.isError || !draft ? (
        <div role="alert">
          <p>{t('branding.loadFailed')}</p>
          <AdminButton type="button" onClick={() => void reload()}>
            {t('branding.retry')}
          </AdminButton>
        </div>
      ) : (
        <>
          <p className="adm-branding-hint">{t('branding.publicImages')}</p>
          <div className="adm-branding-assets">
            {IMAGE_KEYS.map((key) => (
              <BrandImageField
                key={key}
                imageKey={key}
                value={draft[key]}
                name={name}
                busy={busy}
                uploading={uploading === key}
                onUpload={(file) => void upload(key, file)}
                onRemove={() => patch({ [key]: null })}
              />
            ))}
          </div>
          <AdminAccordion variant="tiles" defaultValue={[]} className="w-full adm-branding-accordion">
            <AdminAccordionItem value="navigation">
              <AdminAccordionTrigger>{t('branding.navigation')}</AdminAccordionTrigger>
              <AdminAccordionContent keepMounted>
                <p className="adm-branding-hint">{t('branding.navigationDescription')}</p>
                <div className="adm-branding-icon-grid">
                  {ICON_KEYS.map((key) => {
                    const value = draft.navigation_icons[key] ?? '';
                    const iconId = resolveIconId(value, ADMIN_ICON_DEFAULTS[key]);
                    const label = t(
                      key in { personalization: 1, siteSettings: 1, accounts: 1, viewSite: 1 }
                        ? `sidebar.${key}`
                        : key === 'logout'
                          ? 'layout.logout'
                          : `nav.${key}`,
                    );
                    return (
                      <div className="adm-branding-icon-row" key={key}>
                        <label htmlFor={`branding-icon-${key}`}>{label}</label>
                        <AdminIconPreview iconId={iconId} />
                        <AdminSelect
                          id={`branding-icon-${key}`}
                          label={label}
                          disabled={busy}
                          value={value}
                          onChange={(value) => {
                            const next = { ...draft.navigation_icons };
                            if (value) next[key] = value;
                            else delete next[key];
                            patch({ navigation_icons: next });
                          }}
                          options={[
                            { value: '', label: t('branding.defaultIcon') },
                            ...Object.keys(ADMIN_ICON_OPTIONS).map((id) => ({
                              value: id,
                              label: t(`branding.icons.${id}`),
                            })),
                          ]}
                        />
                      </div>
                    );
                  })}
                </div>
              </AdminAccordionContent>
            </AdminAccordionItem>
          </AdminAccordion>
          {conflict && (
            <div className="adm-branding-conflict" role="alert">
              <p>{t('branding.conflict')}</p>
              <AdminButton type="button" onClick={() => void reload()} disabled={busy}>
                {t('branding.reload')}
              </AdminButton>
            </div>
          )}
          <div className="adm-branding-actions">
            <span>
              {dirty ? t(draftUnavailable ? 'branding.unsaved' : 'common.applyDraft') : t('branding.savedHint')}
            </span>
            <AdminButton
              type="button"
              disabled={!dirty || busy}
              onClick={() => {
                setEdited(null);
                setConflict(false);
              }}
            >
              {t('branding.reset')}
            </AdminButton>
            <AdminButton
              type="button"
              variant="primary"
              loading={saving}
              disabled={!dirty || busy || conflict}
              onClick={() => void save()}
            >
              {saving ? t('branding.saving') : t('branding.save')}
            </AdminButton>
          </div>
          <UnsavedGuard dirty={dirty && draftUnavailable} />
        </>
      )}
    </section>
  );
}

function BrandImageField({
  imageKey,
  value,
  name,
  busy,
  uploading,
  onUpload,
  onRemove,
}: {
  imageKey: ImageKey;
  value: string | null;
  name: string;
  busy: boolean;
  uploading: boolean;
  onUpload: (file: File) => void;
  onRemove: () => void;
}) {
  const { t } = useAdminT();
  const inputRef = useRef<HTMLInputElement>(null);
  const source = useManuscriptImageSource(value ?? undefined, true);
  const title = t(`branding.${imageKey}`);
  return (
    <div className="adm-branding-asset">
      <div className="adm-branding-preview" data-avatar={imageKey === 'avatar_url' || undefined}>
        {imageKey === 'avatar_url' ? (
          value ? (
            <img src={source} alt="" />
          ) : (
            <span>{name.slice(0, 1).toUpperCase()}</span>
          )
        ) : (
          <SystemLogo src={source} />
        )}
      </div>
      <div className="adm-branding-asset-copy">
        <h3>{title}</h3>
        <p>{t(`branding.${imageKey}Hint`)}</p>
        <div className="adm-branding-asset-actions">
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            aria-label={t('branding.uploadNamed', { name: title })}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) onUpload(file);
              event.target.value = '';
            }}
          />
          <AdminButton
            type="button"
            size="sm"
            loading={uploading}
            disabled={busy}
            aria-label={t('branding.uploadNamed', { name: title })}
            onClick={() => inputRef.current?.click()}
          >
            {uploading ? t('branding.uploading') : t('branding.upload')}
          </AdminButton>
          {value && (
            <AdminButton
              type="button"
              size="sm"
              disabled={busy}
              aria-label={t('branding.removeNamed', { name: title })}
              onClick={onRemove}
            >
              {t('branding.remove')}
            </AdminButton>
          )}
        </div>
      </div>
    </div>
  );
}
