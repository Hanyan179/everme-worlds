import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from './adminToast';
import type { ProductDocuments, Selection } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { jsonAuthHeaders } from '@/lib/authToken';
import { AdminButton } from './AdminGlass';
import ContentPicker, { useSelectedContent } from './ContentPicker';

export const emptyProductDocs: ProductDocuments = { introduction: null, related: [] };
export default function ProductDocumentsFields({
  name,
  summary,
  value,
  onChange,
  onBusyChange,
}: {
  name: string;
  summary: string;
  value: ProductDocuments;
  onChange: (v: ProductDocuments) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const { t } = useAdminT(),
    qc = useQueryClient();
  const [picker, setPicker] = useState<'intro' | 'related' | null>(null),
    [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const relatedIds = value.related ?? [];
  const selected: Selection[] = [...(value.introduction ? [value.introduction] : []), ...relatedIds].map((id) => ({
    kind: 'document',
    id,
  }));
  const resolved = useSelectedContent('product', selected);
  const byId = new Map(resolved.data?.map((d) => [d.id, d]));
  const docLink = (id: number) => {
    const doc = byId.get(id);
    return doc ? (
      <a className="adm-title-link" href={'/admin/posts/edit/' + id} target="_blank" rel="noopener noreferrer">
        {doc.title}
        {doc.status !== 'published' && ' · ' + t('curation.privateDoc')}
      </a>
    ) : (
      <span>{resolved.isFetching ? t('common.loading') : t('profile.unavailable')}</span>
    );
  };
  const create = async (file?: File) => {
    if (busy || !name.trim()) return;
    setBusy(true);
    onBusyChange?.(true);
    try {
      if (file && (file.size > 2 * 1024 * 1024 || !/\.(md|mdx|markdown)$/i.test(file.name))) throw new Error();
      const title = file ? file.name.replace(/\.(md|mdx|markdown)$/i, '') : name.trim();
      const content = file ? await file.text() : summary.trim() || '# ' + title;
      const response = await fetch(file ? '/api/admin/posts/import' : '/api/admin/posts', {
        method: 'POST',
        headers: jsonAuthHeaders(),
        body: JSON.stringify({
          title,
          content,
          format: file?.name.toLowerCase().endsWith('.mdx') ? 'mdx' : 'markdown',
          ...(file ? {} : { status: 'draft' }),
        }),
      });
      if (!response.ok) throw new Error();
      const body = (await response.json()) as { data: { id: number } };
      if (!Number.isSafeInteger(body.data.id)) throw new Error();
      const id = body.data.id;
      if (!value.introduction) onChange({ ...value, introduction: id, related: relatedIds.filter((x) => x !== id) });
      else if (value.introduction !== id && !relatedIds.includes(id))
        onChange({ ...value, related: [...relatedIds, id] });
      await qc.invalidateQueries({ queryKey: ['admin', 'content-options'] });
      toast.success(t('curation.draftCreated'));
    } catch {
      toast.error(t('curation.importError'));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      if (input.current) input.current.value = '';
    }
  };
  return (
    <fieldset className="profile-entry" disabled={busy}>
      <legend>{t('curation.introduction')}</legend>
      {value.introduction && (
        <div className="selection-current">
          {docLink(value.introduction)}
          <AdminButton
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => onChange({ ...value, introduction: null })}
          >
            {t('curation.unlink')}
          </AdminButton>
        </div>
      )}
      <div className="selection-tools">
        <AdminButton onClick={() => setPicker(picker === 'intro' ? null : 'intro')}>
          {t('curation.chooseIntro')}
        </AdminButton>
        {!value.introduction && (
          <AdminButton disabled={!name.trim()} onClick={() => void create()}>
            {t('curation.newIntro')}
          </AdminButton>
        )}
        <AdminButton disabled={!name.trim() || relatedIds.length >= 100} onClick={() => input.current?.click()}>
          {t('curation.importFile')}
        </AdminButton>
        <input
          hidden
          ref={input}
          type="file"
          accept=".md,.mdx,.markdown"
          aria-label={t('curation.importFile')}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) void create(file);
          }}
        />
      </div>
      <p className="adm-form-note">{t('curation.docHint')}</p>
      {picker === 'intro' && (
        <ContentPicker
          key="intro"
          single
          scope="product"
          excluded={[]}
          max={1}
          onAdd={([doc]) => {
            if (doc) {
              onChange({ introduction: doc.id, related: relatedIds.filter((id) => id !== doc.id) });
              setPicker(null);
            }
          }}
        />
      )}
      <h3 className="sf-group-h">{t('curation.related')}</h3>
      {relatedIds.map((id) => (
        <div className="selection-current" key={id}>
          {docLink(id)}
          <AdminButton
            size="sm"
            variant="ghost"
            type="button"
            onClick={() => onChange({ ...value, related: relatedIds.filter((x) => x !== id) })}
          >
            {t('curation.unlink')}
          </AdminButton>
        </div>
      ))}
      <AdminButton onClick={() => setPicker(picker === 'related' ? null : 'related')}>
        {t('curation.linkDocs')}
      </AdminButton>
      {picker === 'related' && (
        <ContentPicker
          key="related"
          scope="product"
          excluded={selected}
          max={100 - relatedIds.length}
          onAdd={(docs) => {
            onChange({ ...value, related: [...relatedIds, ...docs.map((d) => d.id)] });
            setPicker(null);
          }}
        />
      )}
    </fieldset>
  );
}
