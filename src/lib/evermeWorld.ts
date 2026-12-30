import { isLook, looks, mapLooks, lookLabel, type LookId } from '@/scenes/catalog';
import { worldScene } from './worlds';
import type { Theme } from './theme';

/** Shared scene geometry and local climate presets.
 * Celestial destinations and content ownership live in worlds.ts.
 * Seasons describe individual places on Earth, never a global celestial theme.
 */

export type EvermeSeason = 'autumn' | 'summer' | 'winter' | 'spring';

export type EvermeSceneId =
  | LookId
  | 'earth-orbit'
  | 'comet-orbit'
  | 'archive-orbit'
  | 'workshop-orbit'
  | 'blackhole-orbit'
  | 'saturn-orbit'
  | 'orbital-cosmos'
  | 'atlas-orbit'
  | 'alpine-peaks'
  | 'cascade-falls'
  | 'prairie-aurora'
  | 'tidal-inlet'
  | 'mirror-bay'
  | 'hearth-ridge'
  | 'zenith-calm';

export type EvermeRealmMode = 'auto' | EvermeSceneId;

export type EvermeLandmarkKey = 'notes' | 'moments' | 'works' | 'setup' | 'about';

export const EARTH_RADIUS = 10;

export const ROAMABLE_SCENES: readonly EvermeSceneId[] = [
  'orbital-cosmos',
  'alpine-peaks',
  'cascade-falls',
  'prairie-aurora',
  'mirror-bay',
  'hearth-ridge',
] as const;

export function isSpaceScene(scene: EvermeSceneId): boolean {
  if (isLook(scene)) return ['saturn', 'comet', 'blackhole'].includes(looks[scene].place);
  return scene === 'orbital-cosmos' || scene.endsWith('-orbit');
}

export interface SceneMeta {
  id: EvermeSceneId;
  code: string;
  name: string;
  zh: string;
  zhHant: string;
  en: string;
  ja: string;
  ko: string;
  coord: string;
  altitude: string;
  altitudeKm: number;
  poetic: string;
}

