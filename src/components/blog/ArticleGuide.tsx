// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Calculator, CheckCheck, ChevronDown, ChevronUp, Layers, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useArticleJump } from './useArticleJump';
import { articleMatches } from './articleMatches';
import './ArticleGuide.css';

const symbols = { explore: Layers, checklist: CheckCheck, calculator: Calculator };
interface Stop {
  node: HTMLElement;
  kind: keyof typeof symbols;
  title: string;
}
type Body = RefObject<HTMLElement | null>;

// Discover only rendered components in this article. A diagram, preview
// or quoted code example containing the same text is not an action.
export default function ArticleGuide({ body }: { body: Body }) {
  const { t } = useTranslation();
  const [stops, setStops] = useState<Stop[]>([]);
  const [searching, setSearching] = useState(false);
  const startRef = useRef<HTMLButtonElement>(null);
  const jump = useArticleJump();
  useEffect(() => {
    const article = body.current;
    if (!article) return;
    let frame = 0;
    const sync = () => {
      frame = 0;
      const next: Stop[] = [];
      for (const node of article.querySelectorAll<HTMLElement>('section.ev-interactive[data-interactive-kind]')) {
        const kind = node.dataset.interactiveKind as Stop['kind'];
        const title = node.querySelector('header h2')?.textContent.trim();
        if (title && Object.hasOwn(symbols, kind) && !node.closest('[hidden],[inert],details:not([open])'))
          next.push({ node, kind, title });
      }
      setStops((old) =>
        old.length === next.length && old.every((item, i) => item.node === next[i].node && item.title === next[i].title)
          ? old
          : next,
      );
    };
    const watch = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(sync);
    });
    watch.observe(article, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open', 'hidden', 'inert'],
    });
    frame = requestAnimationFrame(sync);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [body]);
  const close = () => {
    setSearching(false);
    startRef.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <nav className="ar-guide" aria-label={t('blog.readingTools')}>
        <button ref={startRef} type="button" aria-expanded={searching} onClick={() => setSearching(!searching)}>
          <Search size={15} aria-hidden />
          {t('blog.findHere')}
        </button>
        {stops.map(({ node, kind, title }, i) => {
          const Icon = symbols[kind];
          return (
            <button
              type="button"
              key={node.id}
              aria-controls={node.id}
              data-activity={kind}
              title={title}
              aria-label={t('blog.activities.' + kind) + ' · ' + title}
              onClick={() => {
                setSearching(false);
                node.focus({ preventScroll: true });
                jump(node);
              }}
            >
              <Icon size={15} aria-hidden />
              {t('blog.activities.' + kind)}
              {stops.filter((other) => other.kind === kind).length > 1 &&
                ' ' + stops.slice(0, i + 1).filter((other) => other.kind === kind).length}
            </button>
          );
        })}
      </nav>
      {searching && <FindText body={body} close={close} />}
    </>
  );
}

function FindText({ body, close }: { body: Body; close: () => void }) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Range[]>([]);
  const [at, setAt] = useState(0);
  const move = (delta: number) => setAt((i) => (hits.length ? (i + delta + hits.length) % hits.length : 0));
  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const article = body.current;
    if (!article) return;
    const update = () => {
      const matches = articleMatches(article, query);
      setHits(matches);
      setAt(0);
    };
    let timer = window.setTimeout(update, query.trim() ? 130 : 0);
    if (!query.trim()) return () => clearTimeout(timer);
    const watch = new MutationObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(update, 130);
    });
    watch.observe(article, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['open', 'hidden', 'inert', 'aria-hidden'],
    });
    return () => {
      clearTimeout(timer);
      watch.disconnect();
    };
  }, [body, query]);
  useEffect(() => {
    const hit = hits.at(at);
    if (!hit || !hit.startContainer.isConnected) return;
    const el = hit.startContainer.parentElement;
    el?.closest('.ar-reveal')?.classList.add('is-revealed');
    const highlight = typeof Highlight === 'function' && typeof CSS !== 'undefined' && !!CSS.highlights;
    if (highlight) {
      // Keep navigation exact for long, repetitive documents without
      // forwarding an unbounded argument list to the browser.
      if (hits.length <= 2000) CSS.highlights.set('ev-find', new Highlight(...hits));
      CSS.highlights.set('ev-current', new Highlight(hit));
    } else el?.setAttribute('data-find-current', '');
    const box = hit.getBoundingClientRect();
    const top = inputRef.current?.closest('.ar-find')?.getBoundingClientRect().bottom ?? 120;
    if (box.top < top + 20 || box.bottom > window.innerHeight - 48)
      window.scrollBy({ top: box.top - Math.max(162, window.innerHeight * 0.37), behavior: 'instant' });
    return () => {
      if (highlight) {
        CSS.highlights.delete('ev-find');
        CSS.highlights.delete('ev-current');
      } else el?.removeAttribute('data-find-current');
    };
  }, [hits, at]);
  return (
    <search className="ar-find" aria-label={t('blog.findHere')}>
      <Search size={16} aria-hidden />
      <input
        ref={inputRef}
        type="search"
        autoComplete="off"
        maxLength={140}
        aria-label={t('blog.findHere')}
        placeholder={t('blog.findHere')}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            close();
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            move(event.shiftKey ? -1 : 1);
          }
        }}
      />
      <output aria-live="polite">
        {query.trim() ? (hits.length ? at + 1 + ' / ' + hits.length : t('blog.noHit')) : ''}
      </output>
      <button type="button" disabled={!hits.length} aria-label={t('blog.hitBefore')} onClick={() => move(-1)}>
        <ChevronUp size={17} aria-hidden />
      </button>
      <button type="button" disabled={!hits.length} aria-label={t('blog.hitNext')} onClick={() => move(1)}>
        <ChevronDown size={17} aria-hidden />
      </button>
      <button type="button" aria-label={t('worlds.walk.close')} onClick={close}>
        <X size={17} aria-hidden />
      </button>
    </search>
  );
}
