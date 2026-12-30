import type { Theme } from '@/lib/theme';
import { EARTH_PLACES, type EarthPlace, type LandscapePlace } from '@/lib/worlds';

export type EarthSeason = (typeof EARTH_PLACES)[EarthPlace]['season'];

export interface EarthPlaceSpec {
  id: EarthPlace;
  lat: number;
  lon: number;
  season: EarthSeason;
  kind: 'home' | 'landscape';
  landscape?: LandscapePlace;
  /** Default hemisphere tag for UI formatting */
  latHem: 'N' | 'S';
  lonHem: 'E' | 'W';
}

export interface EarthCorridorSpec {
  id: string;
  from: EarthPlace;
  to: EarthPlace;
  primary: boolean;
}

/**
 * Five Everme Earth places aligned with EARTH_PLACES & REQ-013:
 * - home: owner's launch_pad / autumn midnight study (overridable via siteConfig.launch_pad)
 * - valley: spring dawn cascade & fir valley
 * - prairie: summer sunlit meadow
 * - coast: autumn headland at sunset
 * - alpine: winter snow peaks under clear polar stars
 */
export const EARTH_PLACE_SPECS: readonly EarthPlaceSpec[] = [
  {
    id: 'home',
    lat: 23.7,
    lon: 121.0,
    season: EARTH_PLACES.home.season,
    kind: 'home',
    latHem: 'N',
    lonHem: 'E',
  },
  {
    id: 'prairie',
    lat: 43.2,
    lon: 78.4,
    season: EARTH_PLACES.prairie.season,
    kind: 'landscape',
    landscape: 'prairie',
    latHem: 'N',
    lonHem: 'E',
  },
  {
    id: 'valley',
    lat: 46.5,
    lon: 11.4,
    season: EARTH_PLACES.valley.season,
    kind: 'landscape',
    landscape: 'valley',
    latHem: 'N',
    lonHem: 'E',
  },
  {
    id: 'alpine',
    lat: 36.4,
    lon: -105.6,
    season: EARTH_PLACES.alpine.season,
    kind: 'landscape',
    landscape: 'alpine',
    latHem: 'N',
    lonHem: 'W',
  },
  {
    id: 'coast',
    lat: -33.9,
    lon: 18.4,
    season: EARTH_PLACES.coast.season,
    kind: 'landscape',
    landscape: 'coast',
    latHem: 'S',
    lonHem: 'E',
  },
];

/** Six glowing ocean corridors weaving across basins without political borders. */
export const EARTH_CORRIDOR_SPECS: readonly EarthCorridorSpec[] = [
  { id: 'home-prairie', from: 'home', to: 'prairie', primary: true },
  { id: 'home-coast', from: 'home', to: 'coast', primary: true },
  { id: 'home-alpine', from: 'home', to: 'alpine', primary: true },
  { id: 'prairie-valley', from: 'prairie', to: 'valley', primary: false },
  { id: 'valley-coast', from: 'valley', to: 'coast', primary: false },
  { id: 'valley-alpine', from: 'valley', to: 'alpine', primary: true },
];

export type RgbTuple = [number, number, number];

export interface EarthThemePalette {
  rimInner: RgbTuple;
  rimOuter: RgbTuple;
  atmosInner: RgbTuple;
  atmosOuter: RgbTuple;
  sparkGlow: RgbTuple;
  sparkCore: RgbTuple;
  arcBasePrimary: RgbTuple;
  arcBaseFeeder: RgbTuple;
  arcFocus: RgbTuple;
  arcTailStart: RgbTuple;
  arcTailEnd: RgbTuple;
  arcDim: RgbTuple;
  arcWaveCrest: RgbTuple;
  nodeGlow: RgbTuple;
  nodeFocusGlow: RgbTuple;
  nodeCore: RgbTuple;
}

