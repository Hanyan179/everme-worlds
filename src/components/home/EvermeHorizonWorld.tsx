import { swingPivot } from '@/lib/evermeEnvironments/courtyard';
import { readingCamera } from '@/lib/evermeEnvironments/readingCamera';
import { renderScale } from '@/lib/evermeEnvironments/renderScale';
import { boardingCamera, surfacingCamera } from '@/lib/evermeEnvironments/harborPosition';
import { boatSeat } from '@/lib/voyage';
import { useEffect, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { portraitHome, type HomeJourney } from '@/lib/homeJourney';
import {
  CLIMATE_ENVS,
  LANDMARK_SPECS,
  SEASON_PALETTES,
  isSpaceScene,
  lerpClimateEnv,
  lerpPalette,
  type EvermeSceneId,
  type EvermeSeason,
} from '@/lib/evermeWorld';
import { createSharedClimateUniforms, syncSharedClimateUniforms } from '@/lib/evermeEnvironments/climate';
import { createSkyAndAtmosphere } from '@/lib/evermeEnvironments/skyDome';
import { createSpaceCosmos } from '@/lib/evermeEnvironments/spaceCosmos';
import type { CometFleet, PointAtShuttle } from '@/lib/cometFleet';
import {
  createMemoryHome,
  memoryHomeCamera,
  roomAngle,
  studyCatalogCamera,
  studyReadingCamera,
  type StudyRoomMode,
} from '@/lib/evermeEnvironments/memoryHome';
import { createStudyEnvMap, deskLampPosition } from '@/lib/evermeEnvironments/roomSurfaces';
import { compileViews } from '@/lib/evermeEnvironments/compileViews';
import { approachInk } from '@/lib/evermeEnvironments/framedInk';
import { prepareStudy } from '@/lib/evermeEnvironments/prepareStudy';
import { mapLooks } from '@/scenes/catalog';
import { walkAt, readCrossing, watchCrossing } from '@/store/landscapeWalk';
import { projectArrival, showDeskObject, viewOfPier, type ApproachMark } from '@/store/arrivalLens';
import { portVisible, pierHeight } from '@/lib/evermeEnvironments/harborFlight';
import { comingHome, approachStation } from '@/lib/evermeEnvironments/harbor';
import { createLandscapeJourney, isScenery } from '@/lib/evermeEnvironments/landscapes/journey';
import { createCabinEnvironment } from '@/lib/evermeEnvironments/earthCabin';
import {
  consumeEarthOrbitFlyTo,
  consumeEarthOrbitReset,
  consumeEarthOrbitZoomDelta,
  consumeStudyLampPulse,
  consumeStudySeaRipple,
  getEffectiveScene,
  getDepartureLens,
  getStudyBook,
  getStudyHover,
  getStudyHoveredHotspot,
  getStudyPeek,
  getStudyScroll,
  getStudyTone,
  publishEarthPlaceProjections,
  publishLandmarkProjections,
  publishStudyHotspots,
  pulseStudyLamp,
  reportLiveAltitudeKm,
  subscribeEvermeStage,
  type LandmarkProjection,
  type StudyHotspotProjection,
} from '@/store/evermeStage';

/** Persistent renderer with independent celestial destinations and local Earth climates.
 * Navigation preserves the renderer while reading and hidden tabs pause animation.
 */

interface CameraPose {
  eye: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
  altitudeKm: number;
  allowOrbitDrag: boolean;
}

const ORBIT_CAMERA: CameraPose = {
  eye: new THREE.Vector3(-2.5, 2, 22.8),
  look: new THREE.Vector3(-1.9, -0.1, 0),
  fov: 42,
  altitudeKm: 420,
  allowOrbitDrag: true,
};
const CAMERA_POSES: Record<EvermeSceneId, CameraPose> = {
  ...mapLooks(() => ORBIT_CAMERA),
  'earth-orbit': {
    eye: new THREE.Vector3(0, 0.35, 17.8),
    look: new THREE.Vector3(0, 0, 0),
    fov: 38,
    altitudeKm: 420,
    allowOrbitDrag: true,
  },
  'comet-orbit': ORBIT_CAMERA,
  'archive-orbit': ORBIT_CAMERA,
  'workshop-orbit': ORBIT_CAMERA,
  'blackhole-orbit': ORBIT_CAMERA,
  'saturn-orbit': ORBIT_CAMERA,
  'orbital-cosmos': ORBIT_CAMERA,
  'atlas-orbit': {
    eye: new THREE.Vector3(0, 0, 28),
    look: new THREE.Vector3(0, 0, 0),
    fov: 42,
    altitudeKm: 420,
    allowOrbitDrag: false,
  },
  'alpine-peaks': {
    eye: new THREE.Vector3(-3.2, 2.9, 14.2),
    look: new THREE.Vector3(4.6, 1.35, -10.5),
    fov: 44,
    altitudeKm: 3.8,
    allowOrbitDrag: false,
  },
  'cascade-falls': {
    eye: new THREE.Vector3(-2.6, 1.05, 11.4),
    look: new THREE.Vector3(4.0, -0.45, -4.8),
    fov: 46,
    altitudeKm: 1.2,
    allowOrbitDrag: false,
  },
  'prairie-aurora': {
    eye: new THREE.Vector3(-3.0, 0.95, 13.8),
    look: new THREE.Vector3(3.4, -0.25, -8.5),
    fov: 45,
    altitudeKm: 0.6,
    allowOrbitDrag: false,
  },
  'tidal-inlet': {
    eye: new THREE.Vector3(0, 1.54, 7),
    look: new THREE.Vector3(0, 0.72, -10),
    fov: 45,
    altitudeKm: 0,
    allowOrbitDrag: false,
  },
  'mirror-bay': {
    eye: new THREE.Vector3(-2.4, 1.45, 12.2),
    look: new THREE.Vector3(5.0, -0.45, -13.0),
    fov: 44,
    altitudeKm: 0.2,
    allowOrbitDrag: false,
  },
  'hearth-ridge': {
    eye: new THREE.Vector3(0.15, 1.37, 3.72),
    look: new THREE.Vector3(0.3, 1.01, -2.5),
    fov: 45,
    altitudeKm: 0.05,
    allowOrbitDrag: false,
  },
  'zenith-calm': {
    eye: new THREE.Vector3(-2.0, 8.0, 14.0),
    look: new THREE.Vector3(2.0, 9.2, -16.0),
    fov: 40,
    altitudeKm: 680,
    allowOrbitDrag: false,
  },
};

export default function EvermeHorizonWorld({
  season,
  paused = false,
  className = '',
  initialScene,
  closeUp = false,
  fleet,
  pointAtShuttle,
  memoryPage = false,
  studyMode,
  scenicReading = false,
  pierView,
  onUnavailable,
  homeJourney,
}: {
  season: EvermeSeason;
  paused?: boolean;
  className?: string;
  initialScene?: EvermeSceneId;
  closeUp?: boolean;
  fleet?: CometFleet;
  pointAtShuttle?: RefObject<PointAtShuttle | null>;
  memoryPage?: boolean;
  studyMode?: StudyRoomMode | null;
  scenicReading?: boolean;
  pierView?: number;
  onUnavailable?: () => void;
  homeJourney?: RefObject<HomeJourney | null>;
}) {
  const effectiveStudyMode: StudyRoomMode | null = studyMode ?? (memoryPage ? 'about' : null);
  const presentationRef = useRef({
    initialScene,
    closeUp,
    fleet,
    pointAtShuttle,
    studyMode: effectiveStudyMode,
    scenicReading,
    pierView,
    onUnavailable,
    homeJourney,
  });
  presentationRef.current = {
    initialScene,
    closeUp,
    fleet,
    pointAtShuttle,
    studyMode: effectiveStudyMode,
    scenicReading,
    pierView,
    onUnavailable,
    homeJourney,
  };
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const resumeRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!paused) resumeRef.current?.();
  }, [paused]);
  const hostRef = useRef<HTMLDivElement>(null);
  const seasonRef = useRef(season);
  seasonRef.current = season;

  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof window === 'undefined') return;

    const initW = Math.max(1, host.clientWidth);
    const initH = Math.max(1, host.clientHeight);
    const compact = navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4;
    const budget = renderScale(initW, initH, window.devicePixelRatio, compact);
    let pixelRatio = budget.ratio;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      document.documentElement.classList.add('no-gpu');
      return () => document.documentElement.classList.remove('no-gpu');
    }

    renderer.setDrawingBufferSize(initW, initH, pixelRatio);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'everme-world-canvas';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 320);

    // Selective HDR post-processing pipeline for the coastal study (RenderPass -> UnrealBloomPass -> OutputPass)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let composerTarget: THREE.WebGLRenderTarget | null = null;
    try {
      const isWebGL2 = renderer.capabilities.isWebGL2;
      composerTarget = new THREE.WebGLRenderTarget(initW, initH, {
        type: THREE.HalfFloatType,
        samples: isWebGL2 ? (compact ? 2 : 4) : 0,
      });
      composer = new EffectComposer(renderer, composerTarget);
      composer.setPixelRatio(pixelRatio);
      composer.setSize(initW, initH);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.42, 0.62, 0.82);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    } catch {
      composerTarget?.dispose();
      composerTarget = null;
      composer?.dispose();
      composer = null;
      bloomPass = null;
    }

    const initSeason = seasonRef.current;
    const initEnv = CLIMATE_ENVS[initSeason];
    const initPal = SEASON_PALETTES[initSeason];
    const initSceneId = presentationRef.current.initialScene ?? getEffectiveScene();
    host.dataset.scene = initSceneId;

    const shared = createSharedClimateUniforms(initEnv, initPal, pixelRatio, isSpaceScene(initSceneId) ? 1 : 0);

    const sky = createSkyAndAtmosphere(shared);
    scene.add(sky.group);
    scene.add(sky.veilMesh);

    let envRT: THREE.WebGLRenderTarget | null = null;
    let cosmos: ReturnType<typeof createSpaceCosmos> | null = null;
    // A crossing used to render the study into an 8-bit buffer before
    // tone mapping. Keep the very same highlights, shadows and glass as
    // when someone stops to read, even while the second view is moving.
    const pipeline = composer;
    const finishRoom = pipeline
      ? () => {
          const previous = pipeline.renderToScreen;
          try {
            pipeline.renderToScreen = false;
            pipeline.render();
            return pipeline.readBuffer.texture;
          } finally {
            pipeline.renderToScreen = previous;
          }
        }
      : undefined;
    const margin = readingCamera();
    const journey = createLandscapeJourney(renderer, scene, camera, initSceneId, undefined, finishRoom, margin, () =>
      presentationRef.current.onUnavailable?.(),
    );
    let cabin: ReturnType<typeof createCabinEnvironment> | null = null;
    let archive: ReturnType<typeof createMemoryHome> | null = null;
    let preparing: Promise<void> | undefined;
    let disposed = false;
    const isDisposed = () => disposed;
    let nextLens: StudyRoomMode | null = null;
    const lens = () =>
      presentationRef.current.initialScene === 'hearth-ridge'
        ? presentationRef.current.studyMode
        : (nextLens ?? presentationRef.current.studyMode);
    const lighting = () => (envRT ??= createStudyEnvMap(renderer)).texture;
    let showingMemoryHome = false;
    let homePosition: number | undefined;
    let seated = 0;
    let bearing = 0,
      berth = 0;
    let studyLampLevel = 1;
    let studyHoverBias = 0;
    let studyBookLift = 0;
    let studyCoverOpen = 0;
    let studyPagePos = 0;
    let studyCornerPeek = 0;
    let studyPeekMix = 0;
    let studyScrollEnergy = 0;
    let prevReadingP = 0;
    let lastStudyMode: StudyRoomMode | null = null;
    let studyCameraInitialized = false;
    const studyEye = new THREE.Vector3();
    const studyLook = new THREE.Vector3();
    const coverAt = new THREE.Vector3();
    const projectDesk = (id: Parameters<typeof showDeskObject>[0], surface: THREE.Mesh, visible: boolean) => {
      if (!visible) return showDeskObject(id);
      surface.updateWorldMatrix(true, false);
      const corners = surface.geometry.getAttribute('position');
      let left = 1,
        top = 1,
        right = -1,
        bottom = -1;
      for (let i = 0; i < corners.count; i++) {
        coverAt.fromBufferAttribute(corners, i).applyMatrix4(surface.matrixWorld).project(camera);
        if (Math.abs(coverAt.z) >= 1) return showDeskObject(id);
        left = Math.min(left, coverAt.x);
        right = Math.max(right, coverAt.x);
        bottom = Math.max(bottom, -coverAt.y);
        top = Math.min(top, -coverAt.y);
      }
      if (id === 'painting') {
        // Only the visible part of the canvas accepts a click on the
        // first wide view. A crop never leaves a target over the room.
        left = Math.max(-1, left);
        right = Math.min(1, right);
        if ((right - left) * 0.5 * host.clientWidth < 52) return showDeskObject(id);
      }
      showDeskObject(
        id,
        0.5 + 0.25 * (left + right),
        0.5 + 0.25 * (top + bottom),
        (right - left) * 0.48 * host.clientWidth,
        (bottom - top) * 0.48 * host.clientHeight,
      );
    };
    const hsLamp = new THREE.Vector3();
    const hsBookPrev = new THREE.Vector3();
    const hsBookNext = new THREE.Vector3();
    const hsSea = new THREE.Vector3();
    const arrivalMarks: [ApproachMark, THREE.Vector3][] = [
      ['room', deskLampPosition],
      ['station', new THREE.Vector3(-15.7, 1.51, 12.86)],
      ['bay', new THREE.Vector3(11.44, 0.141, 21.773)],
    ];
    const hsProj = new THREE.Vector3();
    const homeStart: CameraPose = {
      ...CAMERA_POSES['hearth-ridge'],
      eye: new THREE.Vector3(),
      look: new THREE.Vector3(),
    };
    const poseFor = (id: EvermeSceneId) => {
      const mode = lens();
      if (id !== 'hearth-ridge' || !mode) return CAMERA_POSES[id];
      const portrait = host.clientWidth < 768;
      if (mode === 'catalog') studyCatalogCamera(portrait, 0, homeStart.eye, homeStart.look);
      else if (mode === 'reading') studyReadingCamera(0, portrait, homeStart.eye, homeStart.look);
      else memoryHomeCamera(0, portraitHome(host.clientWidth, host.clientHeight), homeStart.eye, homeStart.look);
      return homeStart;
    };

    const ensureEnvironment = (id: EvermeSceneId) => {
      if (isScenery(id)) return;
      if (isSpaceScene(id) && !cosmos) {
        cosmos = createSpaceCosmos(shared, pixelRatio);
        scene.add(cosmos.group);
      } else if (id === 'hearth-ridge') {
        lighting();
        if (lens() && !archive) {
          archive = createMemoryHome();
          scene.add(archive.group);
        } else if (!lens() && !cabin) {
          cabin = createCabinEnvironment(shared);
          scene.add(cabin.group);
        }
      }
    };

    const setVisibleEnvironment = (id: EvermeSceneId) => {
      host.dataset.scene = id;
      ensureEnvironment(id);
      if (cosmos) cosmos.group.visible = isSpaceScene(id);
      showingMemoryHome = id === 'hearth-ridge' && lens() !== null;
      sky.group.visible = !showingMemoryHome;
      if (archive) archive.group.visible = showingMemoryHome;
      if (cabin) cabin.group.visible = id === 'hearth-ridge' && !showingMemoryHome;
      if (!showingMemoryHome) {
        homePosition = undefined;
        seated = 0;
        bearing = 0;
        studyCameraInitialized = false;
        delete host.dataset.homeStation;
      }

      const isCabin = id === 'hearth-ridge';
      renderer.shadowMap.enabled = isCabin;
      scene.environment = isCabin && envRT ? envRT.texture : null;
      scene.environmentIntensity = showingMemoryHome ? 0.62 : isCabin ? 0.48 : 0;
    };

    let targetSceneId: EvermeSceneId = initSceneId;
    let renderedSceneId: EvermeSceneId = initSceneId;
    let transStart = performance.now() - 3000;
    let transDuration = 1150;
    let transSwapped = true;
    let transCrossLayer = false;

    let activeSeason: EvermeSeason = initSeason;
    let fromEnv = initEnv;
    let toEnv = initEnv;
    let fromPal = initPal;
    let toPal = initPal;
    let climateT = 1;

    let spaceMix = isSpaceScene(initSceneId) ? 1 : 0;
    let zenithMix = initSceneId === 'zenith-calm' ? 1 : 0;

    const warmDesk = (direct = false) => {
      preparing ??= prepareStudy(renderer, lighting, composerTarget, bloomPass, isDisposed, direct)
        .then((room) => {
          if (!room) return;
          if (disposed || archive) return room.dispose();
          archive = room;
          room.group.visible = false;
          scene.add(room.group);
        })
        .catch(() => {
          // Direct entry can still build the room synchronously.
          preparing = undefined;
        });
      return preparing;
    };

    let charting: Promise<void> | undefined;
    const warmSky = () => {
      charting ??= (async () => {
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        if (disposed) return;
        const space = createSpaceCosmos(shared, pixelRatio);
        const staging = new THREE.Scene();
        staging.add(space.group);
        const view = { scene: staging, camera, companion: sky.group };
        // The sky is also the outgoing view of the first trip to a planet.
        // A single pixel selects the transition colour space without allocating
        // the study's full-resolution multisampled targets on the home page.
        const sample = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
        try {
          await compileViews(renderer, [
            { ...view, target: null },
            { ...view, target: sample },
          ]);
        } finally {
          sample.dispose();
        }
        if (isDisposed() || cosmos) return space.dispose();
        cosmos = space;
        cosmos.group.visible = false;
        scene.add(cosmos.group);
      })().catch(() => {
        charting = undefined;
      });
      return charting;
    };

    const initialPreparation =
      initSceneId === 'hearth-ridge' && lens()
        ? warmDesk(true)
        : isSpaceScene(initSceneId) && !isScenery(initSceneId)
          ? warmSky()
          : undefined;
    let opening = !!initialPreparation;
    if (initialPreparation) {
      renderer.domElement.style.opacity = '0';
      void initialPreparation.then(() => {
        if (disposed || !opening) return;
        opening = false;
        setVisibleEnvironment(renderedSceneId);
        renderer.domElement.style.opacity = '';
      });
    } else setVisibleEnvironment(renderedSceneId);

    const startPose = poseFor(initSceneId);
    let camFromEye = startPose.eye.clone().multiplyScalar(1.06);
    let camFromLook = startPose.look.clone();
    let camFromFov = startPose.fov;
    let camTo = startPose;
    let camStart = performance.now();
    let camDuration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 16 : 1100;

    const liveEye = camFromEye.clone();
    const liveLook = camFromLook.clone();
    let liveFov = camFromFov;

    const inspectionLook = new THREE.Vector3();
    const inspectionEye = new THREE.Vector3();
    const followEye = new THREE.Vector3(),
      followLook = new THREE.Vector3();
    let following = false;
    const cometPosition = new THREE.Vector3();
    const lookAt = new THREE.Vector3();
    let inspection = 0;
    const beginTransitionTo = (nextScene: EvermeSceneId) => {
      // A request can be reversed before its assets are ready. Only relinquish
      // the initial painting once a replacement camera actually takes over.
      opening = false;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const prevScene = targetSceneId;
      targetSceneId = nextScene;
      journey.move(nextScene, reduced);
      if (isScenery(nextScene) || isScenery(prevScene)) {
        transStart = performance.now() - 3000;
        transSwapped = true;
        sky.veilUniforms.u_veil.value = 0;
        if (isScenery(nextScene)) {
          host.dataset.scene = nextScene;
          delete host.dataset.homeStation;
          publishLandmarkProjections([]);
          publishEarthPlaceProjections([]);
          publishStudyHotspots([]);
          if (renderedSceneId === 'earth-orbit' && cosmos) {
            const place =
              nextScene === 'cascade-falls'
                ? 'valley'
                : nextScene === 'alpine-peaks'
                  ? 'alpine'
                  : nextScene === 'mirror-bay'
                    ? 'coast'
                    : nextScene === 'prairie-aurora'
                      ? 'prairie'
                      : undefined;
            if (place) cosmos.earth.focusPlace(place);
          }
        } else {
          renderedSceneId = nextScene;
          setVisibleEnvironment(nextScene);
          camTo = poseFor(nextScene);
          camFromEye = camTo.eye.clone();
          camFromLook = camTo.look.clone();
          camFromFov = camTo.fov;
          camStart = performance.now() - 3000;
          spaceMix = isSpaceScene(nextScene) ? 1 : 0;
        }
        return;
      }
      transCrossLayer = isSpaceScene(prevScene) !== isSpaceScene(nextScene);
      transStart = performance.now();
      transDuration = reduced ? 16 : transCrossLayer ? 1240 : 1040;
      transSwapped = reduced;

      if (reduced) {
        renderedSceneId = nextScene;
        setVisibleEnvironment(renderedSceneId);
      }

      camFromEye = liveEye.clone();
      camFromLook = liveLook.clone();
      camFromFov = liveFov;
      camTo = poseFor(nextScene);
      camStart = performance.now();
      camDuration = reduced ? 16 : transCrossLayer ? 1280 : 1080;
    };

    let pendingDescent = false;
    let requested = targetSceneId;
    let requestNumber = 0;
    const followRoute = () => {
      const route = getEffectiveScene();
      const travel = readCrossing();
      const nextScene = travel?.from === route ? travel.to : route;
      if (nextScene === requested) return;
      requested = nextScene;
      pendingDescent = false;
      const ticket = ++requestNumber;
      if (nextScene === targetSceneId) return;
      nextLens =
        getDepartureLens() ??
        (travel && nextScene === 'hearth-ridge' ? 'about' : null) ??
        (presentationRef.current.initialScene === nextScene ? presentationRef.current.studyMode : null);
      const preparation =
        nextScene === 'hearth-ridge' && nextLens && !archive
          ? warmDesk()
          : isSpaceScene(nextScene) && !isScenery(nextScene) && !cosmos
            ? warmSky()
            : undefined;
      // The route can resolve while both globe cameras are still aligning.
      // Keep the drag angle and projected coast until the handoff is complete.
      const enter = () => {
        if (disposed || requestNumber !== ticket) return;
        if (nextScene === 'hearth-ridge' && journey.aligningLanding) pendingDescent = true;
        else beginTransitionTo(nextScene);
      };
      if (preparation) void preparation.then(enter);
      else enter();
    };
    const unsubscribeStage = subscribeEvermeStage(followRoute);
    const stopFollowing = watchCrossing(followRoute);
    if (readCrossing()) followRoute();

    const pointerNdc = new THREE.Vector2(0, 0);
    const smoothPointer = new THREE.Vector2(0, 0);
    const raycaster = new THREE.Raycaster();
    const coastalWaterPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.25);
    const hitPoint = new THREE.Vector3();

    let isDragging = false;
    let dragMoved = false;
    let lastX = 0;
    let lastY = 0;
    let dragYaw = 0;
    let dragPitch = 0;
    let velYaw = 0;
    let velPitch = 0;
    let scrollP = 0;
    let earthZoomOffset = 0;
    let heldGlobe: number | null = null;

    const onWheel = (e: WheelEvent) => {
      if (presentationRef.current.scenicReading) return;
      if (targetSceneId !== 'earth-orbit' || renderedSceneId !== 'earth-orbit') return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('.inspector-card-shell, .dw-root, .earth-recent-list, .orbit-toc')) return;
      earthZoomOffset = Math.max(-4.2, Math.min(4.2, earthZoomOffset + e.deltaY * 0.005));
    };

    const onPointerDown = (e: PointerEvent) => {
      if (presentationRef.current.scenicReading && !getStudyPeek()) return;
      const globe = renderedSceneId === 'earth-orbit' && targetSceneId === 'earth-orbit';
      if (e.button !== 0 || (e.pointerType === 'touch' && !e.isPrimary)) return;
      if (!globe && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'a, button:not(.earth-beacon), input, textarea, select, header, summary, img, video, audio, .code-block-wrapper, .mdx-prompt, dialog, .scene-reading, .orbit-toc, .dw-root, .earth-telemetry-dock, .right-control-column, .camera-dock, .inspector-card-shell, .earth-mobile-dock',
        )
      )
        return;
      if (globe && cosmos) {
        heldGlobe = e.pointerId;
        cosmos.earth.grab(e.timeStamp);
      }
      isDragging = true;
      dragMoved = false;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (heldGlobe !== null && heldGlobe !== e.pointerId) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      pointerNdc.set((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
      if (
        isDragging &&
        (isScenery(targetSceneId) || showingMemoryHome) &&
        Math.hypot(e.clientX - lastX, e.clientY - lastY) > 4
      )
        dragMoved = true;
      if (isDragging && !isScenery(targetSceneId) && CAMERA_POSES[renderedSceneId].allowOrbitDrag) {
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        if (Math.hypot(dx, dy) > 3) dragMoved = true;
        velYaw = dx * 0.0045;
        velPitch = dy * 0.0032;
        if (renderedSceneId === 'earth-orbit' && cosmos) {
          const distance = Math.max(8, camera.position.z);
          const radius = Math.max(72, (h * (w < 768 ? 5.8 : 6.8) * camera.zoom) / distance);
          cosmos.earth.applyDrag(dx / radius, dy / radius, e.timeStamp);
        } else {
          dragYaw += velYaw;
          dragPitch = Math.max(-0.45, Math.min(0.45, dragPitch + velPitch));
        }
        lastX = e.clientX;
        lastY = e.clientY;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (heldGlobe !== null) {
        if (e.pointerId !== heldGlobe) return;
        cosmos?.earth.release(e.timeStamp);
        isDragging = false;
        heldGlobe = null;
        return;
      }
      const wasClick = isDragging && !dragMoved;
      isDragging = false;
      if (!wasClick) return;
      if (isScenery(targetSceneId)) {
        journey.press(
          new THREE.Vector2(
            (e.clientX / Math.max(1, host.clientWidth)) * 2 - 1,
            1 - (e.clientY / Math.max(1, host.clientHeight)) * 2,
          ),
        );
        return;
      }
      if (showingMemoryHome && archive) {
        const w = Math.max(1, host.clientWidth);
        const h = Math.max(1, host.clientHeight);
        const ndc = new THREE.Vector2((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        if (archive.tapWindow(raycaster)) return;
        if (raycaster.ray.intersectPlane(coastalWaterPlane, hitPoint)) {
          archive.triggerRipple(
            THREE.MathUtils.clamp(hitPoint.x, -45, 45),
            THREE.MathUtils.clamp(hitPoint.z, -80, -4.4),
            1.0,
          );
          pulseStudyLamp(0.24);
        }
      }
    };

    const onScroll = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      scrollP = Math.min(1, Math.max(0, window.scrollY / max));
    };

    let pendingResize = false;
    let width = initW,
      height = initH;
    const fitCanvas = (w: number, h: number, ratio: number) => {
      if (width === w && height === h && pixelRatio === ratio) return;
      const changed = ratio !== pixelRatio;
      width = w;
      height = h;
      pixelRatio = ratio;
      shared.u_pixelRatio.value = ratio;
      renderer.setDrawingBufferSize(w, h, ratio);
      if (changed) composer?.setPixelRatio(ratio);
      composer?.setSize(w, h);
    };
    const onResize = () => {
      // A resize clears the drawing buffer. Keep the last frame behind the paper until it closes.
      pendingResize = pausedRef.current;
      if (pendingResize) return;
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      fitCanvas(w, h, budget.resize(w, h, window.devicePixelRatio));
    };

    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    const cancelDrag = () => {
      isDragging = false;
      if (heldGlobe !== null) cosmos?.earth.release();
      heldGlobe = null;
    };
    window.addEventListener('blur', cancelDrag);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    const sizeObserver = new ResizeObserver(onResize);
    sizeObserver.observe(host);
    window.addEventListener('resize', onResize);
    onScroll();

    const tmpWorld = new THREE.Vector3();
    const tmpProj = new THREE.Vector3();

    let rafId = 0;
    let lost = false;
    let prevNow = performance.now();
    let elapsed = prevNow * 0.001;
    const prepareAfter = prevNow + 624;
    let firstLight = initSceneId === 'orbital-cosmos';

    const animate = (now: number) => {
      if (lost || document.hidden || pausedRef.current) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(animate);
      if (opening || document.documentElement.classList.contains('fs-active')) return;

      const interval = now - prevNow;
      const dt = Math.min(0.05, Math.max(0.001, interval / 1000));
      if (journey.ready) {
        const ratio = budget.sample(interval, now);
        if (ratio !== undefined) fitCanvas(width, height, ratio);
      }
      prevNow = now;
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      // Sunlight, waves and flying objects resume where the reader left them.
      if (!reduced) elapsed += dt;
      const tSec = reduced ? 0 : elapsed;

      if (reduced) smoothPointer.set(0, 0);
      else smoothPointer.lerp(pointerNdc, 1 - Math.exp(-dt * 4.1));
      margin.update(
        targetSceneId,
        host.clientWidth,
        host.clientHeight,
        presentationRef.current.scenicReading,
        getStudyPeek(),
        getStudyScroll(),
        dt,
        reduced,
      );
      if (pendingDescent && (reduced || !journey.aligningLanding)) {
        pendingDescent = false;
        beginTransitionTo('hearth-ridge');
      }
      journey.listen(homePosition ?? 0, tSec);
      if (journey.independent) {
        if (
          !preparing &&
          !archive &&
          ((targetSceneId === 'orbital-cosmos' && walkAt('orbital-cosmos') > 0.06) ||
            // A direct visit to the ink landscape has two ends. Both
            // lead back to the wall. Prepare it before a return gesture.
            (targetSceneId === 'look-ink-flight' && journey.ready && now > prepareAfter) ||
            // Keep the return destination warm while the eyes are in the tunnel.
            (targetSceneId === 'archive-orbit' && journey.ready && (reduced || walkAt(targetSceneId) > 0.29)) ||
            (targetSceneId === 'look-night-drift' && journey.ready && walkAt(targetSceneId) > 0.63))
        )
          void warmDesk();
        journey.draw(tSec, dt, smoothPointer.x, smoothPointer.y, reduced, false);
        if (firstLight && journey.ready) {
          firstLight = false;
          host.dataset.firstLight = '';
        }
        return;
      }
      if (seasonRef.current !== activeSeason) {
        fromEnv = lerpClimateEnv(fromEnv, toEnv, climateT);
        fromPal = lerpPalette(fromPal, toPal, climateT);
        activeSeason = seasonRef.current;
        toEnv = CLIMATE_ENVS[activeSeason];
        toPal = SEASON_PALETTES[activeSeason];
        climateT = 0;
      }
      if (reduced) climateT = 1;
      if (climateT < 1) climateT = Math.min(1, climateT + dt * 1.15);
      const env = lerpClimateEnv(fromEnv, toEnv, climateT);
      const pal = lerpPalette(fromPal, toPal, climateT);
      if (isSpaceScene(renderedSceneId)) env.starStrength = 0.85;

      const transRaw = reduced ? 1 : Math.min(1, (now - transStart) / transDuration);
      if (!transSwapped && transRaw >= 0.44) {
        transSwapped = true;
        renderedSceneId = targetSceneId;
        setVisibleEnvironment(renderedSceneId);
        const landing = poseFor(renderedSceneId);
        const approach =
          renderedSceneId === 'hearth-ridge'
            ? new THREE.Vector3(1.05, 0.24, 1.65)
            : renderedSceneId === 'comet-orbit'
              ? new THREE.Vector3(2.05, 0.5, 2.1)
              : new THREE.Vector3(0, transCrossLayer ? 1.0 : 0.35, 1.4);
        camFromEye = landing.eye.clone().add(approach);
        camFromLook = landing.look.clone();
        camFromFov = landing.fov + (transCrossLayer ? 4.0 : 2.0);
        camTo = landing;
        camStart = now;
        camDuration = Math.max(380, transDuration * 0.62);
      }

      const veilBell = transRaw < 1 ? Math.pow(Math.sin(transRaw * Math.PI), 1.35) : 0;
      sky.veilUniforms.u_veil.value = veilBell * (transCrossLayer ? 0.88 : 0.62);
      sky.veilMesh.visible = sky.veilUniforms.u_veil.value >= 0.005;

      const targetSpace = isSpaceScene(renderedSceneId) ? 1 : 0;
      const targetZenith = renderedSceneId === 'zenith-calm' ? 1 : 0;
      spaceMix += (targetSpace - spaceMix) * Math.min(1, dt * 4.2);
      zenithMix += (targetZenith - zenithMix) * Math.min(1, dt * 4.2);

      syncSharedClimateUniforms(shared, env, pal, tSec, spaceMix, zenithMix);

      const camRaw = reduced ? 1 : Math.min(1, (now - camStart) / camDuration);
      const camK = camRaw < 0.5 ? 4 * camRaw * camRaw * camRaw : 1 - Math.pow(-2 * camRaw + 2, 3) / 2;
      const camBell = Math.sin(camRaw * Math.PI);

      liveEye.lerpVectors(camFromEye, camTo.eye, camK);
      liveLook.lerpVectors(camFromLook, camTo.look, camK);
      liveFov = camFromFov + (camTo.fov - camFromFov) * camK + (transRaw < 1 ? veilBell * 3.4 : 0);
      reportLiveAltitudeKm(CAMERA_POSES[targetSceneId].altitudeKm);

      const isOrbitView = isSpaceScene(renderedSceneId);
      const isCabinView = renderedSceneId === 'hearth-ridge';
      if (
        isCabinView &&
        presentationRef.current.initialScene === renderedSceneId &&
        showingMemoryHome !== (presentationRef.current.studyMode !== null) &&
        transSwapped
      )
        setVisibleEnvironment(renderedSceneId);

      if (reduced || renderedSceneId === 'atlas-orbit' || renderedSceneId === 'earth-orbit') {
        dragYaw = 0;
        dragPitch = 0;
        velYaw = 0;
        velPitch = 0;
      }
      if (!isDragging) {
        velYaw *= 0.92;
        velPitch *= 0.92;
        dragYaw += velYaw;
        dragPitch = Math.max(-0.45, Math.min(0.45, dragPitch + velPitch));
      }
      if (!isOrbitView) {
        dragYaw *= 0.9;
        dragPitch *= 0.9;
      }
      if (renderedSceneId === 'earth-orbit') {
        if (consumeEarthOrbitReset()) {
          earthZoomOffset = 0;
          cosmos?.earth.resetView();
        }
        earthZoomOffset = Math.max(-4.2, Math.min(4.2, earthZoomOffset + consumeEarthOrbitZoomDelta()));
        const fly = consumeEarthOrbitFlyTo();
        if (fly && cosmos) cosmos.earth.focusPlace(fly);
      } else {
        earthZoomOffset *= 0.9;
      }

      if (cosmos) {
        const rotateWholeGroup = isOrbitView && renderedSceneId !== 'earth-orbit';
        cosmos.group.rotation.set(rotateWholeGroup ? dragPitch * 0.65 : 0, rotateWholeGroup ? dragYaw * 0.85 : 0, 0);
        cosmos.group.updateMatrixWorld();
      }

      const isNarrow = document.documentElement.clientWidth < 768;
      const narrowPull = isNarrow ? (isOrbitView ? 4.5 : isCabinView ? 2.05 : 3.0) : 0;
      const narrowCabinOffset = isNarrow && isCabinView ? 0.73 : 0;
      const earthOrbitZoom = renderedSceneId === 'earth-orbit' ? earthZoomOffset : 0;
      const flight = journey.crossing && renderedSceneId === 'earth-orbit' ? journey.approach : 0;

      const parallaxAmp = reduced ? 0 : (isOrbitView ? 0.25 : isCabinView ? 0.11 : 0.34) * margin.parallax;
      const diveForward = !transSwapped && transRaw < 0.44 ? transRaw * (isCabinView ? 1.6 : 4.8) : 0;
      const scrollTiltY = scrollP * (isOrbitView ? 0 : isCabinView ? 0.22 : 0.72);

      camera.position.set(
        liveEye.x + smoothPointer.x * parallaxAmp + narrowCabinOffset,
        liveEye.y + smoothPointer.y * parallaxAmp * 0.65 - scrollTiltY,
        THREE.MathUtils.lerp(liveEye.z + narrowPull + earthOrbitZoom - diveForward, 8.5, flight),
      );
      camera.up.set(camBell * 0.028 * (camTo.eye.x >= camFromEye.x ? 1 : -1), 1, 0).normalize();
      camera.fov = liveFov;
      // The harbor reflector is only a few centimetres above the open
      // water. Use the available depth precision high over the coast, and
      // restore the near plane well before the camera enters the window.
      camera.near = 0.1 + 3.4 * THREE.MathUtils.smoothstep(journey.harbor, 0.825, 0.979);
      camera.zoom = 1;
      // Give the short landscape layout its own camera composition. Three.js projects
      // the beacons through the same frustum, including during a flight to the surface.
      const frameWidth = host.clientWidth;
      const frameHeight = host.clientHeight;
      const sideBySide = frameHeight < 610 && frameWidth >= 480 && frameWidth >= frameHeight * 1.25;
      const tablet = frameWidth >= 768 && frameWidth <= 1120;
      camera.aspect = frameWidth / frameHeight;
      if (renderedSceneId === 'earth-orbit' && (sideBySide || tablet) && !margin.active) {
        const mix = 1 - THREE.MathUtils.smoothstep(flight, 0, 0.9);
        const panel = sideBySide
          ? Math.min(352, frameWidth * 0.48)
          : frameHeight >= frameWidth
            ? 0
            : frameWidth < 1024
              ? 300
              : 368;
        const zoom = sideBySide
          ? isNarrow
            ? 1.18
            : 0.81
          : Math.min(1, panel ? (frameWidth - panel - 36) / (frameHeight * 0.82) : 0.84);
        camera.zoom = THREE.MathUtils.lerp(1, zoom, mix);
        const offset = Math.min(panel / 2, Math.max(0, frameHeight * zoom * 0.4 + panel + 14 - frameWidth / 2));
        camera.setViewOffset(
          frameWidth,
          frameHeight,
          (sideBySide ? panel / 2 : offset) * mix,
          0,
          frameWidth,
          frameHeight,
        );
      } else if (camera.view?.enabled) camera.clearViewOffset();
      else camera.updateProjectionMatrix();
      lookAt.set(
        liveLook.x + narrowCabinOffset + smoothPointer.x * (isOrbitView ? 0 : isCabinView ? 0.18 : 0.25),
        liveLook.y +
          smoothPointer.y * (isOrbitView ? 0 : isCabinView ? 0.14 : 0.18) -
          (isNarrow && isCabinView ? 0.81 : 0),
        liveLook.z,
      );
      const activeFleet = renderedSceneId === 'comet-orbit' ? presentationRef.current.fleet : undefined;
      const near = activeFleet && presentationRef.current.closeUp ? 1 : 0;
      inspection = reduced ? near : THREE.MathUtils.damp(inspection, near, 5.5, dt);
      if (isOrbitView && cosmos) {
        const destination =
          renderedSceneId === 'atlas-orbit'
            ? 'universe'
            : (renderedSceneId.replace('-orbit', '') as 'earth' | 'comet' | 'blackhole' | 'saturn');
        cosmos.update(dt, tSec, destination, spaceMix, camera, activeFleet, inspection);
        const body = journey.body;
        if (body && destination === 'universe') {
          const k = THREE.MathUtils.smoothstep(journey.approach, 0, 0.85);
          const point = journey.atlasLandmark(cosmos.bodyAt(body));
          camera.position.lerp(point, k * (body === 'comet' ? 0.536 : body === 'blackhole' ? 0.787 : 0.676));
          lookAt.lerp(point, k);
          camera.fov = THREE.MathUtils.lerp(liveFov, 31, k);
          camera.updateProjectionMatrix();
        }
      }
      if (activeFleet && cosmos?.flight) {
        cosmos.bodyAt('comet').getWorldPosition(cometPosition);
        if (
          cosmos.flight.camera(
            cometPosition,
            activeFleet,
            camera.aspect,
            camera.fov,
            isNarrow,
            inspection,
            inspectionEye,
            inspectionLook,
          )
        ) {
          const rate = !following || reduced ? 1 : 1 - Math.exp(-5.8 * dt);
          followEye.lerp(inspectionEye, rate);
          followLook.lerp(inspectionLook, rate);
          const arrival = reduced ? 1 : camK;
          camera.position.lerp(followEye, arrival);
          lookAt.lerp(followLook, arrival);
        }
        following = true;
      } else {
        following = false;
      }
      if (!isCabinView) margin.project(camera, renderedSceneId);
      let bloomBoost = 0;
      if (showingMemoryHome && archive) {
        const mode = presentationRef.current.studyMode ?? 'about';
        if (mode !== lastStudyMode) {
          lastStudyMode = mode;
          if (!reduced && (mode === 'reading' || mode === 'catalog')) {
            archive.triggerRipple(1.4, -11.5, 0.65);
          }
        }
        const vertical = portraitHome(host.clientWidth, host.clientHeight);
        const home = mode === 'about' ? (presentationRef.current.homeJourney?.current ?? null) : null;
        const lampPulse = reduced ? 0 : consumeStudyLampPulse(dt);
        const uiRipple = reduced ? 0 : consumeStudySeaRipple();
        if (uiRipple > 0) {
          archive.triggerRipple(1.35 + Math.sin(tSec * 1.9) * 2.6, -10.2 - (tSec % 4.0) * 1.4, uiRipple);
        }
        const readingP = getStudyScroll();
        const peekTarget = mode === 'reading' && getStudyPeek() ? 1 : 0;
        studyPeekMix = reduced ? peekTarget : THREE.MathUtils.damp(studyPeekMix, peekTarget, 4.8, dt);

        if (mode === 'reading') {
          const rawSpeed = Math.abs(readingP - prevReadingP) / Math.max(0.016, dt);
          prevReadingP = readingP;
          studyScrollEnergy = reduced
            ? 0
            : THREE.MathUtils.damp(studyScrollEnergy, THREE.MathUtils.clamp(rawSpeed * 0.65, 0, 1), 6, dt);
        } else {
          prevReadingP = 0;
          studyScrollEnergy = reduced ? 0 : THREE.MathUtils.damp(studyScrollEnergy, 0, 6, dt);
        }

        const px = reduced ? 0 : smoothPointer.x;
        const py = reduced ? 0 : smoothPointer.y;

        if (mode === 'about') {
          const path = readCrossing();
          const cover = journey.openingBook;
          const returnToSea =
            (path?.to === 'hearth-ridge' && path.reverse && path.from === 'workshop-orbit') ||
            (!home && journey.lookingUp);
          const homecoming = journey.homecoming;
          const desired =
            homecoming !== undefined
              ? 0
              : returnToSea
                ? 1
                : home
                  ? reduced
                    ? home.stop.progress
                    : home.progress
                  : cover !== undefined
                    ? targetSceneId === 'hearth-ridge'
                      ? 0.15
                      : (homePosition ?? 0.15)
                    : 0;
          homePosition =
            reduced || homecoming !== undefined || homePosition === undefined
              ? desired
              : THREE.MathUtils.damp(homePosition, desired, 10, dt);
          const walkingOutside = returnToSea || cover !== undefined || !!home?.personal;
          camera.fov = roomAngle(homePosition, journey.harbor, camera.aspect, walkingOutside);
          camera.updateProjectionMatrix();
          memoryHomeCamera(homePosition, vertical, studyEye, studyLook, walkingOutside);
          // A pause on the swing has its own small, reversible arc.
          // Its day and the sun on the water still belong to the page.
          const rest = home?.personal && home.desk.seated ? 1 : 0;
          seated = reduced ? rest : seated + THREE.MathUtils.clamp(rest - seated, -0.481 * dt, 0.481 * dt);
          if (seated > 0) {
            const k =
              THREE.MathUtils.smootherstep(seated, 0, 1) *
              THREE.MathUtils.smoothstep(homePosition, 0.731, 0.792) *
              (1 - THREE.MathUtils.smootherstep(homePosition, 0.94, 0.998));
            const swing = reduced ? 0 : Math.sin(1.42 * tSec);
            studyEye.lerp(coverAt.set(swingPivot.x, 1.528 + 0.014 * swing * swing, swingPivot.z - 0.069 * swing), k);
            studyLook.lerp(
              coverAt.set(
                -0.79,
                2.013 + 0.064 * swing + 4.13 * THREE.MathUtils.smoothstep(homePosition, 0.871, 0.963),
                -31.487,
              ),
              k,
            );
          }
          const panel = journey.painting;
          const onWall = panel !== undefined && targetSceneId === 'hearth-ridge';
          const lookTarget = home?.desk.bearing?.current ?? (onWall ? 32 : journey.crossing ? bearing : 0);
          bearing = reduced || onWall ? lookTarget : THREE.MathUtils.damp(bearing, lookTarget, 7.4, dt);
          // Keep both outer rays within the return walls even on an
          // ultrawide display. The same dial travels further on a phone.
          const dx = studyLook.x - studyEye.x,
            dz = studyLook.z - studyEye.z;
          const yaw = Math.atan2(dx, -dz);
          const span = Math.atan((Math.tan(camera.fov * THREE.MathUtils.DEG2RAD * 0.5) * camera.aspect) / camera.zoom);
          const limit = Math.max(0.083, Math.PI * 0.482 - span);
          const centerYaw = Math.min(yaw, limit * 0.91);
          const roomTurn = Math.max(
            -limit - centerYaw,
            (vertical ? 1.436 : 1.08) * Math.min(0, bearing) * THREE.MathUtils.DEG2RAD,
          );
          const turn = (centerYaw - yaw + roomTurn) * (1 - THREE.MathUtils.smootherstep(homePosition, 0.006, 0.105));
          if (turn !== 0) {
            studyLook.x = studyEye.x + dx * Math.cos(turn) - dz * Math.sin(turn);
            studyLook.z = studyEye.z + dx * Math.sin(turn) + dz * Math.cos(turn);
          }
          // Keep the horizon level on the path. Only the swing moves.
          studyCameraInitialized = true;
          const chapter = home?.stop.name ?? 'arrival';
          if (targetSceneId === 'hearth-ridge' && host.dataset.homeStation !== chapter)
            host.dataset.homeStation = chapter;
          studyLampLevel = reduced ? 1 : THREE.MathUtils.damp(studyLampLevel, 1 + lampPulse * 0.25, 6, dt);
          bloomBoost = lampPulse * 0.22;
          archive.update(home, homePosition, tSec, {
            mode: 'about',
            lampScale: studyLampLevel,
            arrival: journey.harbor,
            boarding: journey.boarding,
            evening: journey.evening,
            sailing: journey.sailing,
            outside: returnToSea,
            homecoming,
            ascending: journey.ascending,
          });
          inspectionEye.set(studyEye.x + px * 0.26, studyEye.y + py * 0.13, studyEye.z);
          inspectionLook.set(studyLook.x + px * 0.4, studyLook.y + py * 0.2, studyLook.z);
          comingHome(journey.harbor, camera.aspect, inspectionEye, inspectionLook, px, py, homecoming);
          // The two departures can lie outside a phone camera's field of
          // view. Orbit the same sill between the platform and the sloop.
          const panTarget = (presentationRef.current.pierView ?? viewOfPier()) * margin.parallax;
          berth = reduced ? panTarget : THREE.MathUtils.damp(berth, panTarget, 6.27, dt);
          const sweep =
            THREE.MathUtils.smootherstep(journey.harbor, 0.338, 0.611) *
            (1 - THREE.MathUtils.smootherstep(journey.harbor, pierHeight, 0.738)) *
            berth;
          inspectionEye.x += sweep * 3.73;
          inspectionEye.z -= Math.abs(sweep) * 2.53;
          inspectionLook.x += sweep * (sweep < 0 ? 17.891 : 14.332) * (vertical ? 1 : 0.653);
          inspectionLook.z += Math.abs(sweep) * 4.535;
          inspectionLook.y -= Math.abs(sweep) * 1.493;
          const launch = archive.launch;
          if (launch && journey.sailing > 0) {
            const step = THREE.MathUtils.smootherstep(journey.sailing, 0, boatSeat);
            camera.near = THREE.MathUtils.lerp(camera.near, 0.047, step);
            camera.updateProjectionMatrix();
            boardingCamera(launch, tSec, inspectionEye, inspectionLook, journey.sailing);
          }
          if (launch && journey.ascending !== undefined) {
            const dock = THREE.MathUtils.smootherstep(journey.ascending, 0.76, 0.98);
            camera.near = THREE.MathUtils.lerp(0.04, camera.near, dock);
            camera.fov = THREE.MathUtils.lerp(54.7, camera.fov, dock);
            camera.updateProjectionMatrix();
            surfacingCamera(launch, tSec, inspectionEye, inspectionLook, journey.ascending, camera.aspect);
          }
          if (journey.boarding > 0) {
            const t = journey.boarding;
            approachStation(t, inspectionEye, inspectionLook);
            camera.near = THREE.MathUtils.lerp(camera.near, 0.06, t);
            camera.updateProjectionMatrix();
          }
          journey.roomLandmarks(
            archive.album,
            archive.voyager,
            cover === undefined ? archive.painting.view : archive.sketch.view,
            archive.launch,
          );
          if (homePosition < 0.37 || panel !== undefined) archive.painting.develop(renderer, panel ?? 0);
          const glance =
            THREE.MathUtils.clamp(bearing / 32, 0, 1) *
            (1 - THREE.MathUtils.smootherstep(homePosition, 0.006, 0.105)) *
            (1 - THREE.MathUtils.smoothstep(journey.harbor, 0, 0.171));
          if (glance > 0 || panel !== undefined) approachInk(inspectionEye, inspectionLook, glance, panel ?? 0, camera);
          if (journey.player > 0) {
            const t = journey.player;
            const approach = THREE.MathUtils.smootherstep(t, 0, 0.649);
            inspectionLook.lerp(coverAt.set(-7.52, 1.456, -1.196), THREE.MathUtils.smoothstep(t, 0, 0.487));
            inspectionEye.lerp(coverAt.set(-7.17, 2.413, -0.783), approach);
            inspectionEye.y += Math.sin(approach * Math.PI) * 0.711;
          }
          if (journey.shelf > 0) {
            const t = journey.shelf;
            const toward = THREE.MathUtils.smootherstep(t, 0, 0.574);
            inspectionLook.lerp(coverAt.set(-9.271, 3.031, 2.404), THREE.MathUtils.smoothstep(t, 0, 0.386));
            inspectionEye.lerp(coverAt.set(-8.732, 3.084, 2.571), toward);
            inspectionEye.y += Math.sin(toward * Math.PI) * 0.638;
          }
          archive.sketch.approach(cover ?? 0, inspectionEye, inspectionLook, camera);
        } else {
          const hover = getStudyHover();
          const targetBias = hover === null ? 0 : hover - 0.5;
          studyHoverBias = reduced ? 0 : THREE.MathUtils.damp(studyHoverBias, targetBias, 5.5, dt);
          const viewAspect = host.clientWidth / Math.max(1, host.clientHeight);
          if (mode === 'catalog') {
            studyCatalogCamera(isNarrow, studyHoverBias, inspectionEye, inspectionLook, viewAspect);
          } else {
            studyReadingCamera(readingP, isNarrow, inspectionEye, inspectionLook, studyPeekMix, viewAspect);
          }
          if (!studyCameraInitialized || reduced) {
            studyEye.copy(inspectionEye);
            studyLook.copy(inspectionLook);
            studyCameraInitialized = true;
          } else {
            studyEye.lerp(inspectionEye, 1 - Math.exp(-5.5 * dt));
            studyLook.lerp(inspectionLook, 1 - Math.exp(-5.5 * dt));
          }
          const bookState = getStudyBook();
          const hoveredHs = mode === 'reading' ? getStudyHoveredHotspot() : null;
          const baseLamp =
            mode === 'reading'
              ? (getStudyTone() === 'ink' ? 0.3 : 1.18) + (hoveredHs === 'lamp' ? 0.18 : 0)
              : 0.96 + (hover !== null ? 0.18 : 0);
          const targetLift = mode === 'catalog' && hover !== null ? 1 : 0;
          studyBookLift = reduced ? targetLift : THREE.MathUtils.damp(studyBookLift, targetLift, 6, dt);
          const targetCoverOpen = mode === 'reading' ? 1 : hover !== null ? 0.42 : 0.06;
          studyCoverOpen = reduced ? targetCoverOpen : THREE.MathUtils.damp(studyCoverOpen, targetCoverOpen, 6.2, dt);
          const targetPage = bookState?.pageIndex ?? 0;
          studyPagePos = reduced ? targetPage : THREE.MathUtils.damp(studyPagePos, targetPage, 8.2, dt);
          const targetCorner =
            hoveredHs === 'book-next' || hoveredHs === 'book-prev' ? 0.92 : (bookState?.cornerPeek ?? 0);
          studyCornerPeek = reduced ? targetCorner : THREE.MathUtils.damp(studyCornerPeek, targetCorner, 9, dt);
          studyLampLevel = reduced
            ? baseLamp
            : THREE.MathUtils.damp(studyLampLevel, baseLamp + lampPulse * 0.28, 6.2, dt);
          bloomBoost =
            lampPulse * 0.18 +
            (mode === 'reading' && getStudyTone() === 'warm' ? 0.08 : 0) +
            (hoveredHs === 'lamp' ? 0.05 : 0);
          delete host.dataset.homeStation;
          archive.update(null, mode === 'reading' ? readingP : 0.04, tSec, {
            mode,
            lampScale: studyLampLevel,
            hoverLift: studyBookLift,
            readDepth: mode === 'reading' ? Math.max(readingP, studyPeekMix * 0.85) : 0,
            scrollEnergy: studyScrollEnergy,
            studyBook: bookState,
            coverOpen: studyCoverOpen,
            pageIndex: studyPagePos,
            cornerPeek: studyCornerPeek,
          });
          const eyePx = (mode === 'catalog' ? 0.34 : 0.22) + studyPeekMix * 0.14;
          const eyePy = (mode === 'catalog' ? 0.16 : 0.11) + studyPeekMix * 0.08;
          const lookPx = (mode === 'catalog' ? 0.52 : 0.44) + studyPeekMix * 0.28;
          const lookPy = (mode === 'catalog' ? 0.24 : 0.22) + studyPeekMix * 0.14;
          inspectionEye.set(studyEye.x + px * eyePx, studyEye.y + py * eyePy, studyEye.z);
          inspectionLook.set(studyLook.x + px * lookPx, studyLook.y + py * lookPy, studyLook.z);
        }

        const mix = reduced || targetSceneId !== renderedSceneId ? 1 : camK;
        camera.position.lerp(inspectionEye, mix);
        lookAt.lerp(inspectionLook, mix);
        camera.lookAt(lookAt);
        // Choose the real pier track before framing the house beside the text.
        // The narrower page margin must never switch the path to the phone track.
        margin.project(camera, journey.sailing > 0 ? targetSceneId : renderedSceneId);
        camera.updateMatrixWorld();
        if (journey.harbor > 0) {
          const port = portVisible(journey.harbor);
          const finishReturn = journey.finishReturn;
          projectArrival({
            stage: port ? 'port' : journey.harbor <= 0.52 ? 'inside' : 'descent',
            walk: 1,
            finishReturn,
            marks:
              port && !finishReturn
                ? arrivalMarks.map(([id, at]) => {
                    const launch = id === 'bay' && archive?.launch;
                    if (launch) {
                      launch.updateWorldMatrix(true, false);
                      hsProj.set(-2.39, 0.31, 0).applyMatrix4(launch.matrixWorld).project(camera);
                      const stern = hsProj.x;
                      hsProj.set(2.39, 0.63, 0).applyMatrix4(launch.matrixWorld).project(camera);
                      const width = Math.abs(hsProj.x - stern) / 2;
                      hsProj.set(0, 0.43, 0).applyMatrix4(launch.matrixWorld).project(camera);
                      return {
                        id,
                        x: (1 + hsProj.x) / 2,
                        y: (1 - hsProj.y) / 2,
                        width,
                        visible: Math.abs(hsProj.z) < 1,
                      };
                    }
                    hsProj.copy(at).project(camera);
                    return { id, x: (hsProj.x + 1) / 2, y: (1 - hsProj.y) / 2, visible: Math.abs(hsProj.z) < 1 };
                  })
                : [],
          });
        }
        if (home && homePosition !== undefined) {
          if (home.personal || home.entries.length) archive.composeBook(camera, homePosition, vertical, px, py, mix);
          const atDesk = home.personal && homePosition > 0.104 && homePosition < 0.381;
          projectDesk('sketchbook', archive.album, atDesk);
          projectDesk(
            'painting',
            archive.painting.art,
            home.personal && homePosition < 0.041 && bearing > -3 && !journey.crossing,
          );
          projectDesk(
            'player',
            archive.player,
            home.personal && homePosition < 0.046 && bearing < -21 && !journey.crossing,
          );
          projectDesk(
            'shelf',
            archive.shelf,
            home.personal && homePosition < 0.046 && bearing < -22 && !journey.crossing,
          );
          projectDesk(
            'foldout',
            archive.illustration,
            home.personal && home.entries.length > 0 && homePosition > 0.437 && homePosition < 0.697,
          );

          const inReach = home.personal && !!home.desk.gallery?.print && homePosition > 0.374 && homePosition < 0.689;
          projectDesk(
            'notebook',
            inReach ? archive.photo : archive.monitor,
            inReach || (atDesk && homePosition < 0.297),
          );
          if (home.personal && homePosition > 0.905)
            archive.projectSky(home.sky, camera, host.clientWidth, host.clientHeight, renderer.getPixelRatio());
        }

        if (!reduced) {
          raycaster.setFromCamera(smoothPointer, camera);
          const hitSea = raycaster.ray.intersectPlane(coastalWaterPlane, hitPoint) !== null;
          archive.setPointer(hitPoint.x, hitPoint.z, hitSea && hitPoint.z < -4.2 && Math.abs(hitPoint.x) < 42);
        } else {
          archive.setPointer(0, -12, false);
        }

        if (mode === 'reading' && !isNarrow && host.clientWidth >= 1024 && studyPeekMix < 0.35) {
          const w = host.clientWidth;
          const h = host.clientHeight;
          const hoveredHs = getStudyHoveredHotspot();
          archive.hotspotAnchors(hsLamp, hsBookPrev, hsBookNext, hsSea);
          const projectHs = (
            id: StudyHotspotProjection['id'],
            worldPt: THREE.Vector3,
            minXRatio: number,
          ): StudyHotspotProjection => {
            hsProj.copy(worldPt).project(camera);
            const sx = (hsProj.x * 0.5 + 0.5) * w;
            const sy = (-hsProj.y * 0.5 + 0.5) * h;
            const visible = hsProj.z < 1 && sx > w * minXRatio && sx < w - 18 && sy > 76 && sy < h - 42;
            return { id, x: sx, y: sy, visible, hovered: hoveredHs === id };
          };
          publishStudyHotspots([
            projectHs('lamp', hsLamp, 0.68),
            projectHs('book-prev', hsBookPrev, 0.67),
            projectHs('book-next', hsBookNext, 0.7),
            projectHs('sea', hsSea, 0.68),
          ]);
        } else {
          publishStudyHotspots([]);
        }
      } else {
        publishStudyHotspots([]);
        camera.lookAt(lookAt);
        camera.updateMatrixWorld();
      }

      sky.domeMesh.position.copy(camera.position);

      const pointAt = presentationRef.current.pointAtShuttle?.current;
      if (activeFleet && pointAt) cosmos?.flight?.project(camera, host.clientWidth, host.clientHeight, pointAt);

      if (isCabinView && cabin && !showingMemoryHome) cabin.update(tSec, activeSeason);

      if (isOrbitView && cosmos) {
        const currentCosmos = cosmos;
        const cosmosMatrix = currentCosmos.group.matrixWorld;
        const w = host.clientWidth;
        const h = host.clientHeight;
        const projs: LandmarkProjection[] = LANDMARK_SPECS.map((spec) => {
          tmpWorld.copy(currentCosmos.anchorFor(spec.key)).applyMatrix4(cosmosMatrix);
          tmpProj.copy(tmpWorld).project(camera);
          const x = (tmpProj.x * 0.5 + 0.5) * w;
          const y = (-tmpProj.y * 0.5 + 0.5) * h;
          tmpProj.copy(currentCosmos.anchorFor(spec.key, true)).applyMatrix4(cosmosMatrix).project(camera);
          return {
            key: spec.key,
            x,
            y,
            bodyX: (tmpProj.x * 0.5 + 0.5) * w,
            bodyY: (-tmpProj.y * 0.5 + 0.5) * h,
            occluded: false,
          };
        });
        publishLandmarkProjections(projs);
        if (renderedSceneId === 'earth-orbit') {
          publishEarthPlaceProjections(currentCosmos.earth.projectPlaces(camera, w, h));
        } else {
          publishEarthPlaceProjections([]);
        }
      } else {
        publishEarthPlaceProjections([]);
      }

      if (showingMemoryHome && bloomPass) {
        const readingMode = presentationRef.current.studyMode === 'reading';
        bloomPass.strength = (readingMode ? 0.26 + studyPeekMix * 0.14 : 0.36) + bloomBoost;
      }
      if (
        journey.crossing &&
        journey.draw(tSec, dt, smoothPointer.x, smoothPointer.y, reduced, isCabinView, cosmos?.earth.surface)
      )
        return;
      renderer.shadowMap.enabled = isCabinView;
      if (showingMemoryHome && composer && bloomPass) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!pausedRef.current) {
        if (pendingResize) onResize();
        if (!rafId) {
          prevNow = performance.now();
          budget.resume();
          rafId = requestAnimationFrame(animate);
        }
      }
    };
    const lose = (event: Event) => {
      event.preventDefault();
      lost = true;
      document.documentElement.classList.add('no-gpu');
    };
    const regain = () => {
      lost = false;
      document.documentElement.classList.remove('no-gpu');
      onVisibilityChange();
    };
    renderer.domElement.addEventListener('webglcontextlost', lose);
    renderer.domElement.addEventListener('webglcontextrestored', regain);
    resumeRef.current = onVisibilityChange;
    document.addEventListener('visibilitychange', onVisibilityChange);

    if (!document.hidden) {
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      publishEarthPlaceProjections([]);
      publishStudyHotspots([]);
      if (rafId) cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('webglcontextlost', lose);
      renderer.domElement.removeEventListener('webglcontextrestored', regain);
      if (lost) document.documentElement.classList.remove('no-gpu');
      unsubscribeStage();
      stopFollowing();
      sizeObserver.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('blur', cancelDrag);
      window.removeEventListener('pointercancel', cancelDrag);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);

      sky.dispose();
      cosmos?.dispose();
      journey.dispose();
      cabin?.dispose();
      archive?.dispose();

      envRT?.dispose();
      for (const pass of composer?.passes ?? []) pass.dispose();
      composer?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className={`everme-world-stage everme-horizon-world ${className}`.trim()}
      data-season={season}
      aria-hidden="true"
    />
  );
}
