import { useState } from 'react';
import { useAdminT } from '@/i18n/admin-i18n';
import {
  AdminButton,
  AdminCheckbox,
  AdminDialog,
  AdminDialogContent,
  AdminDialogTitle,
  AdminDialogDescription,
  AdminDialogHeader,
  AdminDialogFooter,
} from './AdminGlass';
import type { MetadataSuggestion } from './metadataSuggestion';

interface Props {
  suggestion: MetadataSuggestion;
  keepTitle: boolean;
  onApply: (fields: Partial<MetadataSuggestion>) => void;
  onClose: () => void;
}

export default function MetadataReview({ suggestion, keepTitle, onApply, onClose }: Props) {
  const { t } = useAdminT();
  const [selected, setSelected] = useState({
    title: !keepTitle && !!suggestion.title,
    summary: true,
    tags: suggestion.tags.length > 0,
  });
  const fields = [
    { key: 'title', label: t('editor.titleLabel'), text: suggestion.title },
    { key: 'summary', label: t('editor.summary.label'), text: suggestion.summary },
    { key: 'tags', label: t('nav.tags'), text: suggestion.tags.join(' · ') },
  ] as const;
  return (
    <AdminDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <AdminDialogContent>
        <AdminDialogHeader>
          <AdminDialogTitle>{t('editor.summary.review')}</AdminDialogTitle>
          <AdminDialogDescription>{t('editor.summary.reviewHint')}</AdminDialogDescription>
        </AdminDialogHeader>
        <div className="adm-stack">
          {fields
            .filter((field) => field.text)
            .map(({ key, label, text }) => (
              <label key={key} className="flex items-start gap-3">
                <AdminCheckbox
                  aria-label={label}
                  checked={selected[key]}
                  onCheckedChange={(checked) => setSelected((current) => ({ ...current, [key]: checked }))}
                />
                <span className="min-w-0 wrap-anywhere whitespace-pre-wrap">
                  <b className="block">{label}</b>
                  {text}
                </span>
              </label>
            ))}
        </div>
        <AdminDialogFooter>
          <AdminButton onClick={onClose}>{t('profile.worlds.cancel')}</AdminButton>
          <AdminButton
            variant="primary"
            disabled={!Object.values(selected).some(Boolean)}
            onClick={() =>
              onApply({
                title: selected.title ? suggestion.title : undefined,
                summary: selected.summary ? suggestion.summary : undefined,
                tags: selected.tags ? suggestion.tags : undefined,
              })
            }
          >
            {t('writing.apply')}
          </AdminButton>
        </AdminDialogFooter>
      </AdminDialogContent>
    </AdminDialog>
  );
}
