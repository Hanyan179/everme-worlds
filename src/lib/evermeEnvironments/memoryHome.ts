import * as THREE from 'three';
import type { HomeJourney } from '@/lib/homeJourney';
import type { StudyBookState } from '@/store/evermeStage';
import { deskLampPosition } from './roomSurfaces';
import { createMemoryBook } from './memoryBook';
import { readingCorner } from './landingLife';
import { disposeScene } from '@/scenes/scene';
import { buildBay } from './harborBay';
import { assembleNow } from './roomGeometry';
import { createHarbor } from './harbor';
import { createCometBody } from './cometBody';
import { createMemoryStars } from './memoryStars';
import { createHomeObjects } from './homeObjects';
import { buildCourtyard, courtyard, swingPivot } from './courtyard';
import { createRoomInterior } from './roomInterior';
import { createCoastalLagoon } from './coastalLagoon';

export type StudyRoomMode = 'about' | 'catalog' | 'reading';

export interface MemoryHomeUpdateOptions {
  mode?: StudyRoomMode;
  arrival?: number;
  boarding?: number;
  evening?: boolean;
  sailing?: number;
  homecoming?: number;
  ascending?: number;
  outside?: boolean;
  lampScale?: number;
  hoverLift?: number;
  readDepth?: number;
  scrollEnergy?: number;
  studyBook?: StudyBookState | null;
  coverOpen?: number;
  pageIndex?: number;
  cornerPeek?: number;
}

type Point = [number, number, number];
const phases = [0, 0.2, 0.36, 0.54, 0.7, 0.84, 1];
// Arrival frames the open blue-hour coastal window, glass sea and table lamp on the right,
// leaving spacious quiet plaster on the left for /about typography.
const wide = {
  eyes: [
    [-2.769, 2.146, 7.957],
    [-1.17, 2.156, 2.914],
    [0.846, 2.582, 3.526],
    [1.51, 3.2, 3.08],
    [1.74, 3.3, 2.64],
    [1.62, 2.05, -6.2],
    [1.54, 2.13, -13.18],
  ],
  looks: [
    [3.566, 1.396, -0.77],
    [-2.024, 1.239, -0.5],
    [1.725, 0.846, 0.297],
    [1.25, 0.81, 0.31],
    [1.43, 0.81, 0.13],
    [0.66, 2.15, -19.5],
    [1.75, 8.72, -32],
  ],
} satisfies Record<string, Point[]>;
const tall = {
  eyes: [
    [6.22, 2.76, 7.79],
    [-0.49, 2.81, 5.42],
    [2.064, 3.638, 3.971],
    [2.22, 4.6, 3.53],
    [2.28, 4.45, 3.38],
    [-0.55, 2.14, -5.5],
    [1.52, 2.05, -13.15],
  ],
  looks: [
    [-1.61, 1.03, -0.53],
    [-0.735, 0.12, -0.512],
    [2.041, 0.51, 0.28],
    [2.15, -0.2, 1.05],
    [2.15, -0.17, 0.99],
    [-0.72, 0.55, -16.86],
    [1.78, 7.12, -31],
  ],
} satisfies Record<string, Point[]>;
const makePath = (coordinates: Point[]) =>
  new THREE.CatmullRomCurve3(
    coordinates.map((v) => new THREE.Vector3(...v)),
    false,
    'centripetal',
  );
const paths = [wide, tall].map((p) => ({ eye: makePath(p.eyes), look: makePath(p.looks) }));

// The door is a physical opening at z=-4.76. The seat and the edge of the
// headland are passed in order, in either direction, on the same spline.
const veranda = {
  eye: makePath([
    [1.65, 3.24, 2.92],
    [1.533, 2.491, 1.719],
    [1.358, 1.767, -2.84],
    [1.277, 1.612, -6.328],
    [1.246, 1.322, -9.104],
    [1.364, 1.432, -10.973],
    [1.54, 2.13, -13.18],
  ]),
  look: makePath([
    [1.34, 0.84, 0.23],
    [1.643, 1.382, -4.98],
    [1.091, 1.282, -9.341],
    [-0.132, 1.341, -13.774],
    [0.162, 1.486, -18.926],
    [2.239, 3.411, -25.68],
    [1.75, 8.72, -32],
  ]),
};
const atDoor = new THREE.Vector3(),
  throughDoor = new THREE.Vector3();

