// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useRef, useState } from 'react';
import type { DocumentPhoto } from '@everme/api-types';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, ChevronRight, ChevronLeft, PanelsTopLeft, ZoomIn, ZoomOut, X } from 'lucide-react';
import { LocaleLink } from '@/i18n/locale-link';
import { trackDeskObject } from '@/store/arrivalLens';
import { rememberVisit, visitId } from '@/store/landscapeWalk';
import './DeskAlbum.css';

// Never put a photo URL in the address or persisted history. Re-select
// the same print only if the refreshed public index still includes it.
const prints = new Map<string, Pick<DocumentPhoto, 'document_id' | 'url'> & { top: number }>();

// Read the public photo index. The monitor and the keyboard-friendly link
// open the same album. No image is fetched until the visitor opens it.
export function DeskAlbum({
  items,
  onView,
  refreshing,
}: {
  items: DocumentPhoto[];
  onView: (image: HTMLImageElement) => void;
  refreshing: boolean;
}) {
  const { t } = useTranslation();
  const count = items.length;
  const [zoomed, setZoomed] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [visible, setVisible] = useState(false);
  const [loaded, setLoaded] = useState<string>();
  const [underlay, setUnderlay] = useState<string>();
  const page = Math.min(cursor, count - 1);
  const image = items.at(page);
  const modalRef = useRef<HTMLDialogElement>(null);
  const monitorRef = useRef<HTMLButtonElement>(null);
  const catalogRef = useRef<HTMLButtonElement>(null);
  const originRef = useRef<HTMLButtonElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const swipeRef = useRef<number | null>(null);
  const available = !!image;
  const visit = visitId('desk-album');
  useEffect(() => {
    const print = prints.get(visit);
    if (!print || refreshing) return;
    const index = items.findIndex((item) => item.document_id === print.document_id && item.url === print.url);
    const root = document.documentElement;
    const restore = () => {
      const dialog = modalRef.current;
      if (root.dataset.passage || dialog?.open || prints.get(visit) !== print) return;
      rememberVisit(prints, visit, null);
      // The pending article may already have reset the scroll position.
      if (window.scrollY === 0 && print.top > 0) window.scrollTo({ top: print.top, behavior: 'instant' });
      if (index < 0 || !dialog) return;
      originRef.current = catalogRef.current;
      setCursor(index);
      setVisible(true);
      dialog.showModal();
      requestAnimationFrame(() => {
        if (dialog.open) dialog.querySelector<HTMLAnchorElement>('figcaption a')?.focus({ preventScroll: true });
      });
    };
    const observer = new MutationObserver(restore);
    observer.observe(root, { attributes: true, attributeFilter: ['data-passage'] });
    const frame = requestAnimationFrame(restore);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [items, visit, refreshing]);
  useEffect(() => {
    const lamp = monitorRef.current;
    if (!lamp || !available) return;
    return trackDeskObject('notebook', lamp);
  }, [available]);
  useEffect(() => {
    if (!visible) return;
    const slot = stripRef.current?.querySelector('button[aria-current]');
    slot?.scrollIntoView({
      inline: 'center',
      block: 'nearest',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [page, visible]);
  if (!image) return null;
  const prior = underlay && underlay !== image.url && items.find((item) => item.url === underlay);
  const awaiting = !!prior && loaded !== image.url;
  const caption = awaiting ? prior : image;
  const choose = (index: number) => {
    // Keep only the last decoded print. Slow downloads and fast changes
    // of direction should never cut to an empty frame.
    if (index !== page) setUnderlay(loaded);
    setZoomed(false);
    setCursor(index);
  };
  const change = (by: number) => choose((page + count + by) % count);
  // Use the projected screen or the photograph that was picked up. The
  // journal and keyboard link can reach the same album from different seats.
  const flight = (dialog: HTMLDialogElement, returning: boolean) => {
    if (!('animate' in dialog) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const portal = !monitorRef.current?.hidden ? monitorRef.current : originRef.current;
    const box = portal?.getBoundingClientRect();
    if (!box?.width || !box.height || !dialog.offsetWidth || !dialog.offsetHeight) return;
    const x = box.x + box.width / 2 - (dialog.offsetLeft + dialog.offsetWidth / 2);
    const y = box.y + box.height / 2 - (dialog.offsetTop + dialog.offsetHeight / 2);
    const size = Math.max(0.15, Math.min(0.75, box.width / dialog.offsetWidth, box.height / dialog.offsetHeight));
    const start = { transform: 'translate3d(' + x + 'px,' + y + 'px,0) scale(' + size + ')', opacity: 0 };
    const end = { transform: 'none', opacity: 1 };
    if (returning) {
      const style = getComputedStyle(dialog);
      end.transform = style.transform;
      end.opacity = Number(style.opacity);
    }
    return dialog.animate(returning ? [end, start] : [start, end], {
      duration: returning ? 390 : 527,
      easing: returning ? 'cubic-bezier(.37,.02,.19,1)' : 'cubic-bezier(.18,.79,.18,1)',
    });
  };
  const open = (button: HTMLButtonElement) => {
    originRef.current = button;
    setVisible(true);
    const dialog = modalRef.current;
    if (!dialog) return;
    dialog.showModal();
    flight(dialog, false);
  };
  const leave = () => modalRef.current?.close();
  const close = () => {
    const dialog = modalRef.current;
    if (!dialog?.open || dialog.hasAttribute('data-returning')) return;
    const drop = flight(dialog, true);
    if (!drop) return leave();
    dialog.setAttribute('data-returning', '');
    const finish = () => {
      if (dialog.isConnected && dialog.open && dialog.hasAttribute('data-returning')) dialog.close();
    };
    void drop.finished.then(finish, finish);
  };
  const name = t('worlds.voyage.visuals');
  return (
    <>
      <button
        hidden
        className="desk-display"
        type="button"
        ref={monitorRef}
        aria-haspopup="dialog"
        aria-label={name}
        onClick={(event) => open(event.currentTarget)}
      >
        <span>{name}</span>
      </button>
      <button
        type="button"
        ref={catalogRef}
        className="desk-catalog"
        aria-haspopup="dialog"
        onClick={(event) => open(event.currentTarget)}
      >
        <PanelsTopLeft size={16} />
        {name}
      </button>
      <dialog
        ref={modalRef}
        className="desk-album"
        onCancel={(event) => {
          event.preventDefault();
          if (zoomed) setZoomed(false);
          else close();
        }}
        aria-labelledby="desk-album-title"
        onKeyDown={(e) => {
          if (e.ctrlKey || e.altKey || e.metaKey) return;
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
            e.preventDefault();
            change(e.key === 'ArrowRight' ? 1 : -1);
          }
        }}
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (e.clientX < rect.left || e.clientY < rect.top || e.clientX > rect.right || e.clientY > rect.bottom)
            close();
        }}
        onClose={(event) => {
          event.currentTarget.removeAttribute('data-returning');
          setVisible(false);
          setLoaded(undefined);
          setUnderlay(undefined);
          setZoomed(false);
          originRef.current?.focus({ preventScroll: true });
        }}
      >
        <header>
          <h2 id="desk-album-title">
            <PanelsTopLeft size={19} />
            {name}
          </h2>
          <span>
            {String(page + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
          </span>
          <button
            type="button"
            aria-pressed={zoomed}
            aria-label={t(zoomed ? 'worlds.earthOrbit.zoomOut' : 'worlds.earthOrbit.zoomIn')}
            onClick={() => setZoomed((value) => !value)}
          >
            {zoomed ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
          </button>
          <button type="button" aria-label={t('worlds.voyage.glance')} onClick={close}>
            <X size={18} />
          </button>
        </header>
        {visible && (
          <>
            <figure>
              <div
                className="desk-print"
                onTouchStart={(e) => {
                  swipeRef.current = !zoomed && e.touches.length === 1 ? e.touches[0].clientX : null;
                }}
                onTouchEnd={(e) => {
                  const shift = swipeRef.current === null ? 0 : e.changedTouches[0].clientX - swipeRef.current;
                  swipeRef.current = null;
                  if (Math.abs(shift) > 48) change(shift < 0 ? 1 : -1);
                }}
              >
                {prior && (
                  <img
                    className="desk-underlay"
                    src={prior.url}
                    referrerPolicy="no-referrer"
                    alt=""
                    aria-hidden
                    draggable={false}
                    data-ready={!awaiting || undefined}
                    onTransitionEnd={() => {
                      if (!awaiting) setUnderlay(undefined);
                    }}
                  />
                )}
                <div
                  className="desk-image"
                  key={image.url}
                  data-zoomed={zoomed || undefined}
                  aria-busy={awaiting}
                  data-ready={loaded === image.url || undefined}
                >
                  <img
                    src={image.url}
                    onLoad={(event) => {
                      const frame = event.currentTarget;
                      if (!frame.isConnected) return;
                      setLoaded(image.url);
                      if (
                        frame.naturalWidth &&
                        new URL(frame.currentSrc || frame.src).origin === window.location.origin
                      )
                        onView(frame);
                    }}
                    onError={() => {
                      setLoaded(undefined);
                      setUnderlay(undefined);
                    }}
                    alt={image.caption || image.document_title}
                    referrerPolicy="no-referrer"
                    draggable={false}
                  />
                </div>
                {count > 1 && !zoomed && (
                  <>
                    <button type="button" aria-label={t('worlds.previous')} onClick={() => change(-1)}>
                      <ChevronLeft size={20} />
                    </button>
                    <button type="button" aria-label={t('worlds.next')} onClick={() => change(1)}>
                      <ChevronRight size={20} />
                    </button>
                  </>
                )}
              </div>
              <figcaption aria-live="polite">
                <strong>{caption.caption || caption.document_title}</strong>
                <LocaleLink
                  to={'/blog/' + caption.document_id}
                  state={{ fromScenery: true }}
                  onClick={(event) => {
                    if (
                      event.defaultPrevented ||
                      event.button ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    rememberVisit(prints, visit, {
                      document_id: caption.document_id,
                      url: caption.url,
                      top: window.scrollY,
                    });
                    leave();
                  }}
                >
                  {caption.caption ? caption.document_title : t('worlds.voyage.original')} <ArrowUpRight size={15} />
                </LocaleLink>
              </figcaption>
            </figure>
            <footer>
              {count > 1 && (
                <div className="desk-strip" ref={stripRef}>
                  {items.map((item, i) => (
                    <button
                      key={item.url}
                      type="button"
                      aria-current={i === page || undefined}
                      aria-label={item.caption || item.document_title}
                      onClick={() => choose(i)}
                    >
                      <img src={item.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    </button>
                  ))}
                </div>
              )}
              <LocaleLink to="/photos" onClick={leave}>
                {t('worlds.voyage.photos')}
                <ArrowUpRight size={15} />
              </LocaleLink>
            </footer>
          </>
        )}
      </dialog>
    </>
  );
}
