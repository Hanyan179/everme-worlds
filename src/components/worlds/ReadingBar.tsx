// SPDX-License-Identifier: AGPL-3.0-only
import { type Ref, type KeyboardEvent } from 'react';
import { BookOpen, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { openingLines } from '@/lib/landscapeCollection';
import { previewLine } from './useScenePreview';
import type { VisitorCard } from './usePublicScenery';

interface Props {
  name: string;
  cards: readonly VisitorCard[];
  cursor: number;
  openRef: Ref<HTMLButtonElement>;
  point: (index: number) => void;
  inspect: (index: number) => void;
  read: (index: number) => void;
  catalog: () => void;
  /** A single filtered entry can still have sibling collections. */
  hasIndex?: boolean;
}

export function ReadingBar({
  name,
  cards,
  cursor,
  openRef,
  point,
  inspect,
  read,
  catalog,
  hasIndex = cards.length > 1,
}: Props) {
  const { t } = useTranslation();
  const count = cards.length;
  const card = cards[cursor];
  const line = previewLine(card.title, card.label ?? name);
  const number = String(cursor + 1).padStart(2, '0');
  const step = (delta: number) => {
    const next = (cursor + delta + count) % count;
    point(next);
    inspect(next);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') step(e.key === 'ArrowRight' ? 1 : -1);
    else if (e.key === 'Home' || e.key === 'End') {
      const next = e.key === 'Home' ? 0 : count - 1;
      point(next);
      inspect(next);
    } else return;
    e.preventDefault();
  };
  const leave = () => inspect(-1);
  const arrow = (delta: number) => {
    const Icon = delta === 1 ? ChevronRight : ChevronLeft;
    const label = t(delta === 1 ? 'worlds.next' : 'worlds.previous');
    const next = cards[(cursor + count + delta) % count];
    return (
      count > 1 && (
        <button
          onKeyDown={onKeyDown}
          onPointerLeave={leave}
          onBlur={leave}
          type="button"
          className="reading-step"
          aria-label={label}
          title={label + ' · ' + openingLines(next.title)}
          onClick={() => step(delta)}
        >
          <Icon size={18} aria-hidden />
        </button>
      )
    );
  };
  return (
    <nav className="collection-index reading-bar" aria-label={name} data-single={count === 1 || undefined}>
      {arrow(-1)}
      <button
        onKeyDown={onKeyDown}
        onPointerLeave={leave}
        onBlur={leave}
        ref={openRef}
        type="button"
        className="collection-open reading-invitation"
        onClick={() => read(cursor)}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'touch') inspect(cursor);
        }}
        onFocus={() => inspect(cursor)}
        aria-label={t('worlds.studio.select', { index: cursor + 1, title: line })}
      >
        <BookOpen size={18} aria-hidden />
        <span className="reading-teaser" aria-live="polite" aria-atomic="true">
          <small>
            <span>{name}</span>
            {count > 1 && (
              <b>
                {number} / {String(count).padStart(2, '0')}
              </b>
            )}
          </small>
          <strong title={line}>{line}</strong>
        </span>
      </button>
      {arrow(1)}
      {hasIndex && (
        <button
          onKeyDown={onKeyDown}
          onPointerLeave={leave}
          onBlur={leave}
          className="reading-catalog"
          type="button"
          aria-haspopup="dialog"
          aria-keyshortcuts="L"
          title={t('worlds.voyage.index') + ' (L)'}
          aria-label={t('worlds.voyage.index')}
          onClick={catalog}
        >
          <List size={18} aria-hidden />
        </button>
      )}
    </nav>
  );
}
