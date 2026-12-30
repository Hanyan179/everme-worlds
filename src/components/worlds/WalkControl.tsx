import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  useSyncExternalStore,
  useImperativeHandle,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import type { SceneView } from '@/scenes/scene';
import { ChevronLeft, ChevronRight, Sunset, MoonStar, MoveDown, Play, Pause, ZoomIn, ZoomOut } from 'lucide-react';
import { localizedPath, useLocale } from '@/hooks/useLocale';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { bindSceneDrag } from '@/scenes/gesture';
import { isLook, lookLabel } from '@/scenes/catalog';
import { useTranslation } from 'react-i18next';
import { sceneNameIn, type EvermeSceneId } from '@/lib/evermeWorld';
import { getCollection, guideTo, watchCollectionSize } from '@/store/landscapeCollection';
import { focusKey } from '@/lib/scenicReading';
import { RailBoard } from './RailBoard';
import { type CollectionPlace, type CollectionEdition } from '@/lib/worlds';
import {
  outdoors,
  railStops,
  seasonStills,
  type connections,
  flightProgress,
  seaLandmark,
  seaProgress,
  advanceAlong,
  overlapFor,
  positionOnPath,
  voyageWaypoint,
  waterHint,
} from '@/lib/voyage';
import {
  endCrossing,
  enterVoyage,
  interruptVoyage,
  passVoyage,
  type VoyageMode,
  readCrossing,
  scrubTo,
  walkAt,
  walkTo,
  watchDepth,
  watchRay,
  seekingDepth,
  rememberVisit,
  visitId,
} from '@/store/landscapeWalk';
import './Landscape.css';
import { VoyagePause } from './VoyagePause';

interface Journey {
  edition: CollectionEdition;
  home: boolean;
  flyThrough?: boolean;
  line: ReturnType<typeof connections>;
}
interface WalkProps {
  scene: EvermeSceneId;
  place: CollectionPlace;
  journey?: Journey;
  onReadAlong?: (offer?: { pause: () => boolean }) => void;
  flightRef?: Ref<(forward: boolean, reading?: string) => boolean>;
}

// A device may pass the hardware probe and still lose a context or a
// scene download. The controls must follow the view that is on screen.
function watchFallback(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}
const fallbackVisible = () => document.documentElement.classList.contains('no-gpu');
const serverFallback = () => false;

// A crossfade between two views of the guide shows two rays.
// At rest, display just one complete pose, including on direct links.
function waterStill(scene: EvermeSceneId, at: number) {
  if (scene === 'tidal-inlet') {
    if (at >= 0.76) return 'bow-ray';
    if (at >= 0.45) return 'lagoon';
  }
  if (scene === 'look-night-drift') {
    if (at >= 0.72) return 'sea-depth';
    if (at >= 0.48) return 'star-whale';
    if (at >= 0.18) return 'reef-light';
  }
}

function horizonHint(distance: number) {
  if (distance < 0.228) return 'approach';
  if (distance < 0.387) return 'accretion';
  if (distance < 0.536) return 'horizon';
  if (distance < 0.771) return 'infall';
  if (distance < 0.977) return 'deepTime';
  return 'emerge';
}

// A bookmark is an arrival point. Back from a document must instead
// keep the position the reader actually reached after arriving.
const openedWaypoints = new Map<string, string>();

const isSeason = (scene: EvermeSceneId) => outdoors.some((item) => item.id === scene);

