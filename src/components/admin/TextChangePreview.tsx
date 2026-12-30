import { useAdminT } from '@/i18n/admin-i18n';
import type { WritingSelection } from './manuscriptSelection';

/** Plain text only: generated HTML is never interpreted while reviewing prose. */
export function TextChangePreview({
  selection,
  replacement,
}: {
  selection: WritingSelection;
  replacement: readonly string[];
}) {
  const { t } = useAdminT();
  return (
    <div className="writing-text-comparison">
      <section aria-label={t('writing.reviewBefore')}>
        <strong>{t('writing.reviewBefore')}</strong>
        {selection.preservedComponents > 0 && (
          <p className="writing-selection-scope">{t('writing.reviewPreserveComponents')}</p>
        )}
        <div className="writing-text-column">
          {selection.blocks.map((block) => (
            <p key={block.from} data-block-type={block.type}>
              {block.text}
            </p>
          ))}
        </div>
      </section>
      <section aria-label={t('writing.reviewAfter')}>
        <strong>{t('writing.reviewAfter')}</strong>
        <div className="writing-text-column">
          {selection.blocks.map((block, index) => (
            <p
              key={block.from}
              data-block-type={block.type}
              data-changed={block.text !== replacement[index] || undefined}
            >
              {replacement[index]}
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}
