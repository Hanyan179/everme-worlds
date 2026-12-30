import SectionPreviewFrame from './SectionPreviewFrame';
import { useSectionPreviewing } from './pageDraft';
import { useState } from 'react';
import type { Perspectives } from '@everme/api-types';
import { useAdminT } from '@/i18n/admin-i18n';
import { perspectivesQuery } from '@/data/profilePages';
import { move, usePageDraft } from './pageDraft';
import { RowActions, SaveBar } from './pageEditorKit';
import { AdminButton, AdminCheckbox } from './AdminGlass';
import AdminLoading from './AdminLoading';
import { AdminSelect } from './AdminFields';
import ContentPicker, { selectionKey, useSelectedContent } from './ContentPicker';

export default function PerspectivesEditor() {
  const previewing = useSectionPreviewing();
  const { t } = useAdminT();
  const page = usePageDraft(
    perspectivesQuery,
    '/api/admin/pages/perspectives',
    (raw) => raw as Perspectives,
    t('profile.saved'),
  );
  const items = page.draft?.items ?? [];
  const resolved = useSelectedContent('perspectives', items);
  const [chosenCategory, setChosenCategory] = useState('');
  const [marked, setMarked] = useState<string[]>([]);
  if (page.isPending) return <AdminLoading />;
  if (!page.draft) return <p role="alert">{t('profile.readError')}</p>;
  if (previewing) return <SectionPreviewFrame value={{ section: 'perspectives', items }} />;
  const byId = new Map(resolved.data?.map((item) => [selectionKey(item), item]));
  const categoryNames = Array.from(new Set((resolved.data ?? []).map((i) => i.category ?? '').sort()));
  const activeCategory = categoryNames.some((name) => JSON.stringify(name) === chosenCategory) ? chosenCategory : '';
  return (
    <div className="adm-form pg-editor">
      <fieldset className="profile-entries" disabled={page.saving}>
        <legend className="sf-group-h">{t('curation.sourceContent')}</legend>
        <ContentPicker
          scope="perspectives"
          excluded={items}
          max={Math.max(0, 100 - items.length)}
          onAdd={(rows) => page.set({ items: [...items, ...rows.map(({ kind, id }) => ({ kind, id }))] })}
        />
      </fieldset>
      <fieldset className="profile-entries" disabled={page.saving}>
        <legend className="sf-group-h">{t('curation.selection', { count: items.length })}</legend>
        {categoryNames.length > 1 && (
          <div className="adm-field">
            <AdminSelect
              showLabel
              label={t('curation.selectedCategory')}
              value={activeCategory}
              onChange={setChosenCategory}
              options={[
                { value: '', label: t('curation.allCategories') },
                ...categoryNames.map((name) => ({
                  value: JSON.stringify(name),
                  label: name || t('curation.uncategorized'),
                })),
              ]}
            />
          </div>
        )}
        {items.length === 0 && <p className="adm-form-note">{t('curation.emptySelection')}</p>}
        {items.length > 0 && (
          <AdminButton
            disabled={!marked.length}
            onClick={() => {
              page.set({ items: items.filter((item) => !marked.includes(selectionKey(item))) });
              setMarked([]);
            }}
          >
            {t('curation.removeSelected', { count: marked.length })}
          </AdminButton>
        )}
        {items.map((item, i) => {
          const key = selectionKey(item),
            match = byId.get(key),
            title = match?.title ?? (resolved.isPending ? t('common.loading') : t('profile.unavailable'));
          if (activeCategory && JSON.stringify(match?.category ?? '') !== activeCategory) return null;
          return (
            <div key={key} className="adm-row">
              <label className="selection-choice adm-row-main">
                <AdminCheckbox
                  size="sm"
                  checked={marked.includes(key)}
                  onCheckedChange={(checked) => setMarked(checked ? [...marked, key] : marked.filter((x) => x !== key))}
                />
                <span>
                  <b>{title}</b>
                  <small>
                    {t('profile.kinds.' + item.kind)}
                    {match?.category && ' · ' + match.category}
                  </small>
                </span>
              </label>
              <RowActions
                index={i}
                length={items.length}
                name={title}
                onMove={(by) => page.set({ items: move(items, i, by) })}
                onRemove={() => {
                  page.set({ items: items.filter((_, j) => i !== j) });
                  setMarked(marked.filter((x) => x !== key));
                }}
              />
            </div>
          );
        })}
        {resolved.isError && <p role="alert">{t('profile.readError')}</p>}
      </fieldset>
      <SaveBar
        dirty={page.dirty}
        saving={page.saving}
        onReset={page.reset}
        onSave={() => page.save()}
        cleanLabel={t('profile.saved')}
      />
    </div>
  );
}
