import { scrubTo, walkTo } from './landscapeWalk';
import type { WorldId } from '@everme/api-types';
import {
  LANDMARK_SPECS,
  ROAMABLE_SCENES,
  type EvermeLandmarkKey,
  type EvermeRealmMode,
  type EvermeSceneId,
} from '@/lib/evermeWorld';
import type { Theme } from '@/lib/theme';
import type { StudyRoomMode } from '@/lib/evermeEnvironments/memoryHome';

export type LandmarkKey = EvermeLandmarkKey;

export interface LandmarkProjection {
  key: EvermeLandmarkKey;
  x: number;
  y: number;
  occluded: boolean;
  bodyX?: number;
  bodyY?: number;
}

type Listener = () => void;
type ProjectionListener = (projections: readonly LandmarkProjection[]) => void;

let focusKey: EvermeLandmarkKey | null = null;
let routeScene: EvermeSceneId = 'orbital-cosmos';
let departureBody: WorldId | undefined;
export const getDepartureBody = () => departureBody;
let departureLens: StudyRoomMode | null = null;
export const getDepartureLens = () => departureLens;
let realmMode: EvermeRealmMode = 'auto';
let previewScene: EvermeSceneId | null = null;
let diving = false;
let homeMountedCount = 0;
let liveAltitudeKm = 420;

let landmarkProjections: readonly LandmarkProjection[] = [];

const listeners = new Set<Listener>();
const projectionListeners = new Set<ProjectionListener>();

function emit() {
  for (const fn of listeners) fn();
}

export function getStageFocus(): EvermeLandmarkKey | null {
  return focusKey;
}

export function getIsDiving(): boolean {
  return diving;
}

export function getRouteScene(): EvermeSceneId {
  return routeScene;
}

export function getRealmMode(): EvermeRealmMode {
  return realmMode;
}

export function getPreviewScene(): EvermeSceneId | null {
  return previewScene;
}

export function getEffectiveScene(): EvermeSceneId {
  if (previewScene) return previewScene;
  return realmMode === 'auto' ? routeScene : realmMode;
}

export function getLiveAltitudeKm(): number {
  return liveAltitudeKm;
}

export function reportLiveAltitudeKm(km: number) {
  liveAltitudeKm = km;
}

export function markEvermeHomeMounted(): () => void {
  homeMountedCount += 1;
  return () => {
    homeMountedCount = Math.max(0, homeMountedCount - 1);
  };
}

export function isEvermeHomeActive(): boolean {
  return homeMountedCount > 0;
}

export function triggerSeasonPulse(_from: Theme, _to: Theme) {
  // 季节调色盘已由 EvermeHorizonWorld 自动侦测并平滑插值，此处保留给 ThemeSwitchDot 钩子同步
}

export function setStageFocus(next: EvermeLandmarkKey | null) {
  if (focusKey === next) return;
  focusKey = next;
  emit();
}

export function setRouteScene(
  next: EvermeSceneId,
  fromBody?: WorldId,
  lens: StudyRoomMode | null = null,
  pier?: number,
) {
  const changed = routeScene !== next || realmMode !== 'auto' || previewScene !== null || diving;
  routeScene = next;
  realmMode = 'auto';
  previewScene = null;
  diving = false;
  if (changed) {
    departureBody = fromBody;
    departureLens = lens;
    // The pier lives half way down the opening flight. A train or boat
    // returning to it is already at sea level. Publish both coordinates
    // before either observer can start a second flight from space.
    if (pier !== undefined && next === 'orbital-cosmos') {
      walkTo(next, 1);
      scrubTo(next, 'hearth-ridge', false, pier);
    }
    emit();
    departureBody = undefined;
    departureLens = null;
  }
}

export function setRealmMode(next: EvermeRealmMode, _origin?: { x: number; y: number }) {
  if (realmMode === next && previewScene === null) return;
  realmMode = next;
  previewScene = null;
  emit();
}

export function stepWorldScene(_origin?: { x: number; y: number }) {
  const current = getEffectiveScene();
  const idx = ROAMABLE_SCENES.indexOf(current);
  const next = ROAMABLE_SCENES[(idx + 1) % ROAMABLE_SCENES.length] ?? 'orbital-cosmos';
  realmMode = next;
  previewScene = null;
  emit();
}

export function setPreviewScene(next: EvermeSceneId | null, _origin?: { x: number; y: number }) {
  if (previewScene === next) return;
  previewScene = next;
  emit();
}

