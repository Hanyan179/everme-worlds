import * as THREE from 'three';
import type { ClimateEnv, SeasonPalette } from '@/lib/evermeWorld';

/**
 * 全站共享气候、大气散射、新海诚式体积受光彩云与 HDR 线性色彩管线公共库：
 *   - 配合 EffectComposer + UnrealBloomPass + OutputPass (ACESFilmicToneMapping + sRGB)，
 *     所有基础色在线性 HDR 空间渲染，真实太阳/月亮/灯火/碎波高光输出 > 1.0 HDR 能量触发奶油般柔和泛光；
 *   - `evSampleEarthSky()` 实现真实方向受光体积云（亮金/亮粉/银白受光顶面 + 紫蓝背光云底），
 *     并同时被天空穹顶与海面实时倒影共享，确保天空与海湾倒影 100% 一致。
 */

export interface SharedClimateUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  u_time: THREE.IUniform<number>;
  u_pixelRatio: THREE.IUniform<number>;
  u_spaceMix: THREE.IUniform<number>;
  u_zenithCalm: THREE.IUniform<number>;
  u_spaceBg: THREE.IUniform<THREE.Color>;
  u_skyZenith: THREE.IUniform<THREE.Color>;
  u_skyMid: THREE.IUniform<THREE.Color>;
  u_skyHorizon: THREE.IUniform<THREE.Color>;
  u_fogColor: THREE.IUniform<THREE.Color>;
  u_sunDir: THREE.IUniform<THREE.Vector3>;
  u_sunColor: THREE.IUniform<THREE.Color>;
  u_ambientColor: THREE.IUniform<THREE.Color>;
  u_groundBase: THREE.IUniform<THREE.Color>;
  u_groundHighlight: THREE.IUniform<THREE.Color>;
  u_rockColor: THREE.IUniform<THREE.Color>;
  u_foliageColor: THREE.IUniform<THREE.Color>;
  u_blossomColor: THREE.IUniform<THREE.Color>;
  u_waterDeep: THREE.IUniform<THREE.Color>;
  u_waterShallow: THREE.IUniform<THREE.Color>;
  u_hearthWarm: THREE.IUniform<THREE.Color>;
  u_primary: THREE.IUniform<THREE.Color>;
  u_secondary: THREE.IUniform<THREE.Color>;
  u_accent: THREE.IUniform<THREE.Color>;
  u_snowCover: THREE.IUniform<number>;
  u_auroraStrength: THREE.IUniform<number>;
  u_starStrength: THREE.IUniform<number>;
  u_blossomStrength: THREE.IUniform<number>;
  u_fireflyStrength: THREE.IUniform<number>;
  u_hearthIntensity: THREE.IUniform<number>;
  u_iceFloeAmount: THREE.IUniform<number>;
}

export function createSharedClimateUniforms(
  env: ClimateEnv,
  pal: SeasonPalette,
  pixelRatio: number,
  initialSpaceMix: number,
): SharedClimateUniforms {
  return {
    u_time: { value: 0 },
    u_pixelRatio: { value: pixelRatio },
    u_spaceMix: { value: initialSpaceMix },
    u_zenithCalm: { value: 0 },
    u_spaceBg: { value: new THREE.Color(...pal.spaceBg) },
    u_skyZenith: { value: new THREE.Color(...env.skyZenith) },
    u_skyMid: { value: new THREE.Color(...env.skyMid) },
    u_skyHorizon: { value: new THREE.Color(...env.skyHorizon) },
    u_fogColor: { value: new THREE.Color(...env.fogColor) },
    u_sunDir: { value: new THREE.Vector3(...env.sunDir).normalize() },
    u_sunColor: { value: new THREE.Color(...env.sunColor) },
    u_ambientColor: { value: new THREE.Color(...env.ambientColor) },
    u_groundBase: { value: new THREE.Color(...env.groundBase) },
    u_groundHighlight: { value: new THREE.Color(...env.groundHighlight) },
    u_rockColor: { value: new THREE.Color(...env.rockColor) },
    u_foliageColor: { value: new THREE.Color(...env.foliageColor) },
    u_blossomColor: { value: new THREE.Color(...env.blossomColor) },
    u_waterDeep: { value: new THREE.Color(...env.waterDeep) },
    u_waterShallow: { value: new THREE.Color(...env.waterShallow) },
    u_hearthWarm: { value: new THREE.Color(...pal.hearthWarm) },
    u_primary: { value: new THREE.Color(...pal.primary) },
    u_secondary: { value: new THREE.Color(...pal.secondary) },
    u_accent: { value: new THREE.Color(...pal.accent) },
    u_snowCover: { value: env.snowCover },
    u_auroraStrength: { value: env.auroraStrength },
    u_starStrength: { value: env.starStrength },
    u_blossomStrength: { value: env.blossomStrength },
    u_fireflyStrength: { value: env.fireflyStrength },
    u_hearthIntensity: { value: env.hearthIntensity },
    u_iceFloeAmount: { value: env.iceFloeAmount },
  };
}