export const SCENE_METAS: Record<EvermeSceneId, SceneMeta> = {
  ...mapLooks<SceneMeta>((id, spec) => ({
    id,
    name: spec.title,
    zh: spec.title,
    zhHant: lookLabel(id, 'zh-TW', 'title'),
    en: lookLabel(id, 'en', 'title'),
    ja: lookLabel(id, 'ja', 'title'),
    ko: lookLabel(id, 'ko', 'title'),
    code: '',
    coord: '',
    altitude: '',
    altitudeKm: 0,
    poetic: '',
  })),
  'earth-orbit': {
    id: 'earth-orbit',
    code: '',
    name: '地球',
    zh: '地球',
    zhHant: '地球',
    en: 'Earth',
    ja: '地球',
    ko: 'Earth',
    coord: '',
    altitude: '',
    altitudeKm: 420,
    poetic: '',
  },
  'archive-orbit': {
    id: 'archive-orbit',
    code: '',
    name: '引力回声',
    zh: '引力回声',
    zhHant: '引力回聲',
    en: 'Gravity’s echo',
    ja: '重力のこだま',
    ko: '중력의 메아리',
    coord: '',
    altitude: '',
    altitudeKm: 420,
    poetic: '',
  },
  'workshop-orbit': {
    id: 'workshop-orbit',
    code: '',
    name: '造物的轨迹',
    zh: '造物的轨迹',
    zhHant: '造物的軌跡',
    en: 'In the making',
    ja: 'ものづくりの軌跡',
    ko: '창작의 궤적',
    coord: '',
    altitude: '',
    altitudeKm: 420,
    poetic: '',
  },
  'comet-orbit': {
    id: 'comet-orbit',
    code: '',
    name: '彗星',
    zh: '彗星',
    zhHant: '彗星',
    en: 'Comet',
    ja: '彗星',
    ko: 'Comet',
    coord: '',
    altitude: '',
    altitudeKm: 420,
    poetic: '',
  },
  'blackhole-orbit': {
    id: 'blackhole-orbit',
    code: '',
    name: '黑洞',
    zh: '黑洞',
    zhHant: '黑洞',
    en: 'Black hole',
    ja: '黑洞',
    ko: 'Black hole',
    coord: '',
    altitude: '',
    altitudeKm: 420,
    poetic: '',
  },
  'saturn-orbit': {
    id: 'saturn-orbit',
    code: '',
    name: '星环',
    zh: '星环',
    zhHant: '星環',
    en: 'Star ring',
    ja: '星の環',
    ko: '별의 고리',
    coord: '',
    altitude: '',
    altitudeKm: 420,
    poetic: '',
  },
  'orbital-cosmos': {
    id: 'orbital-cosmos',
    code: '',
    name: '双星',
    zh: '双星',
    zhHant: '雙星',
    en: 'Two stars',
    ja: '二つの星',
    ko: '두 별',
    coord: '',
    altitude: '',
    altitudeKm: 420,
    poetic: '',
  },
  'atlas-orbit': {
    id: 'atlas-orbit',
    code: '00',
    name: '全景星图',
    zh: '天体星轨',
    zhHant: '天體星軌',
    en: 'Celestial Orbit',
    ja: '天体軌道',
    ko: '천체 궤도',
    coord: 'ORBIT · SPACE',
    altitude: 'ALT 420 KM',
    altitudeKm: 420,
    poetic: '位于星球之外的深空轨道，凝望随四季更迭的宇宙天体，经由五条星轨潜入地球内部。',
  },
  'alpine-peaks': {
    id: 'alpine-peaks',
    code: '01',
    name: '极光冰湖',
    zh: '极光冰湖',
    zhHant: '極光冰湖',
    en: 'Aurora on ice',
    ja: '氷上の極光',
    ko: '얼음 위 오로라',
    coord: '34.6°N · 3.8KM',
    altitude: 'ALT 3.8 KM',
    altitudeKm: 3.8,
    poetic: '松林退到身后，冰层下的裂纹映着天上的极光。',
  },
  'cascade-falls': {
    id: 'cascade-falls',
    code: '02',
    name: '春溪初晴',
    zh: '春溪初晴',
    zhHant: '春溪初晴',
    en: 'Springwater',
    ja: '春のせせらぎ',
    ko: '봄날의 계곡',
    coord: '28.2°N · 1.2KM',
    altitude: 'ALT 1.2 KM',
    altitudeKm: 1.2,
    poetic: '春雨初歇，沿着溪面看一瓣花停在回流里。',
  },
  'prairie-aurora': {
    id: 'prairie-aurora',
    code: '03',
    name: '风吹草原',
    zh: '风吹草原',
    zhHant: '風吹草原',
    en: 'Wind Prairie',
    ja: '風そよぐ草原',
    ko: '바람 초원',
    coord: '43.8°N · 0.6KM',
    altitude: 'ALT 0.6 KM',
    altitudeKm: 0.6,
    poetic: '白蝶从草丛里飞起，风沿着山坡，把视线带进云里。',
  },
  'tidal-inlet': {
    id: 'tidal-inlet',
    name: '回声湾',
    zh: '回声湾',
    zhHant: '回聲灣',
    ja: 'こだまの入り江',
    en: 'Echo Cove',
    ko: '메아리 만',
    code: '',
    coord: '',
    altitude: '',
    altitudeKm: 0,
    poetic: '',
  },
  'mirror-bay': {
    id: 'mirror-bay',
    code: '04',
    name: '海岬秋暮',
    zh: '海岬秋暮',
    zhHant: '海岬秋暮',
    en: 'Autumn Headland',
    ja: '秋の岬',
    ko: '가을 곶',
    coord: '18.4°S · 0.2KM',
    altitude: 'ALT 0.2 KM',
    altitudeKm: 0.2,
    poetic: '逆光的芒草沿着海岬起伏。一艘帆船驶过，晚霞在波光中散开。',
  },
  'hearth-ridge': {
    id: 'hearth-ridge',
    code: '05',
    name: '海边书房',
    zh: '海边书房',
    zhHant: '海邊書房',
    en: 'Seaside Study',
    ja: '海辺の書斎',
    ko: '바닷가 서재',
    coord: '24.2°N · HOME',
    altitude: 'ALT 0.05 KM',
    altitudeKm: 0.05,
    poetic: '窗外的海暗下来，台灯照着摊开的书。',
  },
  'zenith-calm': {
    id: 'zenith-calm',
    code: '06',
    name: '静夜高空',
    zh: '静夜高空',
    zhHant: '靜夜高空',
    en: 'Quiet Zenith',
    ja: '静寂の高空',
    ko: '고요한 상공',
    coord: 'ZENITH · 680KM',
    altitude: 'ALT 680 KM',
    altitudeKm: 680,
    poetic: '拉升至平静克制的高空天幕，只留远处一线柔光，安静陪伴长文阅读与交互模型。',
  },
};

