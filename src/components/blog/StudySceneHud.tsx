import { Waves } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReadingTone } from '@/lib/readingTone';
import {
  dispatchStudyCommand,
  pulseStudyLamp,
  setStudyBookCornerPeek,
  setStudyHoveredHotspot,
  subscribeStudyHotspots,
  triggerStudySeaRipple,
  type StudyHotspotId,
} from '@/store/evermeStage';
import './StudySceneHud.css';

export default function StudySceneHud({
  tone,
  skyPeek,
  pageCount,
  activePage,
  onToggleSkyPeek,
}: {
  tone: ReadingTone;
  skyPeek: boolean;
  pageCount: number;
  activePage: number;
  onToggleSkyPeek: () => void;
}) {
  const { t } = useTranslation();
  const btnRefsRef = useRef<Record<StudyHotspotId, HTMLButtonElement | null>>({
    lamp: null,
    'book-prev': null,
    'book-next': null,
    sea: null,
  });

  useEffect(() => {
    const sync = (items: readonly { id: StudyHotspotId; x: number; y: number; visible: boolean }[]) => {
      const seen = new Set<StudyHotspotId>();
      for (const item of items) {
        const el = btnRefsRef.current[item.id];
        if (!el) continue;
        seen.add(item.id);
        el.dataset.visible = item.visible ? 'true' : 'false';
        if (item.visible) {
          el.style.transform = `translate3d(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
        }
      }
      for (const id of ['lamp', 'book-prev', 'book-next', 'sea'] as const) {
        if (!seen.has(id)) {
          const el = btnRefsRef.current[id];
          if (el) el.dataset.visible = 'false';
        }
      }
    };
    return subscribeStudyHotspots(sync);
  }, []);

  useEffect(
    () => () => {
      setStudyHoveredHotspot(null);
      setStudyBookCornerPeek(0);
    },
    [],
  );

  const canPrev = activePage > 0;
  const canNext = pageCount > 1 && activePage < pageCount - 1;
  const pageText = `${String(Math.min(pageCount, activePage + 1)).padStart(2, '0')} / ${String(Math.max(1, pageCount)).padStart(2, '0')}`;

  return (
    <div className={`study-hud${skyPeek ? ' is-peek' : ''}`}>
      <button
        type="button"
        className="study-hotspot is-lamp"
        data-hotspot="lamp"
        data-visible="false"
        ref={(el) => {
          btnRefsRef.current.lamp = el;
        }}
        onPointerEnter={() => setStudyHoveredHotspot('lamp')}
        onPointerLeave={() => setStudyHoveredHotspot(null)}
        onClick={() => dispatchStudyCommand({ type: 'toggle-tone' })}
      >
        <i className="study-hotspot-dot" aria-hidden="true" />
        <span>{tone === 'ink' ? t('blog.hudLampWarm') : t('blog.hudLampInk')}</span>
      </button>

      <button
        type="button"
        className="study-hotspot is-book"
        data-hotspot="book-prev"
        data-visible="false"
        disabled={!canPrev}
        data-edge={canPrev ? 'false' : 'true'}
        ref={(el) => {
          btnRefsRef.current['book-prev'] = el;
        }}
        onPointerEnter={() => {
          setStudyHoveredHotspot('book-prev');
          setStudyBookCornerPeek(0.75);
        }}
        onPointerLeave={() => {
          setStudyHoveredHotspot(null);
          setStudyBookCornerPeek(0);
        }}
        onClick={() => dispatchStudyCommand({ type: 'step-page', delta: -1 })}
      >
        <i className="study-hotspot-dot" aria-hidden="true" />
        <span>{t('blog.hudBookPrev')}</span>
      </button>

      <button
        type="button"
        className="study-hotspot is-book"
        data-hotspot="book-next"
        data-visible="false"
        disabled={!canNext}
        data-edge={canNext ? 'false' : 'true'}
        ref={(el) => {
          btnRefsRef.current['book-next'] = el;
        }}
        onPointerEnter={() => {
          setStudyHoveredHotspot('book-next');
          setStudyBookCornerPeek(0.92);
        }}
        onPointerLeave={() => {
          setStudyHoveredHotspot(null);
          setStudyBookCornerPeek(0);
        }}
        onClick={() => dispatchStudyCommand({ type: 'step-page', delta: 1 })}
      >
        <i className="study-hotspot-dot" aria-hidden="true" />
        <span>{t('blog.hudBookNext')}</span>
      </button>

      <button
        type="button"
        className="study-hotspot is-sea"
        data-hotspot="sea"
        data-visible="false"
        ref={(el) => {
          btnRefsRef.current.sea = el;
        }}
        onPointerEnter={() => setStudyHoveredHotspot('sea')}
        onPointerLeave={() => setStudyHoveredHotspot(null)}
        onClick={() => {
          triggerStudySeaRipple(1.25);
          pulseStudyLamp(0.28);
        }}
      >
        <i className="study-hotspot-dot" aria-hidden="true" />
        <span>{t('blog.hudSeaRipple')}</span>
      </button>

      {!skyPeek && (
        <div className="study-stage-bar">
          <span className="study-stage-pages">{pageText}</span>
          <span className="study-stage-hint">{t('blog.hudCaption')}</span>
          <button type="button" className="study-stage-peek" onClick={onToggleSkyPeek}>
            <Waves size={16} aria-hidden />
            {t('blog.hudPeekSea')}
          </button>
        </div>
      )}
    </div>
  );
}