export function startStageDive(key: EvermeLandmarkKey, targetScene?: EvermeSceneId) {
  focusKey = key;
  diving = true;
  if (targetScene) {
    routeScene = targetScene;
    realmMode = 'auto';
    previewScene = null;
  }
  emit();
}

export function clearStageDive() {
  if (!diving) return;
  diving = false;
  emit();
}

export function getLandmarkScreenPos(key: EvermeLandmarkKey): { x: number; y: number; vx: number; vy: number } {
  const found = landmarkProjections.find((p) => p.key === key);
  if (found) return { x: found.x, y: found.y, vx: 0, vy: 0 };
  const spec = LANDMARK_SPECS.find((s) => s.key === key);
  const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const h = typeof window !== 'undefined' ? window.innerHeight : 900;
  return {
    x: ((spec?.fallbackX ?? 55) / 100) * w,
    y: ((spec?.fallbackY ?? 45) / 100) * h,
    vx: 0,
    vy: 0,
  };
}

export function publishLandmarkProjections(next: readonly LandmarkProjection[]) {
  landmarkProjections = next;
  for (const fn of projectionListeners) fn(next);
}

export function subscribeLandmarkProjections(fn: ProjectionListener): () => void {
  projectionListeners.add(fn);
  if (landmarkProjections.length > 0) fn(landmarkProjections);
  return () => {
    projectionListeners.delete(fn);
  };
}

