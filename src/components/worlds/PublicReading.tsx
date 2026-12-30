// SPDX-License-Identifier: AGPL-3.0-only
import { lazy, Suspense, useCallback, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { Modal, ModalTitle } from '@/components/common/Modal';
import { ReadingBody } from './ReadingBody';
import { visitorKey, type VisitorCard, type useSceneMoment } from './usePublicScenery';
import { openingLines } from '@/lib/landscapeCollection';
import SceneMoment from './SceneMoment';

const SceneDocument = lazy(() => import('./SceneDocument'));

export default function PublicReading({
  entry,
  cards,
  cursor,
  name,
  positions,
  close,
  read,
  source,
}: {
  entry: ReturnType<typeof useSceneMoment>;
  cards: readonly VisitorCard[];
  cursor: number;
  name: string;
  positions: Map<string, number>;
  close: () => void;
  read: (index: number) => void;
  source: ReactNode;
}) {
  const { t } = useTranslation();
  const card = cards[cursor];
  const key = visitorKey(card);
  const count = cards.length;
  const previous = (cursor + count - 1) % count;
  const next = (cursor + 1) % count;
  const ref = card.reference;
  // The portal can mount a frame after this parent. Bind at insertion,
  // including the first display, without listening behind a lightbox.
  const paperRef = useCallback(
    (paper: HTMLElement | null) => {
      if (!paper) return;
      const onKey = (e: KeyboardEvent) => {
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || !(e.target instanceof Element))
          return;
        if (e.target.closest('input,textarea,select,video,audio,[contenteditable=true],[role=slider],.post-content'))
          return;
        const leaf = paper.querySelector<HTMLElement>('.reading-page');
        if (
          leaf &&
          ['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key) &&
          !leaf.contains(e.target)
        ) {
          e.preventDefault();
          const amount = e.key.startsWith('Page') ? leaf.clientHeight * 0.85 : 48;
          leaf.scrollTop =
            e.key === 'Home'
              ? 0
              : e.key === 'End'
                ? leaf.scrollHeight
                : leaf.scrollTop + (e.key.endsWith('Up') ? -amount : amount);
          return;
        }
        if (count < 2) return;
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        if (!e.repeat) read(e.key === 'ArrowRight' ? next : previous);
      };
      paper.addEventListener('keydown', onKey);
      return () => paper.removeEventListener('keydown', onKey);
    },
    [count, next, previous, read],
  );
  return (
    <Modal onClose={close} overlayClassName="reading-veil">
      <section className="reading-paper" ref={paperRef} data-kind={ref.kind}>
        <ModalTitle className="sr-only">{card.title}</ModalTitle>
        <header className="reading-tools">
          <button type="button" onClick={close}>
            <ArrowLeft size={17} aria-hidden />
            {t('worlds.studio.return')}
          </button>
          <span>{name}</span>
          {source}
        </header>
        <ReadingBody
          paper
          turn={count > 1 ? (direction) => read(direction > 0 ? next : previous) : undefined}
          key={key}
          label={card.title}
          positions={positions}
          position={'page/' + key}
        >
          <Suspense fallback={<output>{t('worlds.loading')}</output>}>
            {ref.kind === 'document' ? (
              <SceneDocument id={ref.id} />
            ) : ref.kind === 'thought' && !card.month ? (
              <>
                <small>{card.label ?? t('worlds.kinds.thought')}</small>
                <SceneMoment entry={entry} />
              </>
            ) : (
              <>
                <h2>{card.title}</h2>
                <p className="reading-text">{card.summary}</p>
              </>
            )}
          </Suspense>
        </ReadingBody>
        {count > 1 && (
          <footer className="reading-pages">
            <button type="button" onClick={() => read(previous)} title={cards[previous].title}>
              <ChevronLeft size={17} aria-hidden />
              {t('worlds.previous')}
            </button>
            <span aria-live="polite" aria-atomic="true">
              {cursor + 1} / {count}
              <span className="sr-only">{card.title}</span>
            </span>
            <button type="button" onClick={() => read(next)} title={cards[next].title}>
              <span>{openingLines(cards[next].title)}</span>
              {t('worlds.next')}
              <ChevronRight size={17} aria-hidden />
            </button>
          </footer>
        )}
      </section>
    </Modal>
  );
}