export function syncSharedClimateUniforms(
  u: SharedClimateUniforms,
  env: ClimateEnv,
  pal: SeasonPalette,
  timeSec: number,
  spaceMix: number,
  zenithCalm: number,
) {
  u.u_time.value = timeSec;
  u.u_spaceMix.value = spaceMix;
  u.u_zenithCalm.value = zenithCalm;
  u.u_spaceBg.value.setRGB(...pal.spaceBg);
  u.u_skyZenith.value.setRGB(...env.skyZenith);
  u.u_skyMid.value.setRGB(...env.skyMid);
  u.u_skyHorizon.value.setRGB(...env.skyHorizon);
  u.u_fogColor.value.setRGB(...env.fogColor);
  u.u_sunDir.value.set(...env.sunDir).normalize();
  u.u_sunColor.value.setRGB(...env.sunColor);
  u.u_ambientColor.value.setRGB(...env.ambientColor);
  u.u_groundBase.value.setRGB(...env.groundBase);
  u.u_groundHighlight.value.setRGB(...env.groundHighlight);
  u.u_rockColor.value.setRGB(...env.rockColor);
  u.u_foliageColor.value.setRGB(...env.foliageColor);
  u.u_blossomColor.value.setRGB(...env.blossomColor);
  u.u_waterDeep.value.setRGB(...env.waterDeep);
  u.u_waterShallow.value.setRGB(...env.waterShallow);
  u.u_hearthWarm.value.setRGB(...pal.hearthWarm);
  u.u_primary.value.setRGB(...pal.primary);
  u.u_secondary.value.setRGB(...pal.secondary);
  u.u_accent.value.setRGB(...pal.accent);
  u.u_snowCover.value = env.snowCover;
  u.u_auroraStrength.value = env.auroraStrength;
  u.u_starStrength.value = env.starStrength;
  u.u_blossomStrength.value = env.blossomStrength;
  u.u_fireflyStrength.value = env.fireflyStrength;
  u.u_hearthIntensity.value = env.hearthIntensity;
  u.u_iceFloeAmount.value = env.iceFloeAmount;
}

export function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function fbm2Cpu(x: number, y: number, octaves = 4): number {
  const noise = (ix: number, iy: number, fx: number, fy: number) => {
    const a = hash1(ix + iy * 57.0);
    const b = hash1(ix + 1 + iy * 57.0);
    const c = hash1(ix + (iy + 1) * 57.0);
    const d = hash1(ix + 1 + (iy + 1) * 57.0);
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  };
  let v = 0;
  let amp = 0.52;
  let px = x;
  let py = y;
  for (let i = 0; i < octaves; i++) {
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    v += amp * noise(ix, iy, px - ix, py - iy);
    px *= 2.04;
    py *= 2.04;
    amp *= 0.48;
  }
  return v;
}

/** 共享 GLSL 噪声与线性色彩转换块（供 ACESFilmic + OutputPass 渲染管线使用） */
export const GLSL_NOISE = /* glsl */ `
vec3 evToLinear(vec3 srgb) {
  return pow(max(srgb, vec3(0.0)), vec3(2.1));
}

float evHash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float evHash31(vec3 p) {
  p = fract(p * vec3(103.31, 217.57, 349.19));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float evNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = evHash21(i);
  float b = evHash21(i + vec2(1.0, 0.0));
  float c = evHash21(i + vec2(0.0, 1.0));
  float d = evHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float evNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float n000 = evHash31(i);
  float n100 = evHash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = evHash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = evHash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = evHash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = evHash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = evHash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = evHash31(i + vec3(1.0, 1.0, 1.0));
  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z);
}

float evFbm2(vec2 p) {
  float v = 0.0;
  float a = 0.54;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * evNoise2(p);
    p = rot * p * 2.03 + vec2(13.1, 7.7);
    a *= 0.46;
  }
  return v;
}

float evFbm3(vec3 p) {
  float v = 0.0;
  float a = 0.54;
  for (int i = 0; i < 3; i++) {
    v += a * evNoise3(p);
    p = p * 2.04 + vec3(7.3, 11.9, 5.1);
    a *= 0.46;
  }
  return v;
}
`;