export interface LandmarkSpec {
  key: EvermeLandmarkKey;
  code: string;
  to: string;
  scene: EvermeSceneId;
  orbitRadius: number;
  orbitAngle: number;
  orbitTilt: number;
  coord: string;
  altitude: string;
  fallbackX: number;
  fallbackY: number;
}

export const LANDMARK_SPECS: readonly LandmarkSpec[] = [
  {
    key: 'notes',
    code: '01',
    to: '/blog',
    scene: 'alpine-peaks',
    orbitRadius: 7.4,
    orbitAngle: 2.35,
    orbitTilt: 0.34,
    coord: '34.6°N · 雪径微光',
    altitude: 'ALT 3.8 KM',
    fallbackX: 46,
    fallbackY: 28,
  },
  {
    key: 'moments',
    code: '02',
    to: '/thinking',
    scene: 'cascade-falls',
    orbitRadius: 8.8,
    orbitAngle: 0.42,
    orbitTilt: 0.18,
    coord: '28.2°N · 春溪初晴',
    altitude: 'ALT 1.2 KM',
    fallbackX: 74,
    fallbackY: 38,
  },
  {
    key: 'works',
    code: '03',
    to: '/products',
    scene: 'prairie-aurora',
    orbitRadius: 10.1,
    orbitAngle: -0.58,
    orbitTilt: -0.26,
    coord: '43.8°N · 风吹草原',
    altitude: 'ALT 0.6 KM',
    fallbackX: 66,
    fallbackY: 64,
  },
  {
    key: 'setup',
    code: '04',
    to: '/library',
    scene: 'mirror-bay',
    orbitRadius: 8.3,
    orbitAngle: -2.05,
    orbitTilt: 0.28,
    coord: '18.4°S · 海岬秋暮',
    altitude: 'ALT 0.2 KM',
    fallbackX: 43,
    fallbackY: 66,
  },
  {
    key: 'about',
    code: '05',
    to: '/about',
    scene: 'hearth-ridge',
    orbitRadius: 6.4,
    orbitAngle: 0.92,
    orbitTilt: -0.32,
    coord: '24.2°N · 海边书房',
    altitude: 'ALT 0.05 KM',
    fallbackX: 62,
    fallbackY: 31,
  },
] as const;

export function sceneNameIn(scene: EvermeSceneId, locale: string): string {
  const m = SCENE_METAS[scene];
  if (locale.startsWith('zh-TW') || locale.startsWith('zh-HK') || locale === 'zh-Hant') return m.zhHant;
  if (locale.startsWith('ja')) return m.ja;
  if (locale.startsWith('ko')) return m.ko;
  if (locale.startsWith('en')) return m.en;
  return m.zh;
}

export function autoModeLabelIn(locale: string): string {
  if (locale.startsWith('zh-TW') || locale.startsWith('zh-HK') || locale === 'zh-Hant') return '隨境演變';
  if (locale.startsWith('ja')) return '自動変化';
  if (locale.startsWith('ko')) return '자동 전환';
  if (locale.startsWith('en')) return 'Auto Morph';
  return '随境演变';
}

export function sceneForPath(barePath: string): EvermeSceneId {
  return worldScene(barePath.replace(/^\/+|\/+$/g, ''));
}

export function seasonOfTheme(theme: Theme): EvermeSeason {
  switch (theme) {
    case 'saturn':
      return 'autumn';
    case 'neptune':
      return 'summer';
    case 'blackhole':
      return 'winter';
    case 'betelgeuse':
      return 'spring';
  }
}

export type RGB = readonly [number, number, number];

export interface SeasonPalette {
  spaceBg: RGB;
  primary: RGB;
  secondary: RGB;
  accent: RGB;
  hearthWarm: RGB;
  celestialName: string;
  earthClimateName: string;
}

