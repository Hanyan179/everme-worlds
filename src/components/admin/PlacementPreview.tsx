import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ListOrdered, ScanEye, ZoomOut } from 'lucide-react';
import type { ReadingCard } from '@/lib/landscapeCollection';
import { useAdminT } from '@/i18n/admin-i18n';
import { visibleLinksQuery } from '@/data/worlds';
import { sceneNameIn } from '@/lib/evermeWorld';
import { collectionScene, type CollectionEdition, type CollectionPlace } from '@/lib/worlds';
import { placementCapacity, readingGroups, destinationMotifs } from '@/lib/landscapeCollection';
import { probeHardwareGpu } from '@/lib/webglSupport';
import type { LayoutFrame, mountPlacementPreview } from '@/lib/evermeEnvironments/landscapes/placementPreview';
import { ids, looks, lookFor, type LookId } from '@/scenes/catalog';
import { selectionKey } from './ContentPicker';
import { AdminButton, AdminTabs } from './AdminGlass';
import { AdminSelect } from './AdminFields';
import './PlacementPreview.css';

type Screen = 'desktop' | 'phone';
export interface PreviewHandle {
  locate: (key: string) => void;
  follow: (key: string) => void;
}
interface Props {
  ref: Ref<PreviewHandle>;
  place: CollectionPlace;
  edition: CollectionEdition;
  order: (ReadingCard & { rank: number })[];
  fixedLook?: LookId | null;
  skipped: number;
  dirty: boolean;
  onHighlight: (key: string) => void;
}
type Player = ReturnType<typeof mountPlacementPreview>;

