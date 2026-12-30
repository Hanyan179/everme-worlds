import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ChevronLeft, ChevronRight, ChevronDown, Search } from 'lucide-react';
import type { ProjectEvent } from '@everme/api-types';
import './ProjectEvidence.css';

const pageSize = 12;
const undated = '-';

function citationLink(source: string) {
  if (!/^https?:\/\/\S+$/i.test(source)) return;
  try {
    const url = new URL(source);
    if (!url.username && !url.password) return url;
  } catch {
    return undefined;
  }
}

function Citation({ source, matches }: { source: string; matches: boolean }) {
  const { t } = useTranslation();
  // Keep prose as written. A list made entirely of URLs can open one source
  // at a time, e.g. a revision and the guide that describes it.
  const parts = [...new Set(source.trim().split(/\s+·\s+|\r?\n/))];
  const links = parts.map(citationLink);
  if (links.every((link) => link !== undefined))
    return (
      <span className="evidence-links">
        {links.map((link, i) => {
          const last = link.pathname.split('/').filter(Boolean).at(-1) ?? '';
          const label = /^[a-f0-9]{32,64}$/i.test(last) ? last.slice(0, 8) : last;
          return (
            <a
              key={parts[i]}
              className="evidence-link"
              href={link.href}
              rel="noopener noreferrer"
              target="_blank"
              title={parts[i]}
            >
              <span>{matches ? parts[i] : link.host + (links.length > 1 && label ? ' · ' + label : '')}</span>
              <ArrowUpRight size={13} aria-hidden />
            </a>
          );
        })}
      </span>
    );
  if (source.length < 36) return <small>{source}</small>;
  return (
    <details className="evidence-note" open={matches}>
      <summary>
        {t('worlds.story.citation')}
        <ChevronDown size={13} aria-hidden />
      </summary>
      <small>{source}</small>
    </details>
  );
}

interface EvidenceProps {
  events: ProjectEvent[];
  positions: Map<string, number>;
  id: string;
}

export function ProjectEvidence({ events, positions, id }: EvidenceProps) {
  const { t } = useTranslation();
  const pageKey = 'evidence/' + id;
  const [page, setPage] = useState(() => positions.get(pageKey) ?? 0);
  const [year, setYear] = useState('');
  const [query, setQuery] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const turnRef = useRef(false);
  const needle = query.trim().toLocaleLowerCase();
  const index = useMemo(() => {
    const years = new Map<string, number>();
    const rows = events.map(({ occurred, fact, source }, i) => {
      const y = occurred.slice(0, 4) || undated;
      years.set(y, (years.get(y) ?? 0) + 1);
      return {
        y,
        occurred,
        fact,
        source,
        key: i + '-' + occurred,
        text: (occurred + ' ' + fact + ' ' + source).toLocaleLowerCase(),
      };
    });
    return { years, rows };
  }, [events]);
  const rows = index.rows.filter((e) => (!year || year === e.y) && (!needle || e.text.includes(needle)));
  const pages = Math.ceil(rows.length / pageSize);
  const current = Math.min(page, Math.max(0, pages - 1));
  const first = current * pageSize;
  const range = (n: number) => String(n * pageSize + 1) + '–' + Math.min(rows.length, (n + 1) * pageSize);
  const turn = (n: number, changedFilter = false) => {
    if (!changedFilter) turnRef.current = true;
    // Only the number of an unfiltered spread survives a close, never a search term.
    positions.set(pageKey, changedFilter || year || needle ? 0 : n);
    setPage(n);
  };
  useLayoutEffect(() => {
    if (!turnRef.current) return;
    turnRef.current = false;
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [page]);

  return (
    <section className="project-evidence" data-filtered={Boolean(year || needle)}>
      <h3 ref={headingRef} tabIndex={-1}>
        {t('worlds.story.events')}
        {events.length > 6 && (
          <output aria-live="polite">
            {year || needle ? rows.length + ' / ' : ''}
            {events.length}
          </output>
        )}
      </h3>
      {events.length > 6 && (
        <search className="evidence-filters" aria-label={t('worlds.story.events')}>
          <label>
            <Search size={16} aria-hidden />
            <input
              type="search"
              value={query}
              placeholder={t('worlds.story.findEvent')}
              aria-label={t('worlds.story.findEvent')}
              onChange={(e) => {
                setQuery(e.target.value);
                turn(0, true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && query && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  setQuery('');
                  turn(0, true);
                }
              }}
            />
          </label>
          {index.years.size > 1 && (
            <select
              aria-label={t('worlds.story.allYears')}
              value={year}
              onChange={(e) => {
                setYear(e.target.value);
                turn(0, true);
              }}
            >
              <option value="">{t('worlds.story.allYears')}</option>
              {[...index.years].map(([y, n]) => (
                <option value={y} key={y}>
                  {y === undated ? t('worlds.story.undated') : y} · {n}
                </option>
              ))}
            </select>
          )}
        </search>
      )}
      {!rows.length && <output>{t('worlds.studio.none')}</output>}
      {pages > 1 && (
        <nav className="evidence-pages" aria-label={t('worlds.story.events')}>
          <button
            type="button"
            disabled={current === 0}
            onClick={() => turn(current - 1)}
            aria-label={t('worlds.previous')}
          >
            <ChevronLeft size={16} />
          </button>
          <select
            aria-label={t('worlds.story.eventRange')}
            value={current}
            onChange={(e) => turn(Number(e.target.value))}
          >
            {Array.from({ length: pages }, (_, n) => (
              <option key={range(n)} value={n}>
                {range(n)}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={current + 1 === pages}
            onClick={() => turn(current + 1)}
            aria-label={t('worlds.next')}
          >
            <ChevronRight size={16} />
          </button>
        </nav>
      )}
      <ol className="personal-steps" start={first + 1}>
        {rows.slice(first, first + pageSize).map(({ occurred, fact, source, key }) => (
          <li key={key}>
            {occurred && <time>{occurred}</time>}
            <p>{fact}</p>
            {source && <Citation source={source} matches={!!needle && source.toLocaleLowerCase().includes(needle)} />}
          </li>
        ))}
      </ol>
      {current + 1 < pages && (
        <button className="evidence-next" type="button" onClick={() => turn(current + 1)}>
          {t('worlds.next')} · {range(current + 1)} <ChevronRight size={15} aria-hidden />
        </button>
      )}
    </section>
  );
}