export function WalkControl({ scene, place, journey, flightRef, onReadAlong }: WalkProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(() => walkAt(scene));
  const pendingRef = useRef(false);
  const ticketRef = useRef<() => void>(null);
  const train = scene === 'look-sea-rail';
  const well = scene === 'archive-orbit';
  const inlet = scene === 'tidal-inlet';
  const deep = scene === 'look-night-drift';
  const atSea = deep || (!!journey && inlet);
  const underwaterCount = useSyncExternalStore(
    watchCollectionSize,
    () => (deep ? getCollection(scene).total : 0),
    () => 0,
  );

  const wings = !!journey && (scene === 'prairie-aurora' || scene === 'look-daybreak' || scene === 'mirror-bay');
  const seasons = !!journey && isSeason(scene);
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const moving = seasons || atSea;
  const touringRef = useRef<VoyageMode | undefined>(undefined);
  const heldBellRef = useRef(false);
  const arrivalReadingRef = useRef<string | undefined>(undefined);
  const [exitStep, setExitStep] = useState(0);
  const [landing, setLanding] = useState<'ahead' | 'behind'>();
  const [flight, setFlight] = useState<'playing' | 'paused'>();
  const gaugeRef = useRef<SVGCircleElement>(null);
  const cameraAtRef = useRef<number | undefined>(undefined);
  const nearbyRef = useRef<SceneView['companion']>(undefined);
  // Camera travel may continue across a route change. Keep only the
  // pause button visible until the viewer stops or reaches the end.
  useLayoutEffect(() => {
    if (!moving || flight !== 'playing' || reducedMotion || fallbackVisible()) return;
    const controls = rootRef.current?.closest('.landscape-controls');
    controls?.setAttribute('data-playing', '');
    return () => controls?.removeAttribute('data-playing');
  }, [moving, flight, reducedMotion]);
  const resumeAtRef = useRef<{ to: number; tour: VoyageMode | undefined; reading?: string } | undefined>(undefined);
  const [gliding, setGliding] = useState(false);
  const [seen, setSeen] = useState(() => Math.round(100 * value));
  const home = !!journey?.home;
  const traveling = !!journey;
  const { before, after, origin, route, destination, via, backLabel, restore, landAtPier } = journey?.line ?? {};
  const edition = journey?.edition;
  const move = useCallback(
    (v: number, scrub = false, tour?: VoyageMode, reading?: string) => {
      if (pendingRef.current) return;
      // Back during the ascent must unwind the active camera pair first.
      // Requesting the inlet here would replace the hull with the reef in one frame.
      const live = v < 0 && scene === 'look-night-drift' ? readCrossing() : undefined;
      const targetWalk =
        live?.from === scene && live.to === 'hearth-ridge' ? (voyageWaypoint(scene, 'dive-jellyfish') ?? 1) : v;
      const { walk, forward, phase } = positionOnPath(targetWalk, overlapFor(scene, v < 0 ? before?.id : after?.id));
      interruptVoyage();
      resumeAtRef.current = undefined;
      touringRef.current = tour;
      arrivalReadingRef.current = reading;
      if (well) setGliding(forward && phase === 1);
      if (scrub && (well || moving)) setSeen(Math.round(100 * walk));
      walkTo(scene, walk, scrub);
      setValue(walk);
      rootRef.current?.closest<HTMLElement>('.earth-landscape')?.style.setProperty('--walk', String(walk));
      const stop = forward ? after : before;
      if (moving) {
        const follows = stop && (atSea || isSeason(stop.id));
        setLanding(follows && phase > 0.049 && phase < 1 ? (forward ? 'ahead' : 'behind') : undefined);
        setFlight((tour || (follows && phase === 1)) && !fallbackVisible() && !reducedMotion ? 'playing' : undefined);
      }
      if (!stop || !edition || phase <= 0) {
        if (forward && phase > 0 && edition && train) ticketRef.current?.();
        endCrossing(scene);
        return;
      }
      const target = route?.(forward, edition);
      if (!target) return;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const arrive = () => {
        pendingRef.current = true;
        if (stop.place !== 'home' && !restore) walkTo(stop.id, Number(!forward));
        // Resolve only in the destination edition, at the actual crossing.
        // Reversing, pausing or a slow approach must not open a stale item.
        const readingRoom =
          train && destination && destination !== 'home'
            ? railStops[destination]
            : inlet && stop.id === 'look-night-drift'
              ? ({ place: 'coast', look: 'look-night-drift' } as const)
              : undefined;
        if (readingRoom && forward && arrivalReadingRef.current) {
          guideTo(focusKey(readingRoom, edition), arrivalReadingRef.current);
          arrivalReadingRef.current = undefined;
        }
        const mode = touringRef.current;
        if (
          mode &&
          forward &&
          ((mode === 'seasons' && isSeason(stop.id)) ||
            (mode === 'cape' && stop.id === 'look-daybreak') ||
            (mode === 'sea' && stop.id === 'look-night-drift'))
        ) {
          passVoyage(mode, stop.id, edition);
        }
        const href = localizedPath(target, locale);
        void navigate({ href }).finally(() => {
          pendingRef.current = false;
          endCrossing(scene);
        });
      };
      if (reduced || fallbackVisible()) arrive();
      else
        scrubTo(scene, stop.id, !forward, phase, arrive, !forward ? origin : landAtPier ? 'port' : undefined, restore);
    },
    [
      scene,
      after,
      before,
      edition,
      locale,
      navigate,
      route,
      origin,
      train,
      destination,
      inlet,
      well,
      moving,
      atSea,
      reducedMotion,
      restore,
      landAtPier,
    ],
  );

  // A sea leg goes to the edge of the current view first. Keeping
  // the reef live lets the reader meet a swimmer or take over the camera.
  const play = useCallback(
    (mode: VoyageMode) => {
      if (reducedMotion || fallbackVisible()) return;
      if (mode === 'sea') {
        if (deep) heldBellRef.current = (cameraAtRef.current ?? walkAt(scene)) >= 0.795;
        if (atSea) move(1, false, mode);
        return;
      }
      if (!seasons) return;
      const next = after && isSeason(after.id);
      move(next ? 1 + overlapFor(scene, after.id) + 0.001 : 1, false, mode);
    },
    [after, scene, seasons, atSea, deep, reducedMotion, move],
  );
  useEffect(() => enterVoyage(scene, edition, play), [scene, edition, play]);
  const fragment = useRouterState({ select: (s) => s.location.hash });
  useLayoutEffect(() => {
    if ((!traveling && !deep) || !fragment) return;
    const at = voyageWaypoint(scene, fragment);
    if (at === undefined) return;
    const key = visitId(scene);
    if (key && openedWaypoints.get(key) === fragment) return;
    // The canvas can paint before the labels. Move the camera immediately
    // and let the controls catch up only if the viewer has not moved on.
    walkTo(scene, at, true);
    const frame = requestAnimationFrame(() => {
      rememberVisit(openedWaypoints, key, fragment);
      if (walkAt(scene) === at) move(at, true);
    });
    return () => cancelAnimationFrame(frame);
  }, [scene, traveling, deep, fragment, move]);

  useImperativeHandle(
    flightRef,
    () => (forward, reading) => {
      if (deep && forward && !pendingRef.current) {
        move(0.89, reducedMotion || fallbackVisible());
        return true;
      }
      const stop = forward ? after : before;
      if (!stop || pendingRef.current) return false;
      if (inlet && forward) {
        move(1 + overlapFor(scene, stop.id) + 0.001, false, undefined, reading);
        return true;
      }
      if (reducedMotion || fallbackVisible() || !wings) return false;
      if ((forward && stop.id !== 'look-daybreak') || (!forward && stop.id !== 'prairie-aurora')) return false;
      const distance = overlapFor(scene, stop.id) + 0.001;
      move(forward ? 1 + distance : -distance, false, forward && journey.flyThrough ? 'cape' : undefined);
      return true;
    },
    [wings, scene, move, before, after, reducedMotion, inlet, deep, journey?.flyThrough],
  );

  const stopTravel = useCallback(() => {
    const here = cameraAtRef.current;
    if (here === undefined || pendingRef.current || (!well && !moving)) return false;
    const travel = readCrossing();
    if (travel && (travel.from !== scene || (well && travel.reverse))) return false;
    // Stop a long stroke inside the bay or above the reef as well as
    // during a crossing. A tap at rest stays available to the animals.
    if (atSea && !touringRef.current && !travel && (seekingDepth(scene) || Math.abs(walkAt(scene) - here) < 0.037))
      return false;
    if (seasons && !touringRef.current && (!travel || !isSeason(travel.to))) return false;
    const aim = walkAt(scene) + (travel ? travel.phase * overlapFor(scene, travel.to) * (travel.reverse ? -1 : 1) : 0);
    if (!touringRef.current && Math.abs(aim - here) < 0.007) return false;
    const tour = touringRef.current;
    const reading = arrivalReadingRef.current;
    move(here);
    resumeAtRef.current = { to: aim, tour, reading };
    if (moving) setFlight('paused');
    return true;
  }, [well, seasons, move, scene, moving, atSea]);
  // During a continuous tour the canvas is still moving but the usual
  // controls are inert. The invitation can stop at the rendered pose,
  // never halfway through the transition into somebody else's view.
  const canReadAlong = seasons && flight === 'playing' && !landing && seen >= 4 && seen < 92 && !reducedMotion;
  useLayoutEffect(() => {
    if (!canReadAlong || !onReadAlong || touringRef.current !== 'seasons' || fallbackVisible()) return;
    onReadAlong({ pause: stopTravel });
    return () => onReadAlong();
  }, [canReadAlong, onReadAlong, stopTravel]);

  const tapTravel = useCallback(() => {
    const saved = resumeAtRef.current;
    if (saved === undefined) return stopTravel();
    if (nearbyRef.current?.active) nearbyRef.current.toggle();
    move(saved.to, false, saved.tour, saved.reading);
  }, [move, stopTravel]);

  useEffect(() => {
    if (!inlet || !after || !traveling) return;
    return watchRay(() => move(1 + overlapFor(scene, after.id) + 0.001));
  }, [inlet, after, traveling, scene, move]);

  const advance = useCallback(
    (delta: number) => {
      const crossing = readCrossing();
      const extra =
        crossing?.from === scene ? crossing.phase * overlapFor(scene, crossing.to) * (crossing.reverse ? -1 : 1) : 0;
      const shown = cameraAtRef.current;
      const intent = walkAt(scene) + extra;
      if (
        (well || moving) &&
        shown !== undefined &&
        (moving || extra >= 0) &&
        Math.abs(intent - shown) > 0.016 &&
        (intent - shown) * delta < 0
      ) {
        // A flick can ask for the whole fall. A change of mind must
        // reverse the view here, not consume the remaining queue first.
        const at = Math.max(0, Math.min(1, shown));
        move(advanceAlong(scene, at, shown - at, delta));
      } else move(advanceAlong(scene, walkAt(scene), extra, delta));
    },
    [move, scene, well, moving],
  );

  useEffect(() => {
    const el = rootRef.current?.closest<HTMLElement>('.earth-landscape, .profile-library');
    if (!el) return;
    el.style.setProperty('--walk', String(walkAt(scene)));
    const library = el.matches('.profile-library');
    // An article list, a larger font or a short screen may need normal
    // document scrolling. Native touch handling and wheel handling must agree.
    const stacked = () => library && document.documentElement.scrollHeight > window.innerHeight + 2;
    const resize = () => el.toggleAttribute('data-walkable', !stacked());
    const observer = library && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (library) {
      resize();
      observer?.observe(el);
      window.addEventListener('resize', resize);
    }
    const blocked = () =>
      !!document.querySelector('.scene-reading,dialog[open],.snav.is-menu,.snav.is-more') || stacked();
    const control = (target: EventTarget | null) =>
      target instanceof Element &&
      !!target.closest(
        'input,button,a,textarea,select,[role="dialog"],[contenteditable="true"],.snav,.scene-reading,dialog',
      );
    const dragSource = (hit: Element) => {
      if (blocked() || pendingRef.current) return null;
      return hit.closest<HTMLElement>('.collection-target') ?? (control(hit) ? null : el);
    };
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.defaultPrevented || !(e.target instanceof Element)) return;
      // A pointer can stay over the dive link or a compass after a tap.
      // Pass wheel travel through these controls, never through a picker or reader.
      const overRoute = well
        ? e.target.closest('.era-compass button,.era-compass a,.well-trip')
        : atSea && e.target.closest('.landscape-depth a,.walk-control button,.world-breadcrumb a,.open-journey');
      if (overRoute ? blocked() || pendingRef.current : !dragSource(e.target)) return;
      if (!e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      advance((e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? window.innerHeight : 1)) / 1360);
    };
    let pendingTap: number | undefined;
    const blankTap = (_event: PointerEvent, hit: HTMLElement) => {
      if (hit !== el) return;
      if (inlet) {
        // The mesh receives pointerup at the window. Let a hit start a
        // dive before interpreting the same gesture as a pause.
        const trip = readCrossing();
        if (pendingTap !== undefined) cancelAnimationFrame(pendingTap);
        pendingTap = requestAnimationFrame(() => {
          pendingTap = undefined;
          if (trip === readCrossing()) tapTravel();
        });
        return;
      }
      const companion = nearbyRef.current;
      const paused = resumeAtRef.current;
      if (!companion || !paused) {
        tapTravel();
        return;
      }
      // The renderer picks the animal or beacon on the same pointerup,
      // at window level. Let a successful pick keep the boat at rest.
      const before = companion.active;
      if (pendingTap !== undefined) cancelAnimationFrame(pendingTap);
      pendingTap = requestAnimationFrame(() => {
        pendingTap = undefined;
        if (paused === resumeAtRef.current && before === companion.active && !blocked()) tapTravel();
      });
    };
    const unbindDrag = bindSceneDrag(
      el,
      dragSource,
      (dy) => advance(dy / Math.max(innerHeight * 0.864, 372)),
      well || moving ? blankTap : undefined,
    );
    const key = (e: KeyboardEvent) => {
      if (blocked() || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (traveling && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        if (
          e.target instanceof Element &&
          e.target.closest(
            'input,select,textarea,[contenteditable="true"],.snav,.collection-index,.collection-target,[role="slider"],[role="tablist"]',
          )
        )
          return;
        const forward = e.key === 'ArrowRight',
          stop = forward ? after : before;
        if (!stop && !(train && forward)) return;
        e.preventDefault();
        if (e.repeat) return;
        if (!stop) {
          ticketRef.current?.();
        } else {
          const span = overlapFor(scene, stop.id) + 0.001;
          move(forward ? 1 + span : -span);
        }
        return;
      }
      if (e.key === 'Escape' && stopTravel()) {
        e.preventDefault();
        return;
      }
      if (control(e.target)) return;
      if (e.key === ' ' && resumeAtRef.current !== undefined && !e.repeat) {
        e.preventDefault();
        tapTravel();
        return;
      }
      if (e.key === ' ' && !e.repeat && stopTravel()) {
        e.preventDefault();
        return;
      }
      if (e.key === 'Home' || e.key === 'End') move(e.key === 'End' ? 1 : 0, !well);
      else if (e.key === 'Escape' && readCrossing()?.from === scene) move(walkAt(scene));
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') advance(e.key === 'ArrowDown' ? 0.105 : -0.105);
      else if (e.key === 'PageUp' || e.key === 'PageDown' || e.key === ' ')
        advance(e.key === 'PageUp' || e.shiftKey ? -0.39 : 0.39);
      else return;
      e.preventDefault();
    };
    const holdForReading = (event: FocusEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('dialog[open],.scene-reading,.collection-index'))
        return;
      if (resumeAtRef.current || stopTravel() || !seasons || readCrossing() || cameraAtRef.current === undefined)
        return;
      // A flick may leave several seconds between the target of the wheel
      // and the actual photograph. Read at the photograph the user chose.
      if (Math.abs(walkAt(scene) - cameraAtRef.current) > 0.001) move(cameraAtRef.current);
    };
    if (well || moving) el.addEventListener('focusin', holdForReading);
    el.addEventListener('wheel', wheel, { passive: false });
    window.addEventListener('keydown', key);
    return () => {
      if (well || moving) el.removeEventListener('focusin', holdForReading);
      el.removeEventListener('wheel', wheel);
      if (pendingTap !== undefined) cancelAnimationFrame(pendingTap);
      unbindDrag();
      observer?.disconnect();
      if (library) {
        window.removeEventListener('resize', resize);
        el.removeAttribute('data-walkable');
      }
      window.removeEventListener('keydown', key);
      endCrossing(scene);
    };
  }, [
    move,
    advance,
    scene,
    traveling,
    train,
    after,
    before,
    well,
    moving,
    seasons,
    atSea,
    tapTravel,
    stopTravel,
    inlet,
  ]);
  const name = (stop: NonNullable<typeof after>) => {
    if (stop.place === 'sky') return t('worlds.universe');
    if (stop.place !== 'home') return sceneNameIn(stop.id, locale);
    if (train) return t('worlds.voyage.city');
    if (scene === 'look-night-drift') return t('worlds.voyage.sailHome');
    if (well) return t('worlds.voyage.city');
    if (inlet) return t('worlds.voyage.cabinView');
    if (backLabel) return t('worlds.voyage.' + backLabel);
    return t(scene === 'look-ink-flight' ? 'worlds.voyage.closePainting' : 'worlds.places.home');
  };
  const still = useSyncExternalStore(watchFallback, fallbackVisible, serverFallback);
  const stills = still && seasons ? seasonStills(scene) : undefined;
  const held = stills?.reduce((a, b) => (Math.abs(value - b.at) < Math.abs(value - a.at) ? b : a));
  const stillName = held?.name ?? (still ? waterStill(scene, value) : undefined);
  const single = still && !deep && !well && !inlet && !held;
  const [viewpoint, setViewpoint] = useState<NonNullable<SceneView['companion']>['subject'] | 'wide'>();
  const [depthLabel, setDepthLabel] = useState<string>(() => (well ? horizonHint(value) : waterHint(value)));
  useEffect(() => {
    if ((!deep && !well && !moving) || still) return;
    let shown: string | undefined;
    let percent = -1;
    let lastExit = -1;
    let nextFrame: number | undefined;
    let near: typeof viewpoint | null = null;
    const release = watchDepth(scene, (position, exit, companion) => {
      if (atSea) {
        nearbyRef.current = companion;
        const mode = companion?.active ? 'wide' : companion?.subject;
        if (near !== mode) {
          near = mode;
          setViewpoint(mode);
        }
      }
      if (moving) {
        const trip = readCrossing();
        if (trip?.from === scene && exit > 0) {
          const length = overlapFor(scene, trip.to);
          cameraAtRef.current = trip.reverse ? -exit * length : 1 + exit * length;
        } else cameraAtRef.current = position;
        if (gaugeRef.current) {
          const part = trip?.reverse ? 1 - position : position;
          const crossingSky = (touringRef.current ?? resumeAtRef.current?.tour) === 'cape';
          const extent = atSea
            ? seaProgress(inlet ? 'inlet' : 'underwater', position, trip?.reverse ? 0 : exit)
            : crossingSky
              ? flightProgress(scene === 'prairie-aurora', part, exit)
              : trip
                ? 0.275 * part + 0.725 * exit
                : part;
          gaugeRef.current.style.strokeDashoffset = String(1 - extent);
        }
        if (atSea) {
          // Stop once at the first readable group. With no entries the
          // wildlife stays in motion all the way to the homeward current.
          if (
            deep &&
            position >= 0.821 &&
            position < 0.972 &&
            touringRef.current === 'sea' &&
            !heldBellRef.current &&
            !trip &&
            nextFrame === undefined &&
            getCollection(scene).total > 0
          ) {
            nextFrame = requestAnimationFrame(() => {
              nextFrame = undefined;
              if (touringRef.current === 'sea' && !readCrossing() && getCollection(scene).total && stopTravel())
                heldBellRef.current = true;
            });
          }
          // The final bubbles are a real waypoint. Start the ascent only
          // when the camera reaches them and no hand has taken over.
          if (
            after &&
            position >= 0.98 &&
            touringRef.current === 'sea' &&
            trip?.from !== scene &&
            nextFrame === undefined
          ) {
            nextFrame = requestAnimationFrame(() => {
              nextFrame = undefined;
              if (touringRef.current === 'sea' && readCrossing()?.from !== scene)
                move(1 + overlapFor(scene, after.id) + 0.001, false, 'sea');
            });
          }
          const part = trip?.from === scene ? Math.round(exit * 100) : 0;
          if (part !== lastExit) {
            lastExit = part;
            setExitStep(part);
          }
        }
        if (touringRef.current && (scene === 'mirror-bay' || (atSea && !after)) && position >= 0.999) {
          touringRef.current = undefined;
          setFlight(undefined);
        }
      }
      if (well || moving) {
        if (well) cameraAtRef.current = position + exit * overlapFor(scene, 'hearth-ridge');
        const at = Math.round(position * 100);
        if (!seekingDepth(scene) && at !== percent) {
          percent = at;
          setSeen(at);
        }
      }
      if (inlet || seasons) return;
      const label = well ? horizonHint(position) : waterHint(position);
      if (shown !== label) {
        shown = label;
        setDepthLabel(label);
      }
    });
    return () => {
      if (nextFrame !== undefined) cancelAnimationFrame(nextFrame);
      release();
    };
  }, [deep, well, moving, still, scene, seasons, inlet, atSea, after, move, stopTravel]);
  const alight = train && destination && (single || value >= 1);
  const namesAtSea = (name: string) => {
    if (!deep || underwaterCount) return name;
    if (name === 'whale' || name === 'tailLight') return 'sunbeams';
    if (name === 'bells' || name === 'lanterns') return 'surface';
    return name;
  };
  const encounter = namesAtSea(still ? (well ? horizonHint(value) : waterHint(value)) : depthLabel);
  const visibleStep = moving && !still && !reducedMotion ? seen : Math.round(100 * value);
  const hint = inlet
    ? t(
        'worlds.voyage.' +
          (visibleStep < 52
            ? 'approachArch'
            : visibleStep < 76
              ? 'silverFish'
              : visibleStep < 96
                ? 'bowRay'
                : 'diveAtArch'),
      )
    : alight
      ? t('worlds.voyage.alight')
      : train && edition && value > 0.569
        ? t(destination ? 'worlds.voyage.window' : 'worlds.voyage.pickStation')
        : well
          ? encounter === 'approach'
            ? t('worlds.walk.blackhole')
            : t('worlds.voyage.' + encounter)
          : deep
            ? t('worlds.voyage.' + encounter)
            : isLook(scene)
              ? lookLabel(scene, locale, 'walk')
              : t('worlds.walk.' + place);
  const through = well && traveling && !still && !reducedMotion;
  const trip = t('worlds.voyage.' + (gliding ? 'pauseFall' : seen > 0 ? 'resumeFall' : 'fall'));
  const observe = atSea && !still && !reducedMotion && viewpoint && flight !== 'playing' && !exitStep;
  const inspect = () => {
    const companion = nearbyRef.current;
    const position = cameraAtRef.current;
    if (!companion || position === undefined || position < 0 || position > 1) return;
    // Keep the unfinished leg when zooming during a guided visit.
    if (flight === 'playing') stopTravel();
    else if (flight !== 'paused') move(position);
    companion.toggle();
  };
  const closeLabel = t(
    'worlds.voyage.' +
      (viewpoint === 'wide'
        ? 'wideDive'
        : viewpoint === 'jelly'
          ? 'besideBell'
          : viewpoint === 'ray'
            ? 'besideRay'
            : 'besideWhale'),
  );
  const sailing = atSea && !still && !reducedMotion;
  const landmark = namesAtSea(seaLandmark(inlet, visibleStep, exitStep));
  const sail = sailing && flight === undefined && (!!after || visibleStep < 98) && viewpoint !== 'wide';
  const sailLabel = t(
    'worlds.voyage.' + (deep && visibleStep >= 84 && home ? 'surfaceHome' : inlet ? 'seaAdventure' : 'continueSea'),
  );
  const destinationStop = landing === 'ahead' ? after : landing === 'behind' ? before : undefined;
  const tour = seasons && !reducedMotion && !still && !(scene === 'mirror-bay' && visibleStep === 100);
  const tourLabel = t(scene === 'look-daybreak' ? 'worlds.voyage.flyToCape' : 'worlds.voyage.playSeasons');
  // The slider must keep focus and pointer capture as the observation
  // button appears and disappears on a single continuous stroke.
  const diveScale = deep && atSea;
  const Scale = through || diveScale || tour ? 'div' : 'label';
  const previousTitle =
    before && (single || (held?.at ?? value) <= 0)
      ? backLabel
        ? t('worlds.voyage.' + backLabel)
        : name(before)
      : t('worlds.previous');
  const nextTitle = alight
    ? hint
    : after && (single || (stills ? held === stills.at(-1) : value >= 1))
      ? name(after)
      : train && (single || value >= 1) && edition
        ? t('worlds.voyage.pickStation')
        : t('worlds.next');
  function step(forward: boolean) {
    // Skip stops without a rendered still and keep the adjacent
    // destinations reachable, including the ticket selector.
    const stops = still
      ? stills
        ? stills.map((shot) => shot.at)
        : deep
          ? [0, 0.285, 0.6, 1]
          : inlet
            ? [0, 0.638, 0.963, 1]
            : well
              ? [0, 0.4, 1]
              : []
      : deep
        ? [0, 0.075, 0.139, 0.195, 0.258, 0.321, 0.382, 0.451, 0.514, 0.591, 0.655, 0.72, 0.785, 0.848, 0.923, 1]
        : inlet
          ? [0, 0.21, 0.408, 0.532, 0.688, 0.793, 0.897, 1]
          : well
            ? [0, 0.133, 0.247, 0.329, 0.406, 0.473, 0.543, 0.621, 0.698, 0.767, 0.834, 0.913, 1]
            : scene === 'alpine-peaks'
              ? [0, 0.32, 0.62, 0.82, 1]
              : scene === 'cascade-falls'
                ? [0, 0.28, 0.495, 0.734, 1]
                : scene === 'prairie-aurora'
                  ? [0, 0.207, 0.476, 0.736, 0.872, 1]
                  : scene === 'mirror-bay'
                    ? [0, 0.211, 0.47, 0.677, 1]
                    : scene === 'look-crosswind'
                      ? [0, 0.17, 0.32, 0.48, 0.58, 0.75, 0.913, 1]
                      : [0, 0.25, 0.5, 0.75, 1];
    const here = well && cameraAtRef.current !== undefined ? Math.min(1, cameraAtRef.current) : value;
    const from = held?.at ?? (forward ? Math.max(value, here) : Math.min(value, here));
    if (forward) move(stops.find((mark) => mark > from + 0.001) ?? 1 + overlapFor(scene, after?.id) + 0.001);
    else move(stops.reverse().find((mark) => mark < from - 0.001) ?? -overlapFor(scene, before?.id) - 0.001);
  }
  return (
    <>
      {stillName && (
        <picture className="season-still">
          <source media="(max-aspect-ratio: 47/50)" srcSet={`/worlds/low-power/${stillName}-phone.webp`} />
          <img alt="" src={`/worlds/low-power/${stillName}.webp`} />
        </picture>
      )}
      {destinationStop &&
        !still &&
        !reducedMotion &&
        createPortal(
          <button
            type="button"
            className="season-landing"
            data-ocean={atSea || undefined}
            data-paused={flight === 'paused' || undefined}
            onClick={() => {
              const distance = overlapFor(scene, destinationStop.id) + 0.001;
              move(landing === 'ahead' ? 1 + distance : -distance);
            }}
          >
            {t('worlds.voyage.stopAt', {
              name: atSea && destinationStop.place === 'home' ? t('worlds.voyage.city') : name(destinationStop),
            })}
            <ChevronRight size={17} aria-hidden />
          </button>,
          document.body,
        )}
      {flight && !still && !reducedMotion && (
        <VoyagePause
          paused={flight === 'paused'}
          gauge={gaugeRef}
          toggle={tapTravel}
          landmark={atSea ? t('worlds.voyage.' + landmark) : undefined}
          seasons={seasons}
          wings={wings && scene !== 'mirror-bay'}
        />
      )}
      {sailing &&
        flight === 'playing' &&
        viewpoint &&
        viewpoint !== 'wide' &&
        !exitStep &&
        createPortal(
          <button type="button" className="sea-detour" onClick={inspect}>
            <ZoomIn size={16} aria-hidden />
            {closeLabel}
          </button>,
          document.body,
        )}
      {sail && (
        <button type="button" className="sea-voyage" onClick={() => play('sea')}>
          <Play size={14} aria-hidden /> {sailLabel}
        </button>
      )}
      {scene === 'mirror-bay' && (
        <button type="button" className="harbor-light" onClick={() => move(value >= 0.5 ? 0 : 1)}>
          {value >= 0.5 ? <Sunset size={16} aria-hidden /> : <MoonStar size={16} aria-hidden />}
          {t(value >= 0.5 ? 'worlds.story.sunset' : 'worlds.story.dusk')}
        </button>
      )}
      {edition && train && (
        <RailBoard
          openRef={ticketRef}
          home={home}
          stop={destination}
          origin={via}
          edition={edition}
          board={(reading) => move(1 + overlapFor(scene, after?.id) + 0.001, false, undefined, reading)}
        />
      )}
      <div
        className="walk-control"
        data-pod={(deep && underwaterCount > 0 && visibleStep >= 48 && visibleStep < 72) || undefined}
        data-school={(deep && underwaterCount > 0 && visibleStep >= 72) || undefined}
        data-falling={(well && encounter !== 'approach') || undefined}
        data-linked={traveling || undefined}
        ref={rootRef}
      >
        <Scale className={through || tour ? 'well-scale' : diveScale ? 'dive-scale' : undefined}>
          {tour ? (
            <button type="button" className="well-trip seasons-trip" onClick={() => play('seasons')} title={tourLabel}>
              <Play size={13} aria-hidden />
              <span className="walk-hint">{tourLabel}</span>
            </button>
          ) : through ? (
            <button
              className="well-trip"
              type="button"
              aria-label={trip}
              title={trip}
              onClick={() => (gliding ? stopTravel() : move(1 + overlapFor(scene, after?.id) + 0.001))}
            >
              {gliding ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
              <span className="walk-hint">{!gliding && seen === 0 ? trip : hint}</span>
            </button>
          ) : observe ? (
            <button className="walk-hint dive-nearer" onClick={inspect}>
              {viewpoint === 'wide' ? <ZoomOut size={14} aria-hidden /> : <ZoomIn size={14} aria-hidden />}
              {closeLabel}
            </button>
          ) : (
            <span className="walk-hint">
              {after && <MoveDown size={12} aria-hidden />}
              {after && !inlet && !deep && !train && !well && value >= 0.76 ? name(after) : hint}
            </span>
          )}
          <input
            type="range"
            min="0"
            max="100"
            aria-label={hint}
            value={through ? seen : visibleStep}
            onChange={(e) => move(e.target.valueAsNumber / 100, true)}
          />
        </Scale>
        <button
          className="walk-prev"
          type="button"
          disabled={!before && (single || value <= 0)}
          aria-label={previousTitle}
          title={previousTitle}
          onClick={() => step(false)}
        >
          <ChevronLeft size={16} />
        </button>
        <button
          className="walk-next"
          type="button"
          disabled={!after && (single || value >= 1) && !(train && edition)}
          aria-label={nextTitle}
          title={nextTitle}
          onClick={() => step(true)}
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </>
  );
}