/**
 * 共享电影级物理天空与立体受光彩云采样（输出线性 HDR 色彩，配合 ACESFilmic + UnrealBloomPass）
 */
export const GLSL_SKY_EVAL = /* glsl */ `
uniform float u_time;
uniform float u_spaceMix;
uniform float u_zenithCalm;
uniform vec3 u_spaceBg;
uniform vec3 u_skyZenith;
uniform vec3 u_skyMid;
uniform vec3 u_skyHorizon;
uniform vec3 u_sunDir;
uniform vec3 u_sunColor;
uniform float u_auroraStrength;
uniform float u_starStrength;

float evCloudDensity(vec2 uv, float t) {
  vec2 drift = vec2(t * 0.014, -t * 0.005);
  float base = evFbm2(uv * 1.05 + drift);
  float puffs = evFbm2(uv * 2.35 - drift * 0.6 + vec2(base * 0.65, -base * 0.42));
  // 蓬松团块积云轮廓（参考吉卜力/Stillwater 饱满云朵而非扁平噪点）
  float shape = base * 0.58 + puffs * 0.42;
  return smoothstep(0.41, 0.72, shape);
}

vec3 evSampleEarthSky(vec3 dir, bool withDetails) {
  vec3 d = normalize(dir);
  float h = clamp(d.y, -0.25, 1.0);
  float hPos = max(h, 0.0);

  vec3 zLin = evToLinear(u_skyZenith);
  vec3 mLin = evToLinear(u_skyMid);
  vec3 hLin = evToLinear(u_skyHorizon);
  vec3 sunLin = evToLinear(u_sunColor);

  vec3 sky = mix(hLin, mLin, smoothstep(0.0, 0.26, hPos));
  sky = mix(sky, zLin, smoothstep(0.18, 0.78, hPos));

  // 地平线柔和治愈薄雾层，让山脚与海平线自然融入天际
  float mistBand = exp(-hPos * 10.5);
  sky = mix(sky, mix(hLin, sunLin, 0.16), mistBand * 0.42);

  if (h < 0.0) {
    sky = mix(hLin, mLin * 0.65, smoothstep(0.0, -0.22, h));
  }

  vec3 sunD = normalize(u_sunDir);
  float sunDot = max(dot(d, sunD), 0.0);
  float mieGlow = pow(sunDot, 7.0) * 0.18 + pow(sunDot, 42.0) * 0.26;
  float sunDisc = smoothstep(0.99945, 0.99982, sunDot) * smoothstep(-0.04, 0.03, d.y);
  sky += sunLin * (mieGlow * (0.45 + 0.55 * (1.0 - hPos)) + sunDisc * 1.85);

  if (withDetails && hPos > 0.012) {
    // 低空地平线蓬松积云群（Stillwater 标志性云墙层次）
    vec2 bankUv = vec2(d.x / (hPos + 0.22) * 1.15, (hPos - 0.04) * 3.8);
    float bankDens = evCloudDensity(bankUv + vec2(0.0, 0.4), u_time * 0.7);
    float bankMask = smoothstep(0.012, 0.09, hPos) * smoothstep(0.38, 0.12, hPos);

    // 中高空舒展云层
    vec2 cloudUv = d.xz / (hPos + 0.18) * 0.78;
    float skyDens = evCloudDensity(cloudUv, u_time);
    float skyMask = smoothstep(0.04, 0.18, hPos) * smoothstep(0.84, 0.28, hPos);

    float dens = clamp(bankDens * bankMask * 0.95 + skyDens * skyMask * 0.72, 0.0, 1.0);
    if (dens > 0.01) {
      vec2 sunStep = normalize(sunD.xz + vec2(0.0001)) * 0.15;
      float densSun = evCloudDensity(cloudUv + sunStep, u_time);
      float topLit = smoothstep(0.03, 0.26, hPos) * 0.35 + clamp((skyDens - densSun) * 2.0 + 0.48, 0.0, 1.0) * 0.65;
      float silverLining = pow(sunDot, 4.5) * (1.0 - dens * 0.55);

      float dayFactor = clamp((hLin.r + hLin.g + hLin.b) * 0.45, 0.14, 1.0);
      vec3 cloudShadow = mix(mLin * 0.92, hLin * 0.78, 0.45);
      vec3 cloudLit = mix(hLin * 1.24, mix(vec3(0.96, 0.98, 1.0) * dayFactor, sunLin * 1.15, 0.38), 0.58);
      vec3 cloudCol = mix(cloudShadow, cloudLit, clamp(topLit, 0.0, 1.0)) + sunLin * silverLining * 0.35;

      sky = mix(sky, cloudCol, dens * 0.82);
    }
  }

  if (u_auroraStrength > 0.01 && hPos > 0.025) {
    vec2 auUv = vec2(d.x * 2.3 + d.z * 0.9, hPos * 3.8);
    float ribbon = sin(auUv.x * 2.8 + u_time * 0.36 + evFbm2(auUv * 1.2 + vec2(u_time * 0.05, 0.0)) * 3.2);
    float curtain = smoothstep(0.32, 0.95, ribbon * 0.5 + 0.5);
    float band = smoothstep(0.03, 0.2, hPos) * smoothstep(0.74, 0.26, hPos);
    vec3 auCol = mix(vec3(0.04, 0.78, 0.52), vec3(0.24, 0.28, 0.92), smoothstep(0.18, 0.58, hPos));
    sky += auCol * curtain * band * u_auroraStrength * 0.65;
  }

  if (withDetails && u_starStrength > 0.02 && hPos > 0.06) {
    vec3 sg = d * 78.0;
    vec3 sc = floor(sg);
    float rnd = evHash31(sc);
    if (rnd > 0.972) {
      vec3 off = vec3(evHash31(sc + 2.3), evHash31(sc + 6.7), evHash31(sc + 11.1)) * 0.6 + 0.2;
      float dist = length(fract(sg) - off);
      float twinkle = 0.65 + 0.35 * sin(u_time * (1.5 + rnd * 2.8) + rnd * 45.0);
      float star = smoothstep(0.12, 0.015, dist) * twinkle;
      sky += mix(vec3(0.75, 0.86, 1.0), sunLin, 0.2) * star * u_starStrength * smoothstep(0.06, 0.34, hPos) * 1.35;
    }
  }

  return sky;
}
`;