export const SEASON_PALETTES: Record<EvermeSeason, SeasonPalette> = {
  spring: {
    spaceBg: [0.024, 0.042, 0.088],
    primary: [0.56, 0.9, 0.84],
    secondary: [0.95, 0.72, 0.74],
    accent: [0.98, 0.82, 0.86],
    hearthWarm: [1.0, 0.86, 0.62],
    celestialName: '春晓 · 生机地球',
    earthClimateName: '破晓翠野与落樱晨雾',
  },
  summer: {
    spaceBg: [0.012, 0.026, 0.062],
    primary: [0.46, 0.82, 1.0],
    secondary: [0.54, 0.9, 0.86],
    accent: [0.8, 0.96, 0.58],
    hearthWarm: [1.0, 0.84, 0.54],
    celestialName: '夏夜 · 冰蓝彗星',
    earthClimateName: '月夜银河与草间流萤',
  },
  autumn: {
    spaceBg: [0.022, 0.018, 0.036],
    primary: [0.96, 0.76, 0.44],
    secondary: [0.74, 0.56, 0.68],
    accent: [0.96, 0.54, 0.3],
    hearthWarm: [1.0, 0.76, 0.42],
    celestialName: '秋暮 · 卡西尼土星',
    earthClimateName: '落日熔金与红叶晚照',
  },
  winter: {
    spaceBg: [0.01, 0.018, 0.034],
    primary: [0.48, 0.94, 0.86],
    secondary: [0.72, 0.86, 0.98],
    accent: [0.9, 0.97, 1.0],
    hearthWarm: [1.0, 0.74, 0.42],
    celestialName: '冬雪 · 黑洞视界',
    earthClimateName: '极光雪原与雪径提灯',
  },
};

/** 地球内部真实物理环境气候参数（天空散射、太阳/月光、远雾、地形植被、积雪、极光、水面与木屋暖光） */
export interface ClimateEnv {
  skyZenith: RGB;
  skyMid: RGB;
  skyHorizon: RGB;
  fogColor: RGB;
  sunDir: RGB;
  sunColor: RGB;
  ambientColor: RGB;
  groundBase: RGB;
  groundHighlight: RGB;
  rockColor: RGB;
  foliageColor: RGB;
  blossomColor: RGB;
  waterDeep: RGB;
  waterShallow: RGB;
  snowCover: number;
  auroraStrength: number;
  starStrength: number;
  blossomStrength: number;
  fireflyStrength: number;
  hearthIntensity: number;
  iceFloeAmount: number;
}

export const CLIMATE_ENVS: Record<EvermeSeason, ClimateEnv> = {
  spring: {
    skyZenith: [0.16, 0.44, 0.72],
    skyMid: [0.36, 0.68, 0.86],
    skyHorizon: [0.84, 0.94, 0.96],
    fogColor: [0.64, 0.82, 0.89],
    sunDir: [0.16, 0.34, -0.92],
    sunColor: [1.0, 0.95, 0.84],
    ambientColor: [0.46, 0.64, 0.78],
    groundBase: [0.22, 0.48, 0.34],
    groundHighlight: [0.54, 0.78, 0.46],
    rockColor: [0.44, 0.5, 0.56],
    foliageColor: [0.24, 0.56, 0.36],
    blossomColor: [0.98, 0.78, 0.85],
    waterDeep: [0.08, 0.34, 0.48],
    waterShallow: [0.24, 0.72, 0.74],
    snowCover: 0.18,
    auroraStrength: 0.0,
    starStrength: 0.06,
    blossomStrength: 1.0,
    fireflyStrength: 0.0,
    hearthIntensity: 0.65,
    iceFloeAmount: 0.0,
  },
  summer: {
    skyZenith: [0.16, 0.42, 0.7],
    skyMid: [0.39, 0.68, 0.85],
    skyHorizon: [0.78, 0.88, 0.91],
    fogColor: [0.62, 0.77, 0.8],
    sunDir: [-0.35, 0.7, -0.62],
    sunColor: [1.0, 0.95, 0.84],
    ambientColor: [0.52, 0.65, 0.74],
    groundBase: [0.24, 0.4, 0.22],
    groundHighlight: [0.54, 0.7, 0.34],
    rockColor: [0.44, 0.48, 0.48],
    foliageColor: [0.2, 0.43, 0.24],
    blossomColor: [0.96, 0.89, 0.66],
    waterDeep: [0.04, 0.22, 0.37],
    waterShallow: [0.2, 0.6, 0.67],
    snowCover: 0.0,
    auroraStrength: 0.0,
    starStrength: 0.0,
    blossomStrength: 0.0,
    fireflyStrength: 0.0,
    hearthIntensity: 0.55,
    iceFloeAmount: 0.0,
  },
  autumn: {
    skyZenith: [0.15, 0.17, 0.34],
    skyMid: [0.46, 0.32, 0.44],
    skyHorizon: [0.98, 0.68, 0.46],
    fogColor: [0.72, 0.49, 0.43],
    sunDir: [0.14, 0.18, -0.97],
    sunColor: [1.0, 0.78, 0.52],
    ambientColor: [0.44, 0.34, 0.44],
    groundBase: [0.44, 0.28, 0.18],
    groundHighlight: [0.86, 0.58, 0.28],
    rockColor: [0.46, 0.36, 0.38],
    foliageColor: [0.74, 0.36, 0.18],
    blossomColor: [0.98, 0.76, 0.34],
    waterDeep: [0.11, 0.14, 0.28],
    waterShallow: [0.48, 0.38, 0.34],
    snowCover: 0.06,
    auroraStrength: 0.0,
    starStrength: 0.34,
    blossomStrength: 0.32,
    fireflyStrength: 0.0,
    hearthIntensity: 1.3,
    iceFloeAmount: 0.0,
  },
  winter: {
    skyZenith: [0.05, 0.11, 0.2],
    skyMid: [0.12, 0.26, 0.4],
    skyHorizon: [0.38, 0.58, 0.68],
    fogColor: [0.3, 0.48, 0.6],
    sunDir: [0.16, 0.32, -0.93],
    sunColor: [0.88, 0.96, 1.0],
    ambientColor: [0.36, 0.54, 0.68],
    groundBase: [0.56, 0.68, 0.8],
    groundHighlight: [0.92, 0.96, 1.0],
    rockColor: [0.34, 0.42, 0.52],
    foliageColor: [0.38, 0.56, 0.62],
    blossomColor: [0.9, 0.97, 1.0],
    waterDeep: [0.06, 0.18, 0.3],
    waterShallow: [0.24, 0.56, 0.68],
    snowCover: 1.0,
    auroraStrength: 1.0,
    starStrength: 0.82,
    blossomStrength: 0.0,
    fireflyStrength: 0.0,
    hearthIntensity: 1.55,
    iceFloeAmount: 1.0,
  },
};

