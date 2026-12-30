import type { ReadingCamera } from '../readingCamera';
import { exitRate, infallRate } from './infall';
import { approachSpeed, ascentAt, reefPassEnd } from '@/scenes/gesture';
import { listenToJourney } from '@/lib/voyageSound';
import { isLook, looks, type LookId } from '@/scenes/catalog';
import type { SceneModule } from '@/scenes/scene';
import type { WorldId } from '@everme/api-types';
import { connections, harborStop, railStop } from '@/lib/voyage';
import { EARTH_PLACES, isLandscapePlace } from '@/lib/worlds';
import { printGate } from '../framedInk';
import { harborHeight as elevation } from '../harborFlight';
import { towerLight } from '../baySpan';
import { overture } from './overture';
import { passageBetween, sharesEarth, transitionDuration, type Handoff } from './crossings';
import * as T from 'three';
import { isSpaceScene, type EvermeSceneId } from '@/lib/evermeWorld';
import { land, readCrossing, walkAt, seekingDepth, reportDepth, diveFromRay } from '@/store/landscapeWalk';
import { getCollection, pickCollection, projectCollection, type SceneProjection } from '@/store/landscapeCollection';
import { terrainLoader, terrainJob } from './preparation';
import { passage } from './passage';
import { smooth, type Place, type Frame } from './common';

// Loading one route must not compile a whole year of scenery. The worker
// can generate the land in parallel with downloading its materials.
const locations = {
  'orbital-cosmos': () => Promise.resolve(overture),
  'cascade-falls': async () => (await import('./spring')).spring,
  'prairie-aurora': async () => (await import('./summer')).summer,
  'mirror-bay': async () => (await import('./autumn')).autumn,
  'tidal-inlet': async () => (await import('./echoBay')).echoBay,
  'alpine-peaks': async () => (await import('./winter')).winter,
  'saturn-orbit': async () => (await import('./saturn')).saturn,
  'archive-orbit': async () => (await import('./archive')).archive,
  'workshop-orbit': async () => (await import('./workshop')).workshop,
} satisfies Partial<Record<EvermeSceneId, () => Promise<() => Place>>>;

const artwork = import.meta.glob<SceneModule>('../../../scenes/looks/*.ts');
export function isScenery(id: EvermeSceneId): id is keyof typeof locations | LookId {
  return isLook(id) || Object.hasOwn(locations, id);
}
const defaults = {
  valley: 'cascade-falls',
  prairie: 'prairie-aurora',
  coast: 'mirror-bay',
  alpine: 'alpine-peaks',
  blackhole: 'archive-orbit',
  comet: 'workshop-orbit',
  saturn: 'saturn-orbit',
} as const;

async function destination(id: keyof typeof locations, terrain: ReturnType<typeof terrainLoader>) {
  const land = terrainJob(id) ? terrain.load(id) : undefined;
  if (id === 'cascade-falls') {
    const [factory, data] = await Promise.all([locations[id](), land]);
    return () => factory(data?.id === 'cascade-falls' ? data.land : undefined);
  }
  if (id === 'prairie-aurora') {
    const [factory, data] = await Promise.all([locations[id](), land]);
    return () => factory(data?.id === 'prairie-aurora' ? data.land : undefined);
  }
  if (id === 'tidal-inlet') {
    const [factory, data] = await Promise.all([locations[id](), land]);
    return () => factory(data?.id === id ? data.land : undefined);
  }
  if (id === 'mirror-bay') {
    const [factory, data] = await Promise.all([locations[id](), land]);
    return () => factory(data?.id === 'mirror-bay' ? data.land : undefined);
  }
  if (id === 'alpine-peaks') {
    const [factory, data] = await Promise.all([locations[id](), land]);
    return () => factory(data?.id === 'alpine-peaks' ? data.land : undefined);
  }
  return locations[id]();
}
interface View {
  ready: boolean;
  evening?: boolean;
  id: EvermeSceneId;
  place: Place;
  walk: number;
  cue: ReturnType<typeof getCollection>;
}

