import { useEffect, useRef, type ComponentPropsWithoutRef } from 'react';
import { useTranslation } from 'react-i18next';

interface Column {
  key: string;
  label: string;
  align?: 'left' | 'right';
}
interface DataTableProps {
  title?: string;
  columns?: Column[];
  rows?: Record<string, unknown>[];
  source?: string;
}

// Shared by Markdown, semantic HTML and the AI's structured table.
export function ArticleTable(props: ComponentPropsWithoutRef<'table'>) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      if (el.scrollWidth > el.clientWidth) el.tabIndex = 0;
      else el.removeAttribute('tabindex');
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    measure();
    return () => observer.disconnect();
  }, []);
  return (
    <section
      ref={scrollRef}
      className="article-table-scroll"
      aria-label={props['aria-label'] ?? t('common.reportTable')}
    >
      <table {...props} />
    </section>
  );
}

export function DataTable({ title, columns, rows, source }: DataTableProps) {
  const { t } = useTranslation();
  if (
    !Array.isArray(columns) ||
    !columns.length ||
    !columns.every((c) => typeof c.key === 'string' && typeof c.label === 'string') ||
    !Array.isArray(rows)
  ) {
    return <p className="mdx-chart-empty">{t('common.invalidReportData')}</p>;
  }
  return (
    <figure className="article-data-table">
      <ArticleTable aria-label={title ?? t('common.reportTable')}>
        {title && <caption>{title}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" data-align={c.align}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            // Read-only rows have no component state and may contain identical data.
            // oxlint-disable-next-line @eslint-react/no-array-index-key
            <tr key={i}>
              {columns.map((c) => {
                const v = row[c.key];
                return (
                  <td key={c.key} data-align={c.align ?? (typeof v === 'number' ? 'right' : undefined)}>
                    {typeof v === 'number' || typeof v === 'string' ? v : '—'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </ArticleTable>
      {source && <figcaption className="article-data-source">{source}</figcaption>}
    </figure>
  );
}