const EARTH_THEME_PALETTES: Record<Theme, EarthThemePalette> = {
  // Betelgeuse -> Coral-Rose (#e89688 / #ff6b6b), matching main hero theme
  betelgeuse: {
    rimInner: [0.95, 0.42, 0.44],
    rimOuter: [0.76, 0.25, 0.3],
    atmosInner: [0.96, 0.44, 0.45],
    atmosOuter: [0.68, 0.2, 0.24],
    sparkGlow: [0.98, 0.45, 0.44],
    sparkCore: [1.0, 0.88, 0.86],
    arcBasePrimary: [0.92, 0.44, 0.45],
    arcBaseFeeder: [0.56, 0.3, 0.34],
    arcFocus: [1.0, 0.52, 0.48],
    arcTailStart: [1.0, 0.56, 0.48],
    arcTailEnd: [0.96, 0.78, 0.72],
    arcDim: [0.22, 0.14, 0.17],
    arcWaveCrest: [1.0, 0.86, 0.8],
    nodeGlow: [0.96, 0.46, 0.45],
    nodeFocusGlow: [1.0, 0.62, 0.55],
    nodeCore: [1.0, 0.92, 0.9],
  },
  // Saturn -> Warm Solar Amber (#e9c17a)
  saturn: {
    rimInner: [0.94, 0.72, 0.38],
    rimOuter: [0.74, 0.46, 0.2],
    atmosInner: [0.95, 0.74, 0.4],
    atmosOuter: [0.68, 0.38, 0.16],
    sparkGlow: [0.98, 0.74, 0.38],
    sparkCore: [1.0, 0.94, 0.82],
    arcBasePrimary: [0.92, 0.72, 0.36],
    arcBaseFeeder: [0.54, 0.43, 0.24],
    arcFocus: [1.0, 0.82, 0.45],
    arcTailStart: [1.0, 0.82, 0.48],
    arcTailEnd: [0.98, 0.9, 0.74],
    arcDim: [0.24, 0.19, 0.12],
    arcWaveCrest: [1.0, 0.95, 0.82],
    nodeGlow: [0.95, 0.74, 0.38],
    nodeFocusGlow: [1.0, 0.84, 0.52],
    nodeCore: [1.0, 0.96, 0.88],
  },
  // Neptune -> Deep Marine Azure (#7eaee6)
  neptune: {
    rimInner: [0.42, 0.68, 0.96],
    rimOuter: [0.2, 0.44, 0.78],
    atmosInner: [0.44, 0.72, 0.98],
    atmosOuter: [0.16, 0.36, 0.68],
    sparkGlow: [0.46, 0.74, 1.0],
    sparkCore: [0.88, 0.96, 1.0],
    arcBasePrimary: [0.45, 0.72, 0.96],
    arcBaseFeeder: [0.25, 0.4, 0.58],
    arcFocus: [0.55, 0.82, 1.0],
    arcTailStart: [0.58, 0.82, 1.0],
    arcTailEnd: [0.8, 0.92, 1.0],
    arcDim: [0.12, 0.18, 0.28],
    arcWaveCrest: [0.9, 0.96, 1.0],
    nodeGlow: [0.48, 0.74, 0.98],
    nodeFocusGlow: [0.64, 0.86, 1.0],
    nodeCore: [0.92, 0.97, 1.0],
  },
  // Blackhole -> Boreal Aurora Teal (#86d8cb)
  blackhole: {
    rimInner: [0.44, 0.84, 0.76],
    rimOuter: [0.2, 0.56, 0.52],
    atmosInner: [0.48, 0.86, 0.78],
    atmosOuter: [0.18, 0.48, 0.46],
    sparkGlow: [0.48, 0.88, 0.8],
    sparkCore: [0.88, 0.99, 0.96],
    arcBasePrimary: [0.48, 0.84, 0.76],
    arcBaseFeeder: [0.24, 0.48, 0.44],
    arcFocus: [0.58, 0.92, 0.84],
    arcTailStart: [0.6, 0.92, 0.84],
    arcTailEnd: [0.82, 0.98, 0.94],
    arcDim: [0.12, 0.22, 0.21],
    arcWaveCrest: [0.9, 1.0, 0.96],
    nodeGlow: [0.5, 0.86, 0.78],
    nodeFocusGlow: [0.65, 0.94, 0.88],
    nodeCore: [0.92, 1.0, 0.98],
  },
};

export function earthPaletteForTheme(theme: Theme): EarthThemePalette {
  return EARTH_THEME_PALETTES[theme];
}

export interface OpticalGlassAccentSpec {
  primary: RgbTuple;
  sheen: RgbTuple;
  hot: RgbTuple;
}

const OPTICAL_GLASS_ACCENTS: Record<Theme, OpticalGlassAccentSpec> = {
  betelgeuse: {
    primary: [1.0, 0.42, 0.42],
    sheen: [1.0, 0.65, 0.62],
    hot: [1.0, 0.93, 0.91],
  },
  saturn: {
    primary: [0.91, 0.76, 0.48],
    sheen: [0.98, 0.87, 0.66],
    hot: [1.0, 0.96, 0.86],
  },
  neptune: {
    primary: [0.49, 0.68, 0.9],
    sheen: [0.69, 0.84, 0.98],
    hot: [0.92, 0.97, 1.0],
  },
  blackhole: {
    primary: [0.53, 0.85, 0.8],
    sheen: [0.74, 0.94, 0.9],
    hot: [0.92, 1.0, 0.98],
  },
};

export function opticalGlassAccentForTheme(theme: Theme): OpticalGlassAccentSpec {
  return OPTICAL_GLASS_ACCENTS[theme];
}

export interface EarthCoordsInput {
  lat: number | null | undefined;
  lon: number | null | undefined;
};

export function resolvePlaceLatLon(
  place: EarthPlaceSpec,
  launchPad?: EarthCoordsInput | null,
): { lat: number; lon: number } {
  if (
    place.id === 'home' &&
    launchPad &&
    typeof launchPad.lat === 'number' &&
    typeof launchPad.lon === 'number' &&
    Number.isFinite(launchPad.lat) &&
    Number.isFinite(launchPad.lon)
  ) {
    return { lat: launchPad.lat, lon: launchPad.lon };
  }
  return { lat: place.lat, lon: place.lon };
}