/** 共享线性远景空气透视雾函数 */
export const GLSL_APPLY_FOG = /* glsl */ `
uniform vec3 u_fogColor;

vec3 evApplyFog(vec3 col, vec3 worldPos, vec3 camPos, float density) {
  float dist = length(worldPos - camPos);
  float heightFactor = exp(-max(worldPos.y + 2.5, 0.0) * 0.14);
  float fogAmt = 1.0 - exp(-dist * density * (0.55 + 0.45 * heightFactor));
  fogAmt = clamp(fogAmt, 0.0, 0.92);
  vec3 dir = normalize(worldPos - camPos);
  vec3 horizonFog = mix(evToLinear(u_fogColor), evToLinear(u_skyHorizon) * 0.85, 0.45 * smoothstep(-0.1, 0.25, dir.y));
  return mix(col, horizonFog, fogAmt);
}
`;

/**
 * 全站共用「吉卜力 / Stillwater」风格化治愈群山与海岛着色函数：
 *   - 绝不死黑：暗面始终拥有饱和的青蓝天光环境补光与柔和半兰伯特过渡；
 *   - 地质分层：陡坡呈现层状花岗岩肌理与岩纹阴影，缓坡覆以绿意草甸/苔原，高脊覆盖雪脉；
 *   - 轮廓勾光：迎光山脊自带柔和银/金天际轮廓光，并叠加山谷低雾与远景空气透视。
 */