export function subscribeEvermeStage(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function isLandmarkKey(key: string | null | undefined): key is EvermeLandmarkKey {
  return key === 'notes' || key === 'moments' || key === 'works' || key === 'setup' || key === 'about';
}

export interface StudyBookSpread {
  title: string;
  subtitle?: string;
  meta?: string;
  body?: string;
  pageLabel?: string;
}

export interface StudyBookState {
  mode: 'catalog' | 'reading';
  author: string;
  coverTitle: string;
  coverDate: string;
  spreads: readonly StudyBookSpread[];
  pageIndex: number;
  cornerPeek: number;
}

export type StudyHotspotId = 'lamp' | 'book-prev' | 'book-next' | 'sea';

export interface StudyHotspotProjection {
  id: StudyHotspotId;
  x: number;
  y: number;
  visible: boolean;
  hovered: boolean;
}

export type StudyStageCommand =
  | { type: 'toggle-tone' }
  | { type: 'step-page'; delta: -1 | 1 }
  | { type: 'toggle-peek' };

type StudyHotspotListener = (items: readonly StudyHotspotProjection[]) => void;
type StudyCommandListener = (cmd: StudyStageCommand) => void;

// High-frequency reading/study telemetry read directly by EvermeHorizonWorld's RAF loop (no React re-renders).
let studyScroll = 0;
let studyHover: number | null = null;
let studyTone: 'warm' | 'ink' = 'ink';
let studyLampPulse = 0;
let studyPeek = false;
let studyRippleStrength = 0;
let studyBook: StudyBookState | null = null;
let studyHoveredHotspot: StudyHotspotId | null = null;

const studyHotspotListeners = new Set<StudyHotspotListener>();
const studyCommandListeners = new Set<StudyCommandListener>();

export function setStudyBook(next: StudyBookState | null) {
  studyBook = next;
}

export function getStudyBook(): StudyBookState | null {
  return studyBook;
}

export function setStudyBookProgress(pageIndex: number) {
  if (!studyBook) return;
  studyBook.pageIndex = Math.max(0, Number.isFinite(pageIndex) ? pageIndex : 0);
}

export function setStudyBookCornerPeek(peek: number) {
  if (!studyBook) return;
  studyBook.cornerPeek = Math.min(1, Math.max(0, Number.isFinite(peek) ? peek : 0));
}

export function setStudyHoveredHotspot(id: StudyHotspotId | null) {
  studyHoveredHotspot = id;
}

export function getStudyHoveredHotspot(): StudyHotspotId | null {
  return studyHoveredHotspot;
}

export function publishStudyHotspots(items: readonly StudyHotspotProjection[]) {
  for (const fn of studyHotspotListeners) fn(items);
}

export function subscribeStudyHotspots(fn: StudyHotspotListener): () => void {
  studyHotspotListeners.add(fn);
  return () => {
    studyHotspotListeners.delete(fn);
  };
}

export function dispatchStudyCommand(cmd: StudyStageCommand) {
  for (const fn of studyCommandListeners) fn(cmd);
}

export function subscribeStudyCommands(fn: StudyCommandListener): () => void {
  studyCommandListeners.add(fn);
  return () => {
    studyCommandListeners.delete(fn);
  };
}

export function setStudyScroll(progress: number) {
  studyScroll = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
}

export function getStudyScroll(): number {
  return studyScroll;
}

export function setStudyHover(yNorm: number | null) {
  studyHover = yNorm === null ? null : Math.min(1, Math.max(0, yNorm));
}

export function getStudyHover(): number | null {
  return studyHover;
}

export function setStudyTone(tone: 'warm' | 'ink') {
  studyTone = tone;
}

export function getStudyTone(): 'warm' | 'ink' {
  return studyTone;
}

export function setStudyPeek(active: boolean) {
  studyPeek = active;
}

export function getStudyPeek(): boolean {
  return studyPeek;
}

export function triggerStudySeaRipple(strength = 0.7) {
  studyRippleStrength = Math.max(studyRippleStrength, Math.min(1.5, Math.max(0, strength)));
}

export function consumeStudySeaRipple(): number {
  const s = studyRippleStrength;
  studyRippleStrength = 0;
  return s;
}

export function pulseStudyLamp(strength = 0.35) {
  studyLampPulse = Math.max(studyLampPulse, Math.min(0.8, strength));
}

export function consumeStudyLampPulse(dt: number): number {
  if (studyLampPulse <= 0.001) {
    studyLampPulse = 0;
    return 0;
  }
  const current = studyLampPulse;
  studyLampPulse = Math.max(0, studyLampPulse - dt * 0.95);
  return current;
}

export interface EarthPlaceProjection {
  id: 'home' | 'prairie' | 'valley' | 'alpine' | 'coast';
  x: number;
  y: number;
  visible: boolean;
  facing: number;
  lat: number;
  lon: number;
}

type EarthProjectionListener = (items: readonly EarthPlaceProjection[]) => void;

const earthProjectionListeners = new Set<EarthProjectionListener>();
let latestEarthProjections: readonly EarthPlaceProjection[] = [];
let earthOrbitHover: EarthPlaceProjection['id'] | null = null;
let earthOrbitFocus: EarthPlaceProjection['id'] | null = null;
let earthOrbitFlyTarget: EarthPlaceProjection['id'] | null = null;
let earthOrbitZoomDelta = 0;
let earthOrbitResetRequested = false;
let earthHomeCoords: { lat: number; lon: number } | null = null;

export function requestEarthOrbitReset() {
  earthOrbitResetRequested = true;
}

export function consumeEarthOrbitReset(): boolean {
  const requested = earthOrbitResetRequested;
  earthOrbitResetRequested = false;
  return requested;
}

export function setEarthHomeCoords(coords: { lat: number; lon: number } | null) {
  earthHomeCoords = coords;
}

export function getEarthHomeCoords(): { lat: number; lon: number } | null {
  return earthHomeCoords;
}

export function publishEarthPlaceProjections(items: readonly EarthPlaceProjection[]) {
  latestEarthProjections = items;
  for (const fn of earthProjectionListeners) fn(items);
}

export function subscribeEarthPlaceProjections(fn: EarthProjectionListener): () => void {
  earthProjectionListeners.add(fn);
  if (latestEarthProjections.length > 0) fn(latestEarthProjections);
  return () => {
    earthProjectionListeners.delete(fn);
  };
}

export function setEarthOrbitHover(id: EarthPlaceProjection['id'] | null) {
  earthOrbitHover = id;
}

export function getEarthOrbitHover(): EarthPlaceProjection['id'] | null {
  return earthOrbitHover;
}

export function setEarthOrbitFocus(id: EarthPlaceProjection['id'] | null) {
  earthOrbitFocus = id;
}

export function getEarthOrbitFocus(): EarthPlaceProjection['id'] | null {
  return earthOrbitFocus;
}

export function requestEarthOrbitFlyTo(id: EarthPlaceProjection['id']) {
  earthOrbitFlyTarget = id;
}

export function consumeEarthOrbitFlyTo(): EarthPlaceProjection['id'] | null {
  const next = earthOrbitFlyTarget;
  earthOrbitFlyTarget = null;
  return next;
}

export function addEarthOrbitZoom(delta: number) {
  earthOrbitZoomDelta = Math.max(-4, Math.min(4, earthOrbitZoomDelta + delta));
}

export function consumeEarthOrbitZoomDelta(): number {
  const d = earthOrbitZoomDelta;
  earthOrbitZoomDelta = 0;
  return d;
}