// All unsaved titles stay in this editor. The canvas sees a bounded set of slots.
export default function PlacementPreview({
  place,
  edition,
  order,
  skipped,
  dirty,
  ref,
  onHighlight,
  fixedLook,
}: Props) {
  const { t, i18n } = useAdminT();
  const panelRef = useRef<HTMLDivElement>(null);
  const stampsRef = useRef<HTMLDivElement>(null);
  const [numbered, setNumbered] = useState(false);
  const stageRef = useRef<HTMLCanvasElement>(null);
  const playerRef = useRef<Player | null>(null);
  const [screen, setScreen] = useState<Screen>(() => {
    if (import.meta.env.SSR) return 'desktop';
    return matchMedia('(max-width: 640px)').matches ? 'phone' : 'desktop';
  });
  const [chosenLook, setChosenLook] = useState<LookId>();
  const look = fixedLook === undefined ? chosenLook : (fixedLook ?? undefined);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const simulated = state === 'failed';
  const [choice, setChoice] = useState<{ key: string; index: number; near: boolean }>();
  const keys = useMemo(() => order.map((c) => selectionKey(c.reference)), [order]);
  const index = choice ? keys.indexOf(choice.key) : -1;
  const selected = index >= 0 ? index : Math.min(choice?.index ?? 0, order.length - 1);
  const focused = index >= 0 && !!choice?.near;
  const item = order.at(selected);
  useEffect(() => {
    const subject = keys.at(selected);
    if (subject) onHighlight(subject);
  }, [keys, selected, onHighlight]);
  useEffect(() => {
    const node = panelRef.current;
    if (!node) return;
    const id = requestAnimationFrame(() =>
      node.scrollIntoView({
        block: 'center',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      }),
    );
    return () => cancelAnimationFrame(id);
  }, [screen, look]);
  const links = useQuery({
    ...visibleLinksQuery(edition, place),
    enabled: fixedLook === undefined && place === 'blackhole' && order.length > 0,
  });
  const id = collectionScene(place, look);
  const options = [collectionScene(place), ...ids.filter((key) => looks[key].place === place)].map((value) => ({
    value,
    label: sceneNameIn(value, i18n.language),
  }));
  const slots = (look ? looks[look] : placementCapacity[place])[screen === 'phone' ? 'portrait' : 'wide'];
  const frame = useMemo<LayoutFrame>(() => {
    const groups = readingGroups(order.length, slots);
    const chapter = Math.max(
      0,
      groups.findIndex((g) => selected >= g.start && selected < g.end),
    );
    const { start, end } = groups[chapter] ?? { start: 0, end: 0 };
    const motifs =
      fixedLook === undefined && links.data ? destinationMotifs(place, order.slice(start, end), links.data) : undefined;
    return {
      id,
      phone: screen === 'phone',
      cue: {
        start,
        count: end - start,
        total: order.length,
        focus: focused ? selected - start : -1,
        hover: -1,
        chapter,
        chapters: groups.length,
        motifs,
      },
    };
  }, [order, slots, selected, focused, id, screen, place, links.data, fixedLook]);
  const latestRef = useRef({ keys, frame });
  useLayoutEffect(() => {
    latestRef.current = { keys, frame };
    playerRef.current?.show(frame);
  }, [keys, frame, numbered]);
  useImperativeHandle(
    ref,
    () => ({
      follow(key) {
        const pos = keys.indexOf(key);
        if (pos >= 0) setChoice((previous) => ({ key, index: pos, near: !!previous?.near }));
      },
      locate(key) {
        const pos = keys.indexOf(key);
        if (pos < 0) return;
        setChoice({ key, index: pos, near: true });
        panelRef.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
        (stageRef.current ?? panelRef.current)?.focus({ preventScroll: true });
      },
    }),
    [keys],
  );
  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    let active = true;
    const closed = () => !active;
    const open = async () => {
      if (!(await probeHardwareGpu())) {
        if (active) setState('failed');
        return;
      }
      if (closed()) return;
      const { mountPlacementPreview } = await import('@/lib/evermeEnvironments/landscapes/placementPreview');
      if (closed()) return;
      playerRef.current = mountPlacementPreview(
        node,
        latestRef.current.frame,
        (pos, near) => {
          const key = latestRef.current.keys[pos];
          if (active && key) setChoice({ key, index: pos, near });
        },
        (points) => {
          const host = stampsRef.current;
          if (!host) return;
          const width = node.clientWidth,
            height = node.clientHeight;
          for (const [i, label] of Array.from(host.children).entries()) {
            if (!(label instanceof HTMLElement)) continue;
            const pin = points.at(i);
            label.hidden = !pin || pin.opacity < 0.46 || pin.x < 0 || pin.x > 1 || pin.y < 0 || pin.y > 1;
            if (!pin || label.hidden) continue;
            const offset = Math.max(9, Math.min(27, pin.radius * 0.5));
            const left = Math.max(14, Math.min(width - 14, pin.x * width + offset * 0.78));
            const top = Math.max(14, Math.min(height - 14, pin.y * height - offset));
            label.style.transform = `translate3d(${left.toFixed(1)}px,${top.toFixed(1)}px,0) translate(-50%,-50%)`;
          }
        },
        (status) => {
          if (active) setState(status);
        },
      );
    };
    void open().catch(() => {
      if (active) setState('failed');
    });
    return () => {
      active = false;
      playerRef.current?.dispose();
      playerRef.current = null;
    };
  }, [simulated]);
  const shift = (delta: number, near = true) => {
    if (!order.length) return;
    const pos = (selected + delta + order.length) % order.length;
    setChoice({ key: keys[pos], index: pos, near });
  };
  const hint = t(
    !item
      ? simulated
        ? 'profile.worlds.layout.still'
        : 'profile.worlds.layout.empty'
      : simulated
        ? 'profile.worlds.layout.static'
        : 'profile.worlds.layout.gestures',
  );
  const labels = numbered && !focused && !simulated;
  const base = collectionScene(place);
  const poster = (scene: string) => '/worlds/low-power/' + scene + (screen === 'phone' ? '-phone' : '') + '.webp';
  return (
    <div
      className="placement-preview"
      data-viewport={screen}
      data-state={state}
      data-count={order.length}
      ref={panelRef}
      tabIndex={-1}
    >
      <div className="placement-preview-head">
        {fixedLook !== undefined ? (
          <b>{sceneNameIn(id, i18n.language)}</b>
        ) : options.length > 1 ? (
          <AdminSelect
            label={t('profile.worlds.layout.look')}
            size="sm"
            value={id}
            options={options}
            onChange={(value) => setChosenLook(lookFor(place, value))}
          />
        ) : (
          <b>{options[0].label}</b>
        )}
        <AdminTabs<Screen>
          size="sm"
          value={screen}
          onValueChange={setScreen}
          aria-label={t('profile.worlds.layout.size')}
          options={(['desktop', 'phone'] as const).map((value) => ({
            value,
            label: t('profile.worlds.layout.' + value),
          }))}
        />
      </div>
      <div className="placement-viewport" data-scene={id} aria-busy={state === 'loading'}>
        {simulated ? (
          <img
            alt=""
            src={poster(id)}
            onError={(e) => {
              if (!e.currentTarget.src.endsWith(poster(base))) e.currentTarget.src = poster(base);
            }}
          />
        ) : (
          <canvas
            ref={stageRef}
            tabIndex={0}
            aria-label={sceneNameIn(id, i18n.language) + ' · ' + hint}
            onKeyDown={(e) => {
              if (e.altKey || e.metaKey || e.ctrlKey) return;
              if (e.key === 'ArrowUp' || e.key === 'ArrowDown')
                playerRef.current?.seek(e.key === 'ArrowUp' ? -0.1 : 0.1);
              else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') shift(e.key === 'ArrowRight' ? 1 : -1);
              else if (e.key === 'Home' || e.key === 'End') shift((e.key === 'Home' ? 0 : order.length - 1) - selected);
              else if (e.key === 'Enter' || e.key === ' ') shift(0, !focused);
              else if (e.key === 'Escape' && focused) shift(0, false);
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          />
        )}
        {labels && (
          <div className="placement-numbers" ref={stampsRef} aria-hidden="true">
            {order.slice(frame.cue.start, frame.cue.start + frame.cue.count).map((card) => (
              <span key={selectionKey(card.reference)} hidden data-selected={card === item}>
                {String(card.rank).padStart(2, '0')}
              </span>
            ))}
          </div>
        )}
        {state === 'loading' && <output className="adm-meta">{t('profile.worlds.layout.loading')}</output>}
      </div>
      {item && (
        <div className="placement-preview-tools">
          <div aria-live="polite" aria-atomic="true" className="placement-current">
            <span className="adm-meta">
              {item.rank} / {order.length + skipped}
            </span>
            <b title={item.title}>{item.title}</b>
          </div>
          <div className="place-curation-tools">
            <AdminButton
              size="sm"
              variant="ghost"
              iconOnly
              disabled={order.length < 2}
              aria-label={t('profile.worlds.layout.prior')}
              onClick={() => shift(-1)}
            >
              <ChevronLeft aria-hidden size={16} />
            </AdminButton>
            {!simulated && (
              <AdminButton size="sm" onClick={() => shift(0, !focused)} aria-pressed={focused}>
                {focused ? <ZoomOut size={15} aria-hidden /> : <ScanEye size={15} aria-hidden />}
                {t(focused ? 'profile.worlds.layout.far' : 'profile.worlds.layout.near')}
              </AdminButton>
            )}
            <AdminButton
              size="sm"
              variant="ghost"
              iconOnly
              disabled={order.length < 2}
              aria-label={t('profile.worlds.layout.next')}
              onClick={() => shift(1)}
            >
              <ChevronRight aria-hidden size={16} />
            </AdminButton>
            {!simulated && order.length > 1 && (
              <AdminButton
                variant="ghost"
                size="sm"
                aria-pressed={labels}
                className="placement-rank-toggle"
                onClick={() => {
                  if (focused) shift(0, false);
                  setNumbered(!labels);
                }}
              >
                <ListOrdered aria-hidden size={15} />
                {t('profile.worlds.layout.numbers')}
              </AdminButton>
            )}
          </div>
        </div>
      )}
      <p className="adm-form-note">
        {dirty && <b>{t('profile.worlds.layout.dirty')} </b>}
        {hint}
        {skipped > 0 && ' ' + t('profile.worlds.layout.skipped', { count: skipped })}
      </p>
    </div>
  );
}