// A desk-only visit ends on the light outside the window, with the sill still in the frame.
const roomPaths = [wide, tall].map((path, i) => {
  const room: { eyes: Point[]; looks: Point[] } =
    i === 0
      ? {
          eyes: [
            [1.05, 2.63, 3.89],
            [0.62, 2.21, 3.14],
          ],
          looks: [
            [1.15, 1.41, -1.3],
            [1.48, 2.04, -7.1],
          ],
        }
      : {
          eyes: [
            [2.04, 3.61, 4.56],
            [1.5, 2.67, 4.3],
          ],
          looks: [
            [2.1, 0.91, -0.8],
            [1.68, 1.14, -6.9],
          ],
        };
  const desk = ([arrival, start, , opened, turn]: Point[], tail: Point[]) => {
    const halfway: Point = [(start[0] + opened[0]) / 2, (start[1] + opened[1]) / 2, (start[2] + opened[2]) / 2];
    return makePath([arrival, start, halfway, opened, turn, ...tail]);
  };
  return { eye: desk(path.eyes, room.eyes), look: desk(path.looks, room.looks) };
});
// A touch scroll often stops with the seat centred in the viewport,
// a little later than the beginning of the garden chapter.
function besideSwing(progress: number) {
  return (
    THREE.MathUtils.smootherstep(progress, 0.727, 0.788) * (1 - THREE.MathUtils.smootherstep(progress, 0.827, 0.881))
  );
}

function atWorkbench(progress: number) {
  return (
    THREE.MathUtils.smootherstep(progress, 0.028, 0.12) * (1 - THREE.MathUtils.smootherstep(progress, 0.185, 0.29))
  );
}

export function roomAngle(progress: number, height: number, aspect: number, voyage = true) {
  const slim = 1 - THREE.MathUtils.smoothstep(aspect, 0.458, 0.815);
  // A narrow phone needs the whole width of the bench plus room for
  // its sway. Ease back to the original lens before sunset.
  const gardenAngle =
    voyage && aspect < 0.6
      ? Math.max(0, 2 * Math.atan(0.248 / Math.max(aspect, 0.345)) * THREE.MathUtils.RAD2DEG - 45) *
        besideSwing(progress)
      : 0;
  // Keep both the lit display and the red album in reach while walking up
  // to the desk. Open the lens a little further as the camera draws closer.
  const desk =
    THREE.MathUtils.smootherstep(progress, 0.06, 0.147) * (1 - THREE.MathUtils.smootherstep(progress, 0.177, 0.283));
  const spread = 0.254 + 0.031 * THREE.MathUtils.smoothstep(progress, 0.106, 0.213);
  const pairAngle =
    voyage && aspect < 0.7
      ? (2 * Math.atan(spread / Math.max(aspect, 0.345)) * THREE.MathUtils.RAD2DEG - 45) * atWorkbench(progress)
      : 0;
  return (
    45 +
    Math.max(6.45 * slim * desk, pairAngle) +
    gardenAngle +
    (13.74 + 14.26 * slim) *
      (1 - THREE.MathUtils.smootherstep(progress, 0.021, 0.154)) *
      (1 - THREE.MathUtils.smootherstep(height, 0.074, 0.294))
  );
}
export function memoryHomeCamera(
  progress: number,
  portrait: boolean,
  eye: THREE.Vector3,
  look: THREE.Vector3,
  voyage = true,
) {
  const value = THREE.MathUtils.clamp(progress, 0, 1);
  let segment = 0;
  while (segment < phases.length - 2 && value > phases[segment + 1]) segment++;
  const t = (segment + (value - phases[segment]) / (phases[segment + 1] - phases[segment])) / (phases.length - 1);
  const path = (voyage ? paths : roomPaths)[portrait ? 1 : 0];
  path.eye.getPoint(t, eye);
  path.look.getPoint(t, look);
  if (voyage && portrait && value < 0.29) {
    // Sight along the same point between the monitor and album as the
    // visitor crosses the room. Neither object needs to slide on the desk.
    const desk = atWorkbench(value);
    const aim = eye.x + ((-0.343 - eye.x) * (eye.z - look.z)) / (eye.z + 1.16);
    look.x = THREE.MathUtils.lerp(look.x, aim, desk);
    look.y += 0.23 * desk;
  }
  if (voyage && value > 0.6) {
    const stride = (value - 0.6) / 0.4;
    veranda.eye.getPoint(stride, atDoor);
    veranda.look.getPoint(stride, throughDoor);
    // Look up before stepping away from the writing desk. Interpolating
    // the target positions directly favours the much more distant garden
    // and whips the camera up just as the page leaves the phone frame.
    const lift = THREE.MathUtils.smoothstep(value, 0.602, 0.726);
    const step = THREE.MathUtils.smootherstep(value, 0.626, 0.737);
    if (step === 1) {
      eye.copy(atDoor);
      look.copy(throughDoor);
    } else {
      const reach = THREE.MathUtils.lerp(eye.distanceTo(look), atDoor.distanceTo(throughDoor), lift);
      look.sub(eye).normalize().lerp(throughDoor.sub(atDoor).normalize(), lift);
      eye.lerp(atDoor, step);
      look.setLength(reach).add(eye);
    }
    if (portrait) {
      // See the whole seat in a narrow frame before turning back toward the sunset.
      const seat =
        THREE.MathUtils.smootherstep(value, 0.702, 0.778) * (1 - THREE.MathUtils.smootherstep(value, 0.813, 0.883));
      eye.x -= 0.778 * seat;
      eye.z += 1.744 * seat;
      look.x -= 1.816 * seat;
      // Track the woodwork from the sill. Once we walk past it the
      // head turns seaward, without looking back over the shoulder.
      const depth = eye.z - swingPivot.z;
      const distance = THREE.MathUtils.lerp(5.55, depth, THREE.MathUtils.smootherstep(depth, 4.95, 6.15));
      const target = eye.x + ((swingPivot.x - eye.x) * (eye.z - look.z)) / distance;
      look.x = THREE.MathUtils.lerp(look.x, target, besideSwing(value));
    }
  }
}