export const GLSL_MOUNTAIN_SHADE = /* glsl */ `
vec3 evShadeStylizedMountain(
  vec3 worldPos,
  vec3 rawNormal,
  vec3 camPos,
  vec3 sunDir,
  vec3 sunColor,
  vec3 ambientColor,
  vec3 skyHorizon,
  vec3 groundBase,
  vec3 groundHighlight,
  vec3 rockColor,
  float snowCover,
  float auroraStrength,
  float snowBaseElev,
  float fogDensity
) {
  vec3 N = normalize(rawNormal);
  vec3 L = normalize(sunDir);
  vec3 V = normalize(camPos - worldPos);

  float slope = 1.0 - clamp(N.y, 0.0, 1.0);
  float elev = worldPos.y;

  // 多尺度岩层条带与微地形起伏，让山壁具有清晰雕塑雕刻感
  float macro = evFbm2(worldPos.xz * 0.18 + vec2(1.7, -0.9));
  float micro = evFbm2(worldPos.xz * 0.68 - vec2(0.4, 2.1));
  float strata = sin(elev * 2.8 + macro * 3.4) * 0.5 + 0.5;
  float ridgeCrevice = smoothstep(0.32, 0.78, micro);

  vec3 meadow = mix(evToLinear(groundBase), evToLinear(groundHighlight), clamp(macro * 0.72 + micro * 0.28, 0.0, 1.0));
  vec3 rockBase = evToLinear(rockColor);
  vec3 cliff = mix(rockBase * 0.74, rockBase * 1.24, strata * 0.62 + ridgeCrevice * 0.38);

  // 陡坡裸岩 + 缓坡绿坡草甸自然衔接
  float rockMask = smoothstep(0.20, 0.48, slope + (macro - 0.5) * 0.18);
  vec3 surface = mix(meadow, cliff, rockMask);

  // 山脊与高坡雪脉（冬雪全覆盖，其余季节仅点缀高岭微雪）
  float snowLine = mix(snowBaseElev, snowBaseElev - 5.2, snowCover);
  float snowSlopeMax = mix(0.46, 0.74, snowCover);
  float snowAmt = smoothstep(snowLine - 1.1, snowLine + 1.5, elev + (macro - 0.5) * 1.4)
                * smoothstep(snowSlopeMax, snowSlopeMax - 0.24, slope);
  vec3 snowShadow = mix(evToLinear(skyHorizon) * 0.58, evToLinear(vec3(0.62, 0.78, 0.94)), 0.55);
  vec3 snowLit = evToLinear(vec3(0.95, 0.98, 1.0));
  vec3 snowCol = mix(snowShadow, snowLit, smoothstep(-0.15, 0.75, dot(N, L)));
  surface = mix(surface, snowCol, clamp(snowAmt, 0.0, 1.0));

  // 通透治愈光照：保底天光补光 + 柔和半兰伯特 + 迎光锐利面光 + 轮廓银光
  float ndl = max(dot(N, L), 0.0);
  float halfLambert = pow(clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0), 1.35);
  float hemi = 0.5 + 0.5 * N.y;
  float rim = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 2.5) * smoothstep(-0.25, 0.85, dot(N, L) + 0.25);

  vec3 ambLin = max(evToLinear(ambientColor), evToLinear(skyHorizon) * 0.22);
  vec3 sunLin = evToLinear(sunColor);
  vec3 skyFill = evToLinear(skyHorizon) * (0.28 + 0.24 * hemi);

  vec3 light = ambLin * (0.72 + 0.58 * hemi)
             + skyFill * (0.45 + 0.35 * halfLambert)
             + sunLin * (ndl * 1.15 + rim * 0.58);
  light += vec3(0.08, 0.42, 0.40) * auroraStrength * (0.4 + 0.6 * hemi) * 0.36;

  vec3 col = surface * light;

  // 柔和谷底晨雾/暮霭，拉出前中远三层山脉的空气纵深
  float valleyMist = exp(-max(elev + 2.8, 0.0) * 0.34) * smoothstep(6.0, 26.0, length(worldPos - camPos));
  col = mix(col, mix(evToLinear(u_fogColor), evToLinear(skyHorizon), 0.5), clamp(valleyMist * 0.48, 0.0, 0.55));

  return evApplyFog(col, worldPos, camPos, fogDensity);
}
`;
