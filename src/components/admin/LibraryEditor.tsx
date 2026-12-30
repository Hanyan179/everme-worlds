import SectionPreviewFrame from './SectionPreviewFrame';
import { useSectionPreviewing } from './pageDraft';
import type { Library, LibraryItem, ResourceKind } from '@everme/api-types';
import { useQueryClient } from '@tanstack/react-query';
import { libraryAdminQuery, libraryQuery } from '@/data/profilePages';
import { useAdminT } from '@/i18n/admin-i18n';
import { AdminSelect } from './AdminFields';
import { AdminTextarea, AdminInput, AdminButton, AdminCheckbox } from './AdminGlass';
import AdminLoading from './AdminLoading';
import { move, replaceAt, usePageDraft } from './pageDraft';
import { RowActions, SaveBar } from './pageEditorKit';

const kinds: ResourceKind[] = ['article', 'book', 'link', 'resource'];

export default function LibraryEditor() {
  const previewing = useSectionPreviewing();
  const { t } = useAdminT();
  const qc = useQueryClient();
  const page = usePageDraft(libraryAdminQuery, '/api/admin/pages/library', (raw) => raw as Library, t('profile.saved'));
  if (page.isPending) return <AdminLoading />;
  if (!page.draft) return <p role="alert">{t('profile.readError')}</p>;
  if (previewing) return <SectionPreviewFrame value={{ section: 'library', items: page.draft.items }} />;
  const { items } = page.draft;
  const change = (index: number, patch: Partial<LibraryItem>) => page.set({ items: replaceAt(items, index, patch) });
  const add = () =>
    page.set({
      items: [
        ...items,
        { id: crypto.randomUUID(), kind: 'article', title: '', author: '', note: '', url: '', published: false },
      ],
    });
  return (
    <div className="adm-form pg-editor">
      <p className="adm-form-note">{t('profile.libraryHint')}</p>
      <fieldset className="profile-entries" disabled={page.saving}>
        {items.map((item, i) => (
          <fieldset className="profile-entry" key={item.id}>
            <legend>{item.title || t('profile.resource')}</legend>
            <div className="adm-field">
              <AdminSelect
                showLabel
                label={t('profile.type')}
                value={item.kind}
                options={kinds.map((k) => ({ value: k, label: t(`profile.kinds.${k}`) }))}
                onChange={(v) => change(i, { kind: v as ResourceKind })}
              />
            </div>
            {(['title', 'author', 'url', 'note'] as const).map((key) => (
              <label className="adm-field" key={key}>
                <span className="adm-caps">{t(`profile.${key}`)}</span>
                {key === 'note' ? (
                  <AdminTextarea
                    rows={2}
                    maxLength={1500}
                    value={item.note}
                    onChange={(e) => change(i, { note: e.target.value })}
                  />
                ) : (
                  <AdminInput
                    type={key === 'url' ? 'url' : 'text'}
                    maxLength={key === 'url' ? 2048 : 180}
                    value={item[key]}
                    onChange={(e) => change(i, { [key]: e.target.value })}
                  />
                )}
              </label>
            ))}
            <label className="profile-check">
              <AdminCheckbox
                checked={item.published}
                onCheckedChange={(checked) => change(i, { published: checked })}
              />
              {t('profile.publishResource')}
            </label>
            <RowActions
              index={i}
              length={items.length}
              name={item.title || t('profile.resource')}
              onMove={(by) => page.set({ items: move(items, i, by) })}
              onRemove={() => page.set({ items: items.filter((_, j) => j !== i) })}
            />
          </fieldset>
        ))}
        <AdminButton onClick={add}>{t('profile.addResource')}</AdminButton>
      </fieldset>
      <SaveBar
        dirty={page.dirty}
        saving={page.saving}
        onReset={page.reset}
        onSave={async () => {
          await page.save();
          await qc.invalidateQueries({ queryKey: libraryQuery.queryKey });
        }}
      />
    </div>
  );
}