/** Left-list / right-companion framing for the /blog document catalog. */
export function studyCatalogCamera(
  portrait: boolean,
  hoverBias: number,
  eye: THREE.Vector3,
  look: THREE.Vector3,
  aspect = 1.68,
) {
  const bias = THREE.MathUtils.clamp(hoverBias, -0.5, 0.5);
  const clampedAspect = THREE.MathUtils.clamp(aspect, 1.25, 2.5);
  const wideShift = (clampedAspect - 1.68) * 1.85;
  if (portrait) {
    eye.set(1.52 + bias * 0.24, 2.25 - bias * 0.16, 6.25 - Math.abs(bias) * 0.25);
    look.set(1.75 - bias * 0.18, 1.24 - bias * 0.22, -1.5);
  } else {
    eye.set(-0.92 - wideShift * 0.72 + bias * 0.3, 2.66 - bias * 0.12, 5.25 - Math.abs(bias) * 0.2);
    look.set(0.28 - wideShift - bias * 0.18, 1.26 - bias * 0.18, -0.95);
  }
}

/** Reading-first right-companion coastal study framing for /blog/*:
 *  tucks the open 3D book, frosted table lamp, amber tea glass, and twilight Glass Sea calmly
 *  into the right ~30% across desktop & ultrawide monitors while keeping the reading column supreme.
 */