export function cleanMarkdownPreview(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/^---[\s\S]*?---/m, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~|-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : null;
}

function mixRgb(x: RGB, y: RGB, k: number): RGB {
  return [x[0] + (y[0] - x[0]) * k, x[1] + (y[1] - x[1]) * k, x[2] + (y[2] - x[2]) * k];
}

function mixNum(x: number, y: number, k: number): number {
  return x + (y - x) * k;
}

export function lerpPalette(a: SeasonPalette, b: SeasonPalette, t: number): SeasonPalette {
  const k = Math.max(0, Math.min(1, t));
  return {
    spaceBg: mixRgb(a.spaceBg, b.spaceBg, k),
    primary: mixRgb(a.primary, b.primary, k),
    secondary: mixRgb(a.secondary, b.secondary, k),
    accent: mixRgb(a.accent, b.accent, k),
    hearthWarm: mixRgb(a.hearthWarm, b.hearthWarm, k),
    celestialName: k > 0.5 ? b.celestialName : a.celestialName,
    earthClimateName: k > 0.5 ? b.earthClimateName : a.earthClimateName,
  };
}

export function lerpClimateEnv(a: ClimateEnv, b: ClimateEnv, t: number): ClimateEnv {
  const k = Math.max(0, Math.min(1, t));
  return {
    skyZenith: mixRgb(a.skyZenith, b.skyZenith, k),
    skyMid: mixRgb(a.skyMid, b.skyMid, k),
    skyHorizon: mixRgb(a.skyHorizon, b.skyHorizon, k),
    fogColor: mixRgb(a.fogColor, b.fogColor, k),
    sunDir: mixRgb(a.sunDir, b.sunDir, k),
    sunColor: mixRgb(a.sunColor, b.sunColor, k),
    ambientColor: mixRgb(a.ambientColor, b.ambientColor, k),
    groundBase: mixRgb(a.groundBase, b.groundBase, k),
    groundHighlight: mixRgb(a.groundHighlight, b.groundHighlight, k),
    rockColor: mixRgb(a.rockColor, b.rockColor, k),
    foliageColor: mixRgb(a.foliageColor, b.foliageColor, k),
    blossomColor: mixRgb(a.blossomColor, b.blossomColor, k),
    waterDeep: mixRgb(a.waterDeep, b.waterDeep, k),
    waterShallow: mixRgb(a.waterShallow, b.waterShallow, k),
    snowCover: mixNum(a.snowCover, b.snowCover, k),
    auroraStrength: mixNum(a.auroraStrength, b.auroraStrength, k),
    starStrength: mixNum(a.starStrength, b.starStrength, k),
    blossomStrength: mixNum(a.blossomStrength, b.blossomStrength, k),
    fireflyStrength: mixNum(a.fireflyStrength, b.fireflyStrength, k),
    hearthIntensity: mixNum(a.hearthIntensity, b.hearthIntensity, k),
    iceFloeAmount: mixNum(a.iceFloeAmount, b.iceFloeAmount, k),
  };
}