// Keep the main canvas, including its original study composer, globe projections and comet flight.
// Only hold a second scene during a crossing. Both viewpoints move until the crossing finishes.
export function createLandscapeJourney(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  initial: EvermeSceneId,
  preview?: {
    frameHeight: () => number;
    walk: typeof walkAt;
    cue: typeof getCollection;
    project: typeof projectCollection;
    unavailable: () => void;
  },
  finishRoom?: Place['finishRoom'],
  margin?: ReadingCamera,
  unavailable?: () => void,
) {
  // The editor's unsaved positions never enter the site's walk or selection stores.
  const readWalk =
    preview?.walk ??
    ((id: EvermeSceneId) => {
      const travel = readCrossing();
      return travel?.to === id && !travel.restore ? Number(travel.reverse) : walkAt(id);
    });
  const readCue = preview?.cue ?? getCollection;
  const project = preview?.project ?? projectCollection;
  const native: Place = {
    scene,
    camera,
    finishRoom,
    update() {
      /* Camera updates belong to EvermeHorizonWorld. */
    },
    dispose() {
      /* The globe and study outlive individual visits. */
    },
  };
  const mix = passage(renderer);
  const geometry = terrainLoader();
  const awaiting: Place = { ...native, scene: new T.Scene(), camera: new T.PerspectiveCamera() };
  const make = (id: EvermeSceneId): View => ({
    id,
    place: isScenery(id) ? awaiting : native,
    ready: !isScenery(id),
    walk: readWalk(id),
    cue: readCue(id),
  });
  let current = make(initial),
    previous: View | undefined;
  let approaching: View | undefined;
  let handoff: Handoff;
  let street = 0,
    stillFrame = false;
  function stoppedApproach() {
    if (preview || current.id !== 'hearth-ridge' || previous?.id === 'orbital-cosmos') return;
    const trip = readCrossing();
    if (trip?.from === 'orbital-cosmos' && trip.to === current.id) return trip;
  }
  function harbor() {
    const interrupted = stoppedApproach();
    if (interrupted) return elevation(stillFrame ? harborStop : interrupted.phase);
    if (!previous) return 0;
    if (handoff?.name === 'return' || handoff?.name === 'surface') return elevation(harborStop);
    if (handoff?.name !== 'window') return street;
    const u = handoff.sign > 0 ? progress : 1 - progress;
    return elevation(u);
  }
  let readingPace = 0;
  let progress = 1,
    ended = false;
  // The controls and the underwater camera travel the full route. The
  // harbor, refraction pass and audio follow only the actual ascent.
  let viaReef = false;
  function surfaceRise() {
    const stroke = handoff?.sign === -1 ? 1 - progress : progress;
    return viaReef ? ascentAt(stroke) : stroke;
  }
  function opticalProgress() {
    if (handoff?.name !== 'surface') return progress;
    return handoff.sign > 0 ? surfaceRise() : 1 - surfaceRise();
  }
  // A return link has already chosen the pier. Leave the first descent,
  // manual rowing and a reversible crossing entirely under the hand.
  function canFinishReturn() {
    return (
      !ended &&
      !stillFrame &&
      progress < 1 &&
      previous &&
      (handoff?.name === 'jetty' || handoff?.name === 'surface' || handoff?.name === 'boarding') &&
      stoppedApproach()?.phase === harborStop
    );
  }
  function finishReturn() {
    // Use the normal last frame so the old scene is released and the
    // reversible globe approach is reattached at exactly the same pose.
    if (canFinishReturn()) progress = 1;
  }
  const orbitSky = () =>
    previous && sharesEarth(previous.id, current.id)
      ? previous.id === 'orbital-cosmos'
        ? previous
        : current
      : undefined;
  const landingFromOrbit = () =>
    previous?.id === 'earth-orbit' && current.id === 'orbital-cosmos' && readCrossing()?.to === 'hearth-ridge';
  const turn = () => !!(previous?.place.ring && current.place.ring);
  function inkPassage() {
    if (!previous) return 0;
    if (isLook(current.id) && looks[current.id].motion === 'ink') return 1;
    if (isLook(previous.id) && looks[previous.id].motion === 'ink') return -1;
    return 0;
  }
  function pairedMotion(base: EvermeSceneId, motion: 'rise' | 'dive') {
    if (!previous) return 0;
    if (previous.id === base && isLook(current.id) && looks[current.id].motion === motion) return 1;
    if (current.id === base && isLook(previous.id) && looks[previous.id].motion === motion) return -1;
    return 0;
  }
  const waterline = () => pairedMotion('tidal-inlet', 'dive') || pairedMotion('mirror-bay', 'dive');
  const ascent = () => pairedMotion('prairie-aurora', 'rise');
  const point = new T.Vector3();
  const outbound = new T.Vector2(),
    inbound = new T.Vector2();
  const star = new T.Vector3();
  function passageBody(): WorldId | undefined {
    if (!previous) return;
    const remote = previous.id === 'atlas-orbit' ? current.id : current.id === 'atlas-orbit' ? previous.id : null;
    if (!remote || remote === 'orbital-cosmos') return;
    if (remote === 'workshop-orbit') return 'comet';
    if (remote === 'archive-orbit') return 'blackhole';
    if (remote === 'saturn-orbit') return 'saturn';
    return 'earth';
  }
  function marker(view: View, out: T.Vector2) {
    const shade =
      inkPassage() &&
      (view.id === 'alpine-peaks' ||
        view.id === 'cascade-falls' ||
        (isLook(view.id) && looks[view.id].motion === 'ink'));
    const subject = view.place.targets?.[shade ? Math.max(view.cue.focus, 0) : view.cue.focus];
    if (view.place === native && handoff?.name === 'starlight' && native.voyager)
      native.voyager.getWorldPosition(point);
    else if (view.place === native && handoff?.name === 'window') {
      point.set(...towerLight);
    } else if (view.place === native && handoff?.name === 'boarding') point.set(-15.77, 0.43, 12.8);
    else if (view.place === native && handoff?.name === 'page' && !street && native.anchor)
      native.anchor.getWorldPosition(point);
    else if (view.id === 'atlas-orbit' && passageBody()) point.copy(star);
    else if (shade && subject) subject.anchor.getWorldPosition(point);
    else if (view.place.anchor) view.place.anchor.getWorldPosition(point);
    else if (subject) (subject.beacon ?? subject.anchor).getWorldPosition(point);
    else {
      // Quiet approaches are framed on the natural horizon of the next place.
      switch (view.id) {
        case 'alpine-peaks':
          out.set(0.47, 0.734);
          break;
        case 'cascade-falls':
          out.set(0.5, 0.57);
          break;
        case 'prairie-aurora':
          out.set(0.54, 0.689);
          break;
        case 'mirror-bay':
          out.set(0.397, 0.592);
          break;
        case 'archive-orbit':
          out.set(0.529, 0.56);
          break;
        case 'workshop-orbit':
          out.set(0.281, 0.659);
          break;
        case 'saturn-orbit':
          out.set(0.56, 0.546);
          break;
        default:
          out.set(0.5, 0.52);
      }
      return false;
    }
    point.project(view.place.camera);
    if (point.z > 1 || point.z < -1) {
      out.set(0.5, 0.5);
      return false;
    }
    out.set(T.MathUtils.clamp(0.5 + 0.5 * point.x, 0.03, 0.97), T.MathUtils.clamp(0.5 + 0.5 * point.y, 0.03, 0.97));
    return true;
  }
  const frameScale = new T.Vector2();
  const pins: SceneProjection[] = [];
  const root = preview ? renderer.domElement : document.documentElement;
  const phase = (state: 'prepare' | 'travel' | 'arrive' | '') => {
    if (state === root.dataset.passage) return;
    if (!state) delete root.dataset.passage;
    else root.dataset.passage = state;
  };
  let ticket: string | undefined;
  let weather: Frame['season'];
  let homebound = false;
  function routeWeather(view: View) {
    // Until the window has cleared, the address may still name the cape.
    // Keep the coach's light when its ticket gives way to the station URL.
    if (preview || view === previous) return;
    if (previous?.id === 'mirror-bay' && readCrossing()?.reverse === false) {
      ticket = undefined;
      homebound = true;
      weather = 'autumn';
      return;
    }
    if (ticket !== location.search) {
      ticket = location.search;
      const args = new URLSearchParams(ticket);
      const place = args.get('place');
      const aboard = args.get('look') === 'look-sea-rail';
      const returning = !aboard && args.has('rail') && isLandscapePlace(place);
      const stop = returning ? place : railStop(ticket);
      homebound = aboard && stop === 'home' && args.get('via') === 'coast';
      weather = homebound
        ? 'autumn'
        : stop === 'forest'
          ? 'spring'
          : stop === 'home'
            ? 'summer'
            : stop
              ? EARTH_PLACES[stop].season
              : undefined;
    }
    return weather;
  }
  function renderView(
    view: View,
    enter: number,
    time: number,
    dt: number,
    pan: number,
    tilt: number,
    reduced: boolean,
  ) {
    if (view.place === native || view.place === awaiting) return;
    const c = view.place.camera;
    const aspect =
      previous && handoff?.name === 'panel'
        ? printGate(handoff.sign > 0 ? progress : 1 - progress, camera.aspect, frameScale)
        : camera.aspect;
    if (c.view?.enabled) c.clearViewOffset();
    if (c.aspect !== aspect) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
    if (view === current || (!preview && view.id === readCrossing()?.from)) {
      const goal = readWalk(view.id);
      const sky = view.id === 'orbital-cosmos';
      const well = view.id === 'archive-orbit';
      const seek = !preview && seekingDepth(view.id);
      const next = T.MathUtils.damp(view.walk, goal, seek ? 21 : sky ? 6.8 : 9, dt);
      const seekSpeed = well || view.id === 'look-night-drift' ? 1.323 : 2.56;
      let speed = dt * (seek ? seekSpeed : sky ? 0.546 : well ? infallRate(view.walk) : approachSpeed(view.id));
      // Ease over the rail and let the pair of whales overtake us.
      // The same bends ease in reverse. A direct seek remains immediate.
      if (!seek && view.id === 'tidal-inlet') speed *= 1.058 - 0.569 * smooth(0.574, 0.814, view.walk);
      if (!seek && view.id === 'look-night-drift') {
        speed *= 1 - 0.41 * smooth(0.437, 0.548, view.walk) * (1 - smooth(0.637, 0.73, view.walk));
        // Retrace the ascent before backing away from the last bells.
        if (view === current && handoff?.name === 'surface') speed *= smooth(0.91, 1, progress);
      }
      view.walk = reduced ? goal : view.walk + T.MathUtils.clamp(next - view.walk, -speed, speed);
      if (!margin?.active) view.cue = readCue(view.id);
      else if (view.cue.focus !== -1 || view.cue.hover !== -1) {
        // Keep the existing cast of objects. Release the close-up as the
        // document opens, without carrying the underlying text or IDs.
        view.cue = { ...view.cue, focus: -1, hover: -1 };
      }
    }
    // A direct surface link may have been pressed at full depth. Travel
    // up the column first so the bow never meets the deep-water bells.
    const resurface = view.id === 'look-night-drift' && waterline() !== 0;
    const distanceFromAir = view === previous ? progress : 1 - progress;
    let walk = resurface ? view.walk * (1 - T.MathUtils.smootherstep(distanceFromAir, 0, 0.291)) : view.walk;
    if (previous && view.id === 'tidal-inlet') {
      if (waterline()) walk = T.MathUtils.lerp(walk, 1, smooth(0, 0.38, distanceFromAir));
      if (handoff?.name === 'jetty') walk *= 1 - smooth(0, 0.274, distanceFromAir);
    }
    if (view === orbitSky() && !landingFromOrbit())
      walk = T.MathUtils.lerp(walk, 0.624, smooth(0, 0.57, distanceFromAir));
    const wings = view.id === 'prairie-aurora' || view.id === 'look-daybreak' || view.id === 'mirror-bay';
    const seasons = wings || view.id === 'alpine-peaks' || view.id === 'cascade-falls';
    if (previous && (handoff?.name === 'thaw' || handoff?.name === 'meadow')) {
      const end = handoff.name === 'thaw' ? view.id === 'alpine-peaks' : view.id === 'cascade-falls';
      // On direct navigation the last walk offset may still be in the
      // middle of a shot. Settle on the common bank before handing off.
      walk = T.MathUtils.lerp(walk, Number(end), smooth(0, 0.34, distanceFromAir));
    }
    // Direct links, browser history and a slow sweep meet at the same
    // ridge and the same sunset, even from the middle of a saved walk.
    if (previous && wings && (ascent() || handoff?.name === 'descent')) {
      const end = ascent() ? view.id === 'prairie-aurora' : view.id === 'look-daybreak';
      walk = T.MathUtils.lerp(walk, Number(end), smooth(0, 0.33, distanceFromAir));
    }
    const well = view.id === 'archive-orbit';
    const exit = previous && well && handoff?.name === 'return' ? distanceFromAir : 0;
    if (well && previous) {
      // On a direct link or a history visit, meet the other camera at
      // the right end of the shaft. Scrubbing reaches that end itself.
      if (handoff?.name === 'return') walk += (1 - walk) * smooth(0, 0.214, exit);
      else if (handoff?.name === 'clock') walk *= 1 - smooth(0, 0.308, distanceFromAir);
    }
    if (!preview && well) reportDepth(view.id, walk, exit);
    margin?.project(c, view.id, walk);
    const train = view.id === 'look-sea-rail';
    if (train) routeWeather(view);
    view.place.update({
      time,
      dt,
      pan: pan * (margin?.parallax ?? 1),
      tilt: tilt * (margin?.parallax ?? 1),
      walk,
      enter:
        (ascent() ||
          handoff?.name === 'orbit' ||
          handoff?.name === 'return' ||
          handoff?.name === 'clock' ||
          handoff?.name === 'surface' ||
          handoff?.name === 'boarding' ||
          handoff?.name === 'jetty' ||
          handoff?.name === 'shelf' ||
          handoff?.name === 'grove' ||
          handoff?.name === 'needle' ||
          handoff?.name === 'stargaze' ||
          handoff?.name === 'cluster' ||
          handoff?.name === 'page' ||
          handoff?.name === 'panel' ||
          handoff?.name === 'rail' ||
          handoff?.name === 'thaw' ||
          handoff?.name === 'meadow' ||
          handoff?.name === 'dawn' ||
          handoff?.name === 'descent' ||
          waterline()) &&
        previous
          ? handoff?.name === 'surface'
            ? surfaceRise()
            : distanceFromAir
          : enter,
      reefStroke: viaReef && handoff?.name === 'surface' ? distanceFromAir : undefined,
      season: train ? weather : undefined,
      homebound: train && homebound,
      viewportHeight: preview?.frameHeight() ?? renderer.domElement.clientHeight,
      reduced,
      cue: view.cue,
      crossing: waterline() ? 'dive' : turn() ? 'ring' : ascent() ? 'rise' : handoff?.name,
    });
    c.updateMatrixWorld();
    if (
      !preview &&
      (seasons || view.id === 'tidal-inlet' || view.id === 'look-night-drift') &&
      (!previous || readCrossing()?.from === view.id)
    )
      reportDepth(
        view.id,
        walk,
        previous ? progress : 0,
        previous || margin?.active ? undefined : view.place.companion,
      );
  }
  function prepareControls(ready: boolean) {
    // Prepare the actual house before we can see through the tunnel.
    // Its compilation must not hide and re-show a focused pause button.
    const distantExit =
      !preview &&
      previous?.id === 'archive-orbit' &&
      handoff?.name === 'return' &&
      readCrossing()?.from === previous.id &&
      previous.walk < 0.95;
    phase(!previous || distantExit ? '' : ready ? 'travel' : 'prepare');
  }
  const isCurrent = (view: View) => !ended && current === view;
  const wanted = (view: View) => !ended && (current === view || approaching === view);
  // Until compilation finishes prepare() owns the scene. Dropping a destination must
  // not delete GPU programs while the driver is still checking their link status.
  const release = (view?: View) => {
    if (view?.ready) view.place.dispose();
  };
  async function prepare(view: View) {
    if (!isScenery(view.id)) return;
    const id = view.id;
    if (isLook(id)) {
      try {
        if (id === 'look-night-drift') {
          const [module, reef] = await Promise.all([
            import('../../../scenes/looks/look-night-drift'),
            geometry.load(id),
          ]);
          if (!wanted(view)) return;
          view.place = module.default(reef?.id === id ? reef.land : undefined);
        } else {
          const module = await artwork['../../../scenes/looks/' + id + '.ts']();
          if (!wanted(view)) return;
          view.place = module.default();
        }
      } catch {
        if (!wanted(view)) return;
        // Preserve the underlying collection if only a style is missing.
        const slot = looks[id].place;
        const fallback = await destination(defaults[slot], geometry);
        if (!wanted(view)) return;
        view.place = fallback();
        if (isCurrent(view)) renderer.domElement.dataset.lookFallback = slot;
      }
    } else {
      const create = await destination(id, geometry);
      if (!wanted(view)) return;
      view.place = create();
    }
    renderView(view, previous ? 1 : 0, performance.now() * 0.001, 0.016, 0, 0, true);
    // Do not render a still-compiling destination, even at zero blend weight.
    await mix.prepare(view.place);
    if ((previous && isLook(view.id)) || approaching === view) {
      // A visitor who has already crossed the edge should not have to
      // wait for speculative work. Finish linking, then blend immediately.
      await mix.prime(view.place, () => wanted(view) && (isLook(view.id) || approaching === view));
    }
    if (!wanted(view)) {
      view.place.dispose();
      return;
    }
    view.ready = true;
    if (approaching === view) return;
    renderer.domElement.style.opacity = '';
    prepareControls(true);
  }
  const start = (view: View) => {
    void prepare(view).catch(() => {
      if (!view.ready) view.place.dispose();
      if (!isCurrent(view)) return;
      phase('');
      if (preview) return preview.unavailable();
      const trip = readCrossing();
      if (trip?.to === view.id && trip.phase === 1) land(trip);
      unavailable?.();
    });
  };
  if (!current.ready) {
    renderer.domElement.style.opacity = '0';
    start(current);
  }
  // Only a real approach to a boundary merits a second landscape. Prepare
  // its terrain and shaders, with no navigation and no next-page data fetch.
  // The same slot becomes the arriving camera or is released on reversal.
  function anticipate(before: number, value: number) {
    if (preview || previous || stillFrame || current.place === native || current.cue.focus >= 0) return;
    const crossing = before < 0.66 && value >= 0.66 ? 1 : before > 0.34 && value <= 0.34 ? -1 : 0;
    if (!crossing || !isScenery(current.id)) return;
    const route = connections(current.id, location.search, true);
    const id = (crossing > 0 ? route.after : route.before)?.id;
    if (approaching) {
      if (approaching.id === id) return;
      geometry.cancel();
      release(approaching);
      approaching = undefined;
    }
    if (!id || (!terrainJob(id) && !isLook(id) && id !== 'archive-orbit')) return;
    const view = make(id);
    approaching = view;
    void prepare(view).catch(() => {
      if (approaching === view) {
        approaching = undefined;
        view.place.dispose();
      } else if (isCurrent(view)) {
        // Fallback to the ordinary foreground path after a speculative miss.
        view.place.dispose();
        view.place = awaiting;
        start(view);
      }
    });
  }
  function move(id: EvermeSceneId, reduced: boolean) {
    stillFrame = reduced;
    if (current.id === id) return;
    readingPace = 0;
    const transfer = preview ? undefined : readCrossing();
    street =
      current.id === 'hearth-ridge'
        ? harbor()
        : id === 'hearth-ridge' && transfer?.origin === 'port'
          ? elevation(harborStop)
          : id === 'hearth-ridge' && transfer?.from === 'orbital-cosmos'
            ? elevation(transfer.phase)
            : 0;
    project(current.id, []);
    delete renderer.domElement.dataset.lookFallback;
    const staged = !reduced && approaching?.id === id ? approaching : undefined;
    if (!staged) {
      geometry.cancel();
      release(approaching);
    }
    approaching = undefined;
    // A cancelled trip with no visible incoming frame can reuse its original camera without a cut.
    if (previous && !current.ready) {
      current = previous;
      previous = undefined;
      progress = 1;
      if (current.id === id) {
        phase('');
        return;
      }
    }
    if (previous?.id === id && !reduced) {
      const entry = previous;
      previous = current;
      current = entry;
      handoff = passageBetween(previous.id, current.id, street > 0);
      progress = 1 - progress;
      phase(progress < 0.65 ? 'travel' : 'arrive');
      return;
    }
    if (previous && progress < 0.45 && previous.place !== native) {
      release(current);
      current = previous;
    } else release(previous);
    previous = undefined;
    const next = staged ?? make(id);
    if (id === 'hearth-ridge') next.evening = current.id === 'look-sea-rail' && homebound;
    if (staged) {
      next.walk = readWalk(id);
      next.cue = readCue(id);
    }
    if (!reduced && current.ready && (current.place !== native || next.place !== native)) {
      previous = current;
      progress = 0;
    } else {
      release(current);
      progress = 1;
    }
    handoff = previous ? passageBetween(previous.id, next.id, street > 0) : undefined;
    // Only the return from the bells crosses the pass. A menu link
    // from shallow water must not race through the rest of the dive.
    // Keep this decision across a reversal of the same pair of views.
    viaReef =
      handoff?.name === 'surface' &&
      (transfer?.from === 'look-night-drift' || (handoff.sign > 0 ? current.walk : next.walk) >= 0.795);
    current = next;
    prepareControls(current.ready);
    if (!current.ready) {
      if (!staged) start(current);
    } else renderer.domElement.style.opacity = '';
  }
  function draw(
    time: number,
    dt: number,
    pan: number,
    tilt: number,
    reduced: boolean,
    study: boolean,
    globe?: T.Object3D,
  ) {
    stillFrame = reduced;
    native.linear = study;
    const orbit = isSpaceScene(current.id) || (!!previous && isSpaceScene(previous.id));
    if (!current.ready) {
      if (!previous) return true;
      if (previous.place === native) return false;
      renderView(previous, 0, time, dt, pan, tilt, reduced);
      mix.draw(previous.place, undefined, 0, time, orbit);
      return true;
    }
    const resume = stoppedApproach();
    if (resume && !reduced) {
      // Returning from an excursion can mount the home camera without its
      // orbital approach. Finish the arrival, then reattach that approach
      // at the same height. The next wheel gesture works in both directions.
      if (previous?.id === 'look-sea-rail' && handoff?.name === 'page') {
        handoff = passageBetween(previous.id, current.id, true);
      }
      if (!previous) {
        previous = { ...make('orbital-cosmos'), walk: 1, place: overture(), ready: true };
        progress = resume.phase;
        handoff = passageBetween(previous.id, current.id);
      }
    }
    const ink = inkPassage();
    const rise = ascent();
    const travel = preview ? undefined : readCrossing();
    // The port is a stop on the sky-to-home flight. The route is still
    // the sky, while the camera actually casting off is the house.
    const seated =
      travel?.from === 'orbital-cosmos' &&
      travel.origin === 'port' &&
      previous?.id === 'hearth-ridge' &&
      handoff?.name === 'jetty';
    const held = travel && (previous?.id === travel.from || seated) && current.id === travel.to;
    const seasonal = handoff?.name === 'thaw' || handoff?.name === 'meadow' || !!rise || handoff?.name === 'descent';
    const prologue = orbitSky();
    let timing = transitionDuration(waterline() ? 'dive' : rise ? 'rise' : turn() ? 'ring' : handoff?.name, ink, orbit);
    if (prologue) {
      if (landingFromOrbit()) {
        // Start the descent from the same usable view of the globe, even on
        // an orbit deep link with no scroll position in the prologue.
        prologue.walk = 0.793 + 0.064 * smooth(0.295, 1, progress);
        timing = 1.473;
      } else if (prologue.walk < 0.414) timing = 2.97;
      else if (previous?.id === 'atlas-orbit' || current.id === 'atlas-orbit') timing = 2.376;
    }
    // Leave time to follow the traffic and clear the bow at water level.
    // The two ends of the existing flight and its gesture distance
    // stay fixed. Apply the speed limit to the same stretch in reverse.
    if (previous && handoff?.name === 'window') {
      const along = handoff.sign > 0 ? progress : 1 - progress;
      timing += 11.72 * smooth(0.263, 0.449, along) * (1 - smooth(0.563, 0.672, along));
      timing += 12.6 * smooth(0.287, 0.388, along) * (1 - smooth(0.515, 0.57, along));
      timing += 14.8 * smooth(0.45, 0.49, along) * (1 - smooth(0.539, 0.583, along));
    }
    if (previous && waterline()) {
      const leaving = previous.id === 'look-night-drift';
      const wet = leaving ? 1 - progress : progress;
      const depth = leaving ? previous.walk : current.walk;
      timing += 9.31 * smooth(0.392, 0.527, wet) * (1 - smooth(0.703, 0.799, wet));
      timing += 4.31 * smooth(0.498, 0.574, wet) * (1 - smooth(0.624, 0.694, wet));
      if (!held) {
        // A direct link back to the bay retraces the whole reef in the
        // first part of the shot. Ease the long return from the bells only.
        const bells = leaving ? smooth(0.72, 0.821, depth) : 0;
        timing += (19.1 + 12 * bells) * depth * smooth(0.682, 0.782, wet);
      }
    }
    const returning = handoff?.name === 'return';
    if (previous && !held && (returning || handoff?.name === 'clock')) {
      const leaving = previous.id === 'archive-orbit';
      const distance = leaving ? progress : 1 - progress;
      const depth = leaving ? previous.walk : current.walk;
      // A menu link can leave at any depth. Avoid squeezing the whole
      // fall into the instant the two skies overlap.
      const remaining = returning ? 1 - depth : depth;
      timing += remaining * 41.8 * (1 - smooth(returning ? 0.157 : 0.21, returning ? 0.223 : 0.346, distance));
    }
    if (handoff?.name === 'jetty') {
      const away = handoff.sign > 0 ? progress : 1 - progress;
      timing += 11.6 * smooth(0.0, 0.062, away) * (1 - smooth(0.26, 0.326, away));
      timing += 15.4 * smooth(0.09, 0.157, away) * (1 - smooth(0.195, 0.253, away));
      timing += 8.21 * smooth(0.25, 0.36, away) * (1 - smooth(0.68, 0.8, away));
    }
    if (handoff?.name === 'surface') {
      const lift = surfaceRise();
      timing += 14.43 * (viaReef ? 1 : smooth(0.002, 0.061, lift)) * (1 - smooth(0.554, 0.623, lift));
      // The short pivot over the rail turns nearly a right angle.
      timing += 24 * smooth(0.491, 0.535, lift) * (1 - smooth(0.546, 0.59, lift));
      if (viaReef) timing /= 1 - reefPassEnd;
    }
    // An explicit title already has a destination. Keep the whole camera
    // path, but ease into a shorter shot as the reader becomes available.
    // A scrub, a season tour and the actual dive own their own pace.
    if (
      previous &&
      !held &&
      !preview &&
      !waterline() &&
      (seasonal ||
        handoff?.name === 'shelf' ||
        handoff?.name === 'panel' ||
        handoff?.name === 'needle' ||
        handoff?.name === 'page' ||
        handoff?.name === 'grove' ||
        handoff?.name === 'cluster' ||
        handoff?.name === 'stargaze')
    ) {
      const reading = readCue(current.id).focus >= 0;
      readingPace = T.MathUtils.damp(readingPace, Number(reading), 6, dt);
      const pace = T.MathUtils.lerp(1 / timing, 1 / Math.min(timing, 2.8), readingPace);
      timing = 1 / pace;
    }
    if (reduced) {
      progress = 1;
      if (held && travel.phase === 1) land(travel);
    } else if (held && previous) {
      const boundary = previous.place === native ? 1 : travel.reverse ? 1 - previous.walk : previous.walk;
      // A slow but live crossing should never time out half way home.
      if (travel.timer) travel.lastFrame = performance.now();
      const patience =
        previous.id === 'archive-orbit'
          ? 0.95
          : seasonal
            ? 0.943
            : previous.id === 'look-night-drift'
              ? 0.893
              : previous.id === 'tidal-inlet'
                ? 0.854
                : 0.617;
      const leavingWell = returning && previous.id === 'archive-orbit';
      const goal = travel.phase * (leavingWell ? smooth(0.98, 0.998, boundary) : smooth(patience, 0.977, boundary));
      const delta = (goal - progress) * (1 - Math.exp(-15.4 * dt));
      // Fast strokes still pass through the important poses. A stopped hand
      // can reverse before navigation commits, even in the middle of a cloud.
      const limit = returning
        ? dt *
          exitRate(leavingWell ? progress : 1 - progress) *
          (1 - 0.56 * smooth(0.431, 0.721, leavingWell ? progress : 1 - progress)) *
          (leavingWell && delta > 0 ? smooth(0.979, 0.999, boundary) : 1)
        : (dt * 1.116) / timing;
      progress = T.MathUtils.clamp(progress + T.MathUtils.clamp(delta, -limit, limit), 0, 0.998);
      if (seated) reportDepth('orbital-cosmos', progress);
      const paused =
        (handoff?.name === 'window' || seated || (returning && previous.id === 'archive-orbit')) &&
        travel.phase < 1 &&
        Math.abs(progress - goal) < 0.0024;
      phase(progress < 0.049 || paused ? '' : 'travel');
      if (travel.phase === 1 && progress >= 0.994) land(travel);
    } else {
      progress = Math.min(1, progress + dt / timing);
      if (previous && progress >= (returning ? 0.916 : 0.65)) phase('arrive');
    }
    if (previous && handoff?.name === 'window' && progress < 1) {
      const u = handoff.sign > 0 ? progress : 1 - progress;
      if (u > 0.438) return false;
    }
    const was = current.walk;
    renderView(current, 1 - smooth(0.15, 1, progress), time, dt, pan, tilt, reduced);
    anticipate(was, current.walk);
    if (previous && progress < 1) {
      renderView(previous, smooth(0, 0.85, progress), time, dt, pan, tilt, reduced);
      // A film gate only needs two renders while both sides of it are
      // visible. Keep both poses updated for a change of direction, but
      // give the entire pixel budget to a fully clear sea or house.
      const optical = opticalProgress();
      const u = handoff?.sign === -1 ? 1 - optical : optical;
      if (
        (handoff?.name === 'surface' && u > 0.627) ||
        (handoff?.name === 'jetty' && u < 0.197) ||
        (handoff?.name === 'return' && u > 0.827)
      ) {
        return false;
      }
      if ((handoff?.name === 'surface' && u < 0.201) || (handoff?.name === 'jetty' && u > 0.917)) {
        mix.draw(previous.place === native ? current.place : previous.place, undefined, 0, time, false);
        return true;
      }
      const leave = marker(previous, outbound);
      const follow = marker(current, inbound);
      mix.relay(previous.id, current.id, outbound, inbound, leave || follow, waterline(), ink, rise, handoff);
      if (prologue?.place.alignOrbit && globe) {
        const phase = previous === prologue ? progress : 1 - progress;
        prologue.place.alignOrbit(globe, camera, phase);
        const dissolve = smooth(0.734, 0.991, phase);
        mix.draw(prologue.place, dissolve > 0 ? native : undefined, dissolve, time, true);
        return true;
      }
      // A long gesture can request the exit before we even reach the
      // rim. Avoid rendering a second full sky while still outside it.
      if ((returning || seasonal) && progress === 0) mix.draw(previous.place, undefined, 0, time, orbit);
      else mix.draw(previous.place, current.place, optical, time, orbit);
    } else {
      if (previous) phase('');
      release(previous);
      previous = undefined;
      handoff = undefined;
      if (current.place === native) return false;
      mix.draw(current.place, undefined, 0, time, false);
    }
    const { targets, markers, camera: c } = current.place;
    if (targets && progress > 0.71) {
      const scale = renderer.domElement.clientHeight / (2 * Math.tan((c.fov * Math.PI) / 360));
      pins.length = targets.length + (markers?.length ?? 0);
      for (let i = 0; i < pins.length; i++) {
        const marker = markers?.[i - targets.length];
        const target = marker ?? targets[i];
        const slot = marker ? i : targets[i].slot;
        target.anchor.getWorldPosition(point);
        const depth = point.distanceTo(c.position);
        point.project(c);
        const pin = (pins[slot] ??= { slot, x: 0, y: 0, radius: 0, opacity: 0 });
        pin.pick = marker?.pick;
        pin.x = (point.x + 1) * 0.5;
        pin.y = (1 - point.y) * 0.5;
        pin.opacity = point.z < 1 && point.z > -1 ? target.presence : 0;
        pin.radius = (scale * target.size) / Math.max(depth, 0.001);
      }
      project(current.id, pins);
    } else project(current.id, []);
    return true;
  }
  return {
    move,
    draw,
    listen(room: number, clock: number) {
      if (!preview && listenToJourney)
        listenToJourney(
          previous?.id ?? current.id,
          current.id,
          previous ? opticalProgress() : 1,
          previous?.walk ?? current.walk,
          current.walk,
          harbor(),
          room,
          clock,
        );
    },
    get ready() {
      return current.ready;
    },
    get independent() {
      return current.place !== native && previous?.place !== native;
    },
    get aligningLanding() {
      return landingFromOrbit() && progress < 0.927;
    },
    get crossing() {
      return Boolean(previous ?? stoppedApproach());
    },
    get body() {
      return passageBody();
    },
    atlasLandmark(body: T.Object3D) {
      // Keep the same nucleus for both the moving camera and the sky
      // compositor. The study supplies its own pass through roomLandmarks.
      native.voyager = passageBody() === 'comet' ? body : undefined;
      return body.getWorldPosition(star);
    },
    get harbor() {
      return harbor();
    },
    get finishReturn() {
      return canFinishReturn() ? finishReturn : undefined;
    },
    roomLandmarks(
      object: T.Object3D,
      traveller: T.Object3D,
      painting: T.IUniform<T.Texture | null>,
      hull?: T.Object3D,
    ) {
      native.hull = hull;
      native.anchor = object;
      native.voyager = traveller;
      native.windowView = painting;
    },
    get painting() {
      return previous && handoff?.name === 'panel' ? (handoff.sign > 0 ? progress : 1 - progress) : undefined;
    },
    get player() {
      return previous && handoff?.name === 'needle' ? (handoff.sign > 0 ? progress : 1 - progress) : 0;
    },
    get shelf() {
      return previous && handoff?.name === 'shelf' ? (handoff.sign > 0 ? progress : 1 - progress) : 0;
    },
    get sailing() {
      return previous && handoff?.name === 'jetty' ? (handoff.sign > 0 ? progress : 1 - progress) : 0;
    },
    get evening() {
      return (current.id === 'hearth-ridge' ? current : previous)?.evening ?? false;
    },
    get boarding() {
      return previous && handoff?.name === 'boarding'
        ? smooth(0.0, 0.48, handoff.sign > 0 ? progress : 1 - progress)
        : 0;
    },
    get openingBook() {
      // Zero is still the departing desk while the illustration is loading.
      if (!previous || handoff?.name !== 'page' || street > 0) return undefined;
      return handoff.sign > 0 ? progress : 1 - progress;
    },
    get ascending() {
      return previous && handoff?.name === 'surface' ? surfaceRise() : undefined;
    },
    get homecoming() {
      return previous && handoff?.name === 'return' ? (handoff.sign > 0 ? progress : 1 - progress) : undefined;
    },
    get lookingUp() {
      return !!previous && (handoff?.name === 'starlight' || handoff?.name === 'stargaze');
    },
    get approach() {
      if (orbitSky()) return 0;
      return current.place === native ? 1 - smooth(0.14, 1, progress) : smooth(0, 0.88, progress);
    },
    press(pointer: T.Vector2) {
      if (!current.ready || previous) return;
      const action = current.place.press?.(pointer);
      if (!preview && current.id === 'tidal-inlet' && action === 'dive') diveFromRay();
      if (!preview && action && action !== 'dive') pickCollection(current.id, current.cue, action);
      if (action && action !== 'dive') return action;
    },
    dispose() {
      ended = true;
      geometry.stop();
      release(approaching);
      phase('');
      release(previous);
      release(current);
      mix.dispose();
      project(current.id, []);
    },
  };
}