export function studyReadingCamera(
  progress: number,
  portrait: boolean,
  eye: THREE.Vector3,
  look: THREE.Vector3,
  peek = 0,
  aspect = 1.68,
) {
  const p = THREE.MathUtils.clamp(progress, 0, 1);
  const glide = THREE.MathUtils.smootherstep(p, 0.0, 0.84);
  const starLift = THREE.MathUtils.smootherstep(p, 0.82, 1.0);
  const clampedAspect = THREE.MathUtils.clamp(aspect, 1.25, 2.5);
  const wideShift = (clampedAspect - 1.68) * 1.9;

  if (portrait) {
    eye.set(
      0.65 + glide * 0.4 + starLift * 0.1,
      2.55 - glide * 0.15 - starLift * 0.25,
      4.35 - glide * 1.0 - starLift * 1.4,
    );
    look.set(
      1.55 + glide * 0.07 + starLift * 0.03,
      1.28 + glide * 0.08 + starLift * 3.6,
      -1.85 - glide * 2.35 - starLift * 14.3,
    );
  } else {
    eye.set(
      -0.82 - wideShift * 0.72 + glide * 0.22 + starLift * 0.7,
      2.74 - glide * 0.08 - starLift * 0.3,
      5.45 - glide * 0.25 - starLift * 1.9,
    );
    look.set(
      0.12 - wideShift + glide * 0.24 + starLift * 0.5,
      1.26 + glide * 0.05 + starLift * 3.8,
      -0.75 - glide * 0.45 - starLift * 16.5,
    );
  }

  const pk = THREE.MathUtils.clamp(peek, 0, 1);
  if (pk > 0.001) {
    const peekEye = portrait ? new THREE.Vector3(1.15, 2.02, -0.35) : new THREE.Vector3(1.25, 2.05, -0.45);
    const peekLook = portrait ? new THREE.Vector3(1.5, 3.25, -19.5) : new THREE.Vector3(1.65, 3.35, -20.0);
    eye.lerp(peekEye, pk);
    look.lerp(peekLook, pk);
  }
}

const CATALOG_BOOK_VIEW: HomeJourney = {
  personal: false,
  progress: 0.04,
  stop: { name: 'arrival', progress: 0.04, at: 0 },
  author: 'Everme',
  entries: [],
  desk: { locale: 'zh-CN', aboutLabel: '', chronicleLabel: '', currentTitle: '', currentBody: '' },
};

/** Blue-hour coastal study built around the author's public entries. */
export function createMemoryHome(
  interior = createRoomInterior(),
  objects = createHomeObjects(),
  outer?: ReturnType<typeof createHarbor>,
) {
  return assembleNow(buildMemoryHome(interior, objects, outer));
}

export function* buildMemoryHome(
  interior: ReturnType<typeof createRoomInterior>,
  objects: ReturnType<typeof createHomeObjects>,
  outer?: ReturnType<typeof createHarbor>,
) {
  const group = new THREE.Group();
  const room = new THREE.Group();
  group.add(room);

  // Reading a document needs only the room. Allocate the harbor for an
  // approach, or at the first gesture back through the sliding doors.
  let harbor = outer;
  if (harbor) group.add(harbor.group);
  const lagoon = createCoastalLagoon();
  group.add(lagoon.group);
  const bay = new THREE.Group();
  const bayTime = { value: 0 };
  const coastalLights = yield* buildBay(bay, bayTime);
  yield;
  group.add(bay);

  // Keep the original illumination of the outdoor journey when the camera passes the window.
  const exterior = new THREE.Group();
  exterior.add(new THREE.HemisphereLight(0xa7c5d4, 0x493c31, 0.48));
  const moon = new THREE.DirectionalLight(0xb8d5f5, 0.78);
  moon.position.set(-4, 8, -6);
  const warm = new THREE.PointLight(0xffcc96, 15, 7.5, 2);
  warm.position.set(3.54, 2.55, -0.14);
  const source = new THREE.DirectionalLight(0xffd3a5, 1.05);
  source.position.set(2.3, 7.2, 4.2);
  source.target.position.set(1.85, 0.6, -0.35);
  source.castShadow = true;
  source.shadow.mapSize.set(1024, 1024);
  source.shadow.normalBias = 0.025;
  source.shadow.bias = -0.0003;
  exterior.add(moon, warm, source, source.target);
  exterior.visible = false;
  group.add(exterior);

  const library = readingCorner();
  room.add(library);
  room.add(interior.group);
  room.add(objects.group);
  let court: ReturnType<typeof courtyard> | undefined;
  yield;
  const book = createMemoryBook(objects.photo);
  yield;
  const memoryStars = createMemoryStars((portrait, eye, look) => memoryHomeCamera(1, portrait, eye, look));
  group.add(memoryStars.group);
  // The moving light beyond the garden is the comet we later approach.
  const clock = { value: 0 };
  const distant = createCometBody(clock, 1);
  const voyager = distant.cometHeadGroup;
  voyager.position.set(5.91, 17.36, -76.9);
  voyager.rotation.z = 0.393;
  voyager.scale.setScalar(0.743);
  group.add(voyager);
  book.group.position.set(2.16, 0.82, 0.44);
  book.group.scale.setScalar(0.65);
  book.group.rotation.y = -0.14;
  room.add(book.group);
  if (outer) {
    yield;
    court = yield* buildCourtyard();
    group.add(court.group);
  }
  let lastPersonal: boolean | undefined;
  let deskHour = 0;
  let lastMode: StudyRoomMode | undefined;

  return {
    group,
    setPointer(x: number, z: number, active: boolean) {
      lagoon.setPointer(x, z, active);
    },
    triggerRipple(x: number, z: number, strength = 1) {
      lagoon.triggerRipple(x, z, strength);
    },
    tapWindow(ray: THREE.Raycaster) {
      return court?.tap(ray) ?? false;
    },
    get launch() {
      return harbor?.boat;
    },
    sketch: objects.sketch,
    album: objects.album,
    shelf: interior.shelf,
    painting: interior.painting,
    player: interior.player,
    illustration: book.illustration,
    monitor: objects.monitor,
    photo: objects.photo,
    voyager,
    projectSky: memoryStars.project,
    composeBook: book.compose,
    hotspotAnchors(
      lampOut: THREE.Vector3,
      bookPrevOut: THREE.Vector3,
      bookNextOut: THREE.Vector3,
      seaOut: THREE.Vector3,
    ) {
      lampOut.set(deskLampPosition.x, deskLampPosition.y + 0.14, deskLampPosition.z);
      book.anchorLeftPage(bookPrevOut);
      book.anchorRightPage(bookNextOut);
      seaOut.set(7.4, 0.85, -8.5);
    },
    update(view: HomeJourney | null, progress: number, seconds: number, options?: MemoryHomeUpdateOptions) {
      const mode: StudyRoomMode = options?.mode ?? 'about';
      const lampScale = options?.lampScale ?? 1;
      const hoverLift = options?.hoverLift ?? 0;
      const readDepth = options?.readDepth ?? 0;
      const scrollEnergy = options?.scrollEnergy ?? 0;
      const studyBook = options?.studyBook ?? null;
      const isAbout = mode === 'about';
      const personal = isAbout && view?.personal === true;

      // A public timeline can be read on the desk in either mode.
      // While approaching from the harbor, stage the same closed objects.
      // No record has to be read before the destination mounts.
      const entering = isAbout && !view;
      book.group.visible = !isAbout || personal || entering || !!view?.entries.length;

      const outside = personal || !!options?.outside;
      // The reader can rehearse sunset on the monitor. Leave a little of
      // that light on the actual paper, then yield to the garden's own clock.
      const requested = personal ? (view.desk.deskLight?.current ?? 0) : 0;
      const elapsed = seconds - bayTime.value;
      deskHour = elapsed > 0 && elapsed < 0.3 ? THREE.MathUtils.damp(deskHour, requested, 8.5, elapsed) : requested;
      const study =
        deskHour *
        THREE.MathUtils.smootherstep(progress, 0.016, 0.109) *
        (1 - THREE.MathUtils.smootherstep(progress, 0.421, 0.733));
      bayTime.value = seconds;
      const arrival = options?.arrival ?? 0;
      const approach = THREE.MathUtils.smootherstep(arrival, 0.133, 0.64);
      // The last train brings dusk all the way to the landing. Hold the light
      // for as long as the visitor stays, even when scrubbing backwards.
      const lastTrain = options?.evening
        ? THREE.MathUtils.smootherstep(arrival, 0.083, 0.584) *
          (1 - THREE.MathUtils.smootherstep(options.sailing ?? 0, 0.068, 0.661))
        : 0;
      // Stop just as the sun clears the ridge. The street lamps are still
      // legible from offshore. Walking through the glass brings on day.
      const harborLight =
        1 -
        0.442 * THREE.MathUtils.smoothstep(arrival, 0.178, 0.72) -
        0.558 * THREE.MathUtils.smoothstep(arrival, 0.419, 1);
      // The first light reaches the bridge before it reaches the house.
      // The pier, room and the last train keep their own exposure.
      const sunrise =
        0.178 *
        THREE.MathUtils.smoothstep(1 - arrival, 0.003, 0.081) *
        (1 - THREE.MathUtils.smoothstep(harborLight, 0, 0.334));
      const morning = THREE.MathUtils.smootherstep(options?.sailing ?? 0, 0.164, 0.773);
      const daylight = isAbout
        ? 0.927 *
          (1 - 0.974 * lastTrain) *
          (1 - study) ** 1.49 *
          // Dawn travels from the outer hills all the way to the
          // harbour steps. Keep the warm hour while waiting at the pier.
          (options?.homecoming === undefined ? 1 : THREE.MathUtils.smootherstep(options.homecoming, 0.432, 0.969)) *
          THREE.MathUtils.lerp(harborLight + sunrise, 0.736, morning) *
          (outside ? 1 - THREE.MathUtils.smootherstep(progress, 0.808, 0.959) : 1)
        : 0;
      // Both sides of the glass see the same coast. City lights stay faint in the sun.
      coastalLights(isAbout ? 0.931 + 0.069 * approach : 0.28, daylight);
      if (isAbout && !court) {
        court = courtyard();
        group.add(court.group);
      }
      if (court) {
        court.group.visible = isAbout && arrival < 0.936;
        if (court.group.visible) court.update(seconds, daylight);
      }

      const outsideDoor = (options?.arrival ?? 0) > 0.004;
      if (!harbor && outsideDoor) {
        harbor = createHarbor();
        group.add(harbor.group);
      }
      if (harbor) {
        harbor.group.visible = outsideDoor;
        if (outsideDoor)
          harbor.update(
            seconds,
            options?.arrival ?? 0,
            options?.boarding ?? 0,
            options?.sailing ?? 0,
            daylight,
            options?.ascending,
          );
      }
      lagoon.update(seconds, daylight, lampScale, readDepth, scrollEnergy);

      const returning = !room.visible;
      room.visible = !outside || progress < 0.831;
      moon.intensity = 0.61 + daylight * 1.36;
      source.intensity = 0.43 + 2.617 * daylight;
      exterior.visible = !room.visible;

      if (room.visible) {
        objects.update(personal ? view : null, progress, personal || entering, study, seconds);
        let paperMoved = false;
        if (book.group.visible) {
          if (!isAbout && studyBook) {
            const coverOpen = options?.coverOpen ?? (mode === 'reading' ? 1 : 0.06 + hoverLift * 0.36);
            const pageIndex = options?.pageIndex ?? studyBook.pageIndex;
            const cornerPeek = options?.cornerPeek ?? studyBook.cornerPeek;
            paperMoved = book.updateStudy(studyBook, coverOpen, pageIndex, cornerPeek);
          } else {
            const bookView = isAbout ? view : CATALOG_BOOK_VIEW;
            const bookProgress = isAbout ? progress : 0.04 + hoverLift * 0.24;
            paperMoved = book.update(bookView, bookProgress);
          }
        }
        interior.update(
          isAbout ? progress : 0,
          paperMoved || returning || lastPersonal !== personal || lastMode !== mode,
          lampScale,
          seconds,
          scrollEnergy,
          daylight,
        );
        lastPersonal = personal;
        lastMode = mode;
      }
      clock.value = seconds;
      voyager.position.x = 5.89 + 0.926 * Math.cos(0.037 * seconds);
      voyager.position.y = 17.36 + 0.742 * Math.sin(0.038 * seconds);
      voyager.scale.setScalar(0.72 + 0.48 * THREE.MathUtils.smootherstep(progress, 0.805, 0.987));
      distant.cometUniforms.u_opacity.value = 0.837 * (1 - THREE.MathUtils.smoothstep(daylight, 0.016, 0.33));
      voyager.visible = daylight < 0.332 && arrival < 0.264;
      memoryStars.update(personal ? view.sky : undefined, personal ? progress : 0, seconds, view?.pageTurn?.to);
    },
    dispose() {
      book.dispose();
      objects.dispose();
      interior.dispose();
      disposeScene(library);
      court?.dispose();
      memoryStars.dispose();
      distant.dispose();
      harbor?.dispose();
      disposeScene(bay);
      lagoon.dispose();
      source.shadow.dispose();
    },
  };
}
