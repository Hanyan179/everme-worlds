import * as THREE from 'three';
import { createEarthSpin } from './earthSpin';
import type { Theme } from '@/lib/theme';
import type { EarthPlace } from '@/lib/worlds';
import {
  EARTH_CORRIDOR_SPECS,
  EARTH_PLACE_SPECS,
  earthPaletteForTheme,
  resolvePlaceLatLon,
  type EarthThemePalette,
} from './earthPlaces';
import { buildOceanCorridorCurve, latLonToVec3 } from './oceanCorridors';
import { buildVectorLandTexture, loadVectorEarthData } from './vectorEarthLoader';

export const OBSIDIAN_EARTH_RADIUS = 4.55;

export interface EarthPlaceProjectionItem {
  id: EarthPlace;
  x: number;
  y: number;
  visible: boolean;
  facing: number;
  lat: number;
  lon: number;
}

export interface ObsidianEarthHandle {
  group: THREE.Group;
  readonly surface: THREE.Object3D;
  grab(now: number): void;
  applyDrag(dyaw: number, dpitch: number, now: number): void;
  release(now?: number): void;
  focusPlace(placeId: EarthPlace): void;
  resetView(): void;
  setTheme(theme: Theme): void;
  setHomeCoords(coords?: { lat: number; lon: number } | null): void;
  update(
    dt: number,
    tSec: number,
    mode: 'cosmos' | 'earth-orbit',
    camera: THREE.Camera,
    hoveredId: EarthPlace | null,
    selectedId: EarthPlace | null,
    opacity: number,
    reduced: boolean,
  ): void;
  homePoint(out: THREE.Vector3): THREE.Vector3;
  projectPlaces(camera: THREE.Camera, width: number, height: number): EarthPlaceProjectionItem[];
  dispose(): void;
}

const EARTH_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDirWorld;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vViewDirWorld = cameraPosition - worldPos.xyz;
    vNormalWorld = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const EARTH_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uLandMap;
  uniform vec3 uKeyLightDir;
  uniform vec3 uRimInner;
  uniform vec3 uRimOuter;
  uniform float uOpacity;

  varying vec2 vUv;
  varying vec3 vNormalWorld;
  varying vec3 vViewDirWorld;

  void main() {
    vec3 N = normalize(vNormalWorld);
    vec3 V = normalize(vViewDirWorld);
    vec3 L = normalize(uKeyLightDir);

    float land = texture2D(uLandMap, vUv).r;
    // Crisp sub-pixel coastal bevel without political boundaries
    float dLand = abs(dFdx(land)) + abs(dFdy(land));
    float coastEdge = clamp(dLand * 1.4, 0.0, 1.0);

    float ndotl = dot(N, L);
    float diff = smoothstep(-0.35, 0.85, ndotl);
    float fresnel = pow(clamp(1.0 - max(dot(N, V), 0.0), 0.0, 1.0), 3.1);

    // Graticule coordinates (ultra-subtle meridian/parallel hairlines over oceans)
    vec2 gridUv = vec2(vUv.x * 24.0, vUv.y * 12.0);
    vec2 gridDeriv = fwidth(gridUv);
    vec2 gridDist = abs(fract(gridUv - 0.5) - 0.5) / max(gridDeriv, vec2(0.0001));
    float graticule = 1.0 - min(min(gridDist.x, gridDist.y), 1.0);

    vec3 oceanCol = mix(vec3(0.012, 0.018, 0.032), vec3(0.022, 0.034, 0.056), diff * 0.65);
    oceanCol += vec3(0.028, 0.044, 0.072) * graticule * 0.22 * (1.0 - land);

    vec3 landCol = mix(vec3(0.048, 0.062, 0.092), vec3(0.095, 0.118, 0.165), diff * 0.85);
    vec3 baseCol = mix(oceanCol, landCol, land);
    baseCol += mix(uRimOuter, uRimInner, 0.45) * coastEdge * 0.18;

    // The selected site palette follows the illuminated limb. Below the
    // terminator the atmosphere scatters a softer, cold blue.
    float side=smoothstep(-.28,.91,ndotl);
    vec3 day=mix(vec3(.154,.433,.769),mix(uRimOuter,uRimInner,.72),side*.82);
    vec3 rimCol=mix(vec3(.056,.214,.411),day,.31+.69*side);
    float flare=pow(max(0.,dot(normalize(V+L),N)),34.);
    vec3 col=baseCol*(.816+diff*.31)+rimCol*(fresnel*(.54+.386*side)+coastEdge*.09);
    col+=mix(vec3(.114,.432,.781),uRimInner,.413)*flare*.121*(1.-.65*land);
    col+=vec3(.27,.57,.867)*(.044+diff*.125)*pow(fresnel,.53);
    col+=mix(uRimInner,vec3(1.),.61)*pow(max(.0,ndotl),13.)*fresnel*.964;

    gl_FragColor = vec4(col, clamp(uOpacity, 0.0, 1.0));
  }
`;

const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vViewPos;
  varying vec3 globeN;

  void main() {
    globeN=mat3(modelMatrix)*normal;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vViewNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uInnerColor;
  uniform vec3 uOuterColor;
  uniform vec3 uKeyLightDir;
  varying vec3 globeN;
  uniform float uOpacity;

  varying vec3 vViewNormal;
  varying vec3 vViewPos;

  void main() {
    vec3 N = normalize(vViewNormal);
    vec3 V = normalize(vViewPos);
    // On BackSide shell (r=1.06), -dot(N, V) grows from 0 at outer silhouette to ~0.33 at Earth limb
    float rim = clamp(-dot(N, V), 0.0, 1.0);
    float band = smoothstep(0.015, 0.34, rim);
    float softEdge = pow(band, 1.75) * smoothstep(0.0, 0.08, rim);
    float ray=dot(normalize(globeN),normalize(uKeyLightDir));
    float lit=smoothstep(-.347,.669,ray);
    vec3 ice=mix(vec3(.067,.215,.532),vec3(.301,.66,.956),band);
    vec3 col=mix(ice,mix(uOuterColor,uInnerColor,band),.166+.701*lit);
    col+=vec3(.677,.779,.953)*pow(max(.0,ray),7.);
    gl_FragColor = vec4(col, softEdge * (.29+.426*lit) * clamp(uOpacity, 0.0, 1.0));
  }
`;

const COASTAL_SPARKS_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;

  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uScaleComp;

  varying float vTwinkle;
  varying float vFacing;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 worldCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 worldNormal = normalize(worldPos.xyz - worldCenter);
    vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
    vFacing = smoothstep(-0.04, 0.28, dot(worldNormal, viewDir));
    vTwinkle = 0.58 + 0.42 * sin(uTime * 1.85 + aPhase);

    vec4 mvPos = viewMatrix * worldPos;
    gl_PointSize = clamp(aSize * uPixelRatio * uScaleComp / max(1.0, -mvPos.z), 1.0, 14.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const COASTAL_SPARKS_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSparkGlow;
  uniform vec3 uSparkCore;
  uniform float uOpacity;

  varying float vTwinkle;
  varying float vFacing;

  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d) * 2.0;
    if (r > 1.0) discard;
    float core = exp(-r * r * 6.5);
    float halo = exp(-r * r * 2.2) * 0.55;
    vec3 col = mix(uSparkGlow, uSparkCore, core);
    float alpha = (core + halo) * vTwinkle * vFacing * uOpacity;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
  }
`;

const ARCS_VERTEX_SHADER = /* glsl */ `
  attribute float aProgress;
  attribute float aSpeed;
  attribute float aPhase;
  attribute float aState;
  attribute float aPrevState;
  attribute float aTransStart;
  attribute float aLayer;

  varying float vProgress;
  varying float vSpeed;
  varying float vPhase;
  varying float vState;
  varying float vPrevState;
  varying float vTransStart;
  varying float vLayer;
  varying float vFacing;

  void main() {
    vProgress = aProgress;
    vSpeed = aSpeed;
    vPhase = aPhase;
    vState = aState;
    vPrevState = aPrevState;
    vTransStart = aTransStart;
    vLayer = aLayer;

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 worldCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 worldNormal = normalize(worldPos.xyz - worldCenter);
    vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
    vFacing = smoothstep(-0.14, 0.22, dot(worldNormal, viewDir));

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const ARCS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uBasePrimary;
  uniform vec3 uBaseFeeder;
  uniform vec3 uFocusColor;
  uniform vec3 uTailStart;
  uniform vec3 uTailEnd;
  uniform vec3 uDimColor;
  uniform vec3 uWaveCrestColor;

  varying float vProgress;
  varying float vSpeed;
  varying float vPhase;
  varying float vState;
  varying float vPrevState;
  varying float vTransStart;
  varying float vLayer;
  varying float vFacing;

  void main() {
    float trans = clamp((uTime - vTransStart) / 0.42, 0.0, 1.0);
    float effState = mix(vPrevState, vState, trans);

    float isDim = clamp(1.0 - abs(effState - 2.0), 0.0, 1.0);
    float isFocus = clamp(1.0 - abs(effState - 1.0), 0.0, 1.0);

    vec3 baseCol = mix(uBasePrimary, uBaseFeeder, step(0.5, vLayer));
    baseCol = mix(baseCol, uDimColor, isDim * 0.85);
    baseCol = mix(baseCol, uFocusColor, isFocus);

    float head = fract(uTime * vSpeed + vPhase);
    float distBack = mod(head - vProgress + 1.0, 1.0);
    float tailLen = mix(0.24, 0.36, isFocus);
    float packet = smoothstep(tailLen, 0.0, distBack) * step(distBack, tailLen);
    float crest = exp(-pow(distBack * 26.0, 2.0));

    vec3 packetCol = mix(uTailEnd, uTailStart, smoothstep(0.0, tailLen, distBack));
    packetCol = mix(packetCol, uWaveCrestColor, crest * 0.85);

    float railAlpha = mix(0.24, 0.56, 1.0 - step(0.5, vLayer));
    railAlpha = mix(railAlpha, 0.08, isDim);
    railAlpha = mix(railAlpha, 0.72, isFocus);

    float packetAlpha = packet * mix(0.72, 0.98, isFocus) * mix(1.0, 0.25, isDim);
    vec3 col = mix(baseCol, packetCol, clamp(packet * 0.92, 0.0, 1.0));
    float alpha = clamp((railAlpha + packetAlpha) * vFacing * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

const NODES_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aState;
  attribute float aSeed;

  uniform float uPixelRatio;
  uniform float uScaleComp;
  uniform float uTime;

  varying float vState;
  varying float vSeed;
  varying float vFacing;

  void main() {
    vState = aState;
    vSeed = aSeed;

    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 worldCenter = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 worldNormal = normalize(worldPos.xyz - worldCenter);
    vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
    vFacing = smoothstep(-0.02, 0.24, dot(worldNormal, viewDir));

    float stateBoost = aState > 3.5 ? 1.38 : (aState > 0.5 && aState < 1.5 ? 1.16 : 1.0);
    float pulse = 1.0 + 0.08 * sin(uTime * 2.4 + aSeed * 6.2831);
    vec4 mvPos = viewMatrix * worldPos;
    gl_PointSize = clamp(aSize * stateBoost * pulse * uPixelRatio * uScaleComp / max(1.0, -mvPos.z), 4.0, 34.0);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const NODES_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uGlowColor;
  uniform vec3 uFocusGlowColor;
  uniform vec3 uCoreColor;

  varying float vState;
  varying float vSeed;
  varying float vFacing;

  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d) * 2.0;
    if (r > 1.0) discard;

    float core = exp(-r * r * 14.0);
    float halo = exp(-r * r * 3.1) * 0.72;
    float ring = 0.0;
    if (vState > 3.5) {
      float wave = fract(uTime * 0.55 + vSeed);
      float targetR = 0.42 + wave * 0.48;
      ring = exp(-pow((r - targetR) * 11.0, 2.0)) * (1.0 - wave) * 0.75;
    }

    vec3 glowCol = vState > 3.5 ? uFocusGlowColor : uGlowColor;
    float dimMult = (vState > 1.5 && vState < 2.5) ? 0.34 : 1.0;
    vec3 col = mix(glowCol, uCoreColor, clamp(core * 1.15, 0.0, 1.0));
    float alpha = clamp((core + halo + ring) * vFacing * dimMult * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

interface ArcSpan {
  from: EarthPlace;
  to: EarthPlace;
  startVert: number;
  vertCount: number;
}

function yawPitchForLatLon(lat: number, lon: number): { yaw: number; pitch: number } {
  const v = latLonToVec3(lat, lon, 1);
  const yaw = Math.atan2(-v.x, v.z);
  const pitch = Math.max(-0.92, Math.min(0.92, (lat * Math.PI) / 180) * 0.72);
  return { yaw, pitch };
}

export function createObsidianEarth(
  pixelRatio: number,
  initialTheme: Theme,
  initialHomeCoords?: { lat: number; lon: number } | null,
): ObsidianEarthHandle {
  const disposables: { dispose: () => void }[] = [];
  const root = new THREE.Group();
  root.name = 'obsidian-earth-root';

  const spinGroup = new THREE.Group();
  spinGroup.name = 'obsidian-earth-spin';
  spinGroup.scale.setScalar(OBSIDIAN_EARTH_RADIUS);
  root.add(spinGroup);

  let currentHomeCoords: { lat: number; lon: number } | null = initialHomeCoords ?? null;
  const initPose = yawPitchForLatLon(currentHomeCoords?.lat ?? 23.7, currentHomeCoords?.lon ?? 121.0);
  const spin = createEarthSpin(initPose);
  let shaderTime = 0;
  const lifetime = { disposed: false };

  const initialPalette = earthPaletteForTheme(initialTheme);
  let targetPalette: EarthThemePalette = initialPalette;
  const curVecs = {
    rimInner: new THREE.Vector3(...initialPalette.rimInner),
    rimOuter: new THREE.Vector3(...initialPalette.rimOuter),
    atmosInner: new THREE.Vector3(...initialPalette.atmosInner),
    atmosOuter: new THREE.Vector3(...initialPalette.atmosOuter),
    sparkGlow: new THREE.Vector3(...initialPalette.sparkGlow),
    sparkCore: new THREE.Vector3(...initialPalette.sparkCore),
    arcBasePrimary: new THREE.Vector3(...initialPalette.arcBasePrimary),
    arcBaseFeeder: new THREE.Vector3(...initialPalette.arcBaseFeeder),
    arcFocus: new THREE.Vector3(...initialPalette.arcFocus),
    arcTailStart: new THREE.Vector3(...initialPalette.arcTailStart),
    arcTailEnd: new THREE.Vector3(...initialPalette.arcTailEnd),
    arcDim: new THREE.Vector3(...initialPalette.arcDim),
    arcWaveCrest: new THREE.Vector3(...initialPalette.arcWaveCrest),
    nodeGlow: new THREE.Vector3(...initialPalette.nodeGlow),
    nodeFocusGlow: new THREE.Vector3(...initialPalette.nodeFocusGlow),
    nodeCore: new THREE.Vector3(...initialPalette.nodeCore),
  };

  // 1. Placeholder texture until async vector rasterization finishes
  const placeholderTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
  placeholderTex.needsUpdate = true;

  // 2. Obsidian globe body
  const earthGeo = new THREE.SphereGeometry(1, 112, 84);
  const sunDirection = new THREE.Vector3(-0.54, 0.71, 0.156);
  const earthMat = new THREE.ShaderMaterial({
    vertexShader: EARTH_VERTEX_SHADER,
    fragmentShader: EARTH_FRAGMENT_SHADER,
    uniforms: {
      uLandMap: { value: placeholderTex },
      uKeyLightDir: { value: sunDirection },
      uRimInner: { value: curVecs.rimInner },
      uRimOuter: { value: curVecs.rimOuter },
      uOpacity: { value: 1 },
    },
    transparent: true,
    depthWrite: true,
  });
  const earthMesh = new THREE.Mesh(earthGeo, earthMat);
  earthMesh.name = 'obsidian-earth-surface';
  spinGroup.add(earthMesh);
  disposables.push(earthGeo, earthMat, placeholderTex);

  // 3. Fresnel atmospheric halo shell
  const atmosGeo = new THREE.SphereGeometry(1.06, 84, 60);
  const atmosMat = new THREE.ShaderMaterial({
    vertexShader: ATMOSPHERE_VERTEX_SHADER,
    fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
    uniforms: {
      uKeyLightDir: { value: sunDirection },
      uInnerColor: { value: curVecs.atmosInner },
      uOuterColor: { value: curVecs.atmosOuter },
      uOpacity: { value: 1 },
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const atmosMesh = new THREE.Mesh(atmosGeo, atmosMat);
  atmosMesh.name = 'obsidian-earth-atmosphere';
  spinGroup.add(atmosMesh);
  disposables.push(atmosGeo, atmosMat);

  // Vector overlay materials (populated asynchronously after /worlds/earth-50m.json loads)
  let coastlinesMat: THREE.LineBasicMaterial | null = null;
  let riversMat: THREE.LineBasicMaterial | null = null;
  let sparksMat: THREE.ShaderMaterial | null = null;

  const buildVectorLineMesh = (
    polylines: [number, number][][],
    radius: number,
    colorHex: number,
    baseOpacity: number,
    name: string,
  ): { mesh: THREE.LineSegments; material: THREE.LineBasicMaterial } => {
    const verts: number[] = [];
    for (const line of polylines) {
      for (let i = 1; i < line.length; i += 1) {
        const a = line[i - 1];
        const b = line[i];
        if (Math.abs(b[0] - a[0]) > 120) continue;
        const va = latLonToVec3(a[1], a[0], radius);
        const vb = latLonToVec3(b[1], b[0], radius);
        verts.push(va.x, va.y, va.z, vb.x, vb.y, vb.z);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    const mat = new THREE.LineBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: baseOpacity,
      depthWrite: false,
    });
    const mesh = new THREE.LineSegments(geo, mat);
    mesh.name = name;
    disposables.push(geo, mat);
    return { mesh, material: mat };
  };

  void (async () => {
    try {
      const data = await loadVectorEarthData('/worlds/earth-50m.json');
      if (lifetime.disposed) return;

      const landTex = buildVectorLandTexture(data);
      const prev = earthMat.uniforms.uLandMap.value as THREE.Texture | undefined;
      earthMat.uniforms.uLandMap.value = landTex;
      earthMat.needsUpdate = true;
      prev?.dispose();
      disposables.push(landTex);

      const coast = buildVectorLineMesh([...data.land, ...data.lakes], 1.0008, 0x3b4457, 0.78, 'vector-coastlines');
      coastlinesMat = coast.material;
      spinGroup.add(coast.mesh);

      const rivers = buildVectorLineMesh(data.rivers, 1.0006, 0x2c3342, 0.44, 'vector-rivers');
      riversMat = rivers.material;
      spinGroup.add(rivers.mesh);

      if (data.coastalSparks.length > 0) {
        const count = data.coastalSparks.length;
        const pos = new Float32Array(count * 3);
        const sizes = new Float32Array(count);
        const phases = new Float32Array(count);
        for (let i = 0; i < count; i += 1) {
          const [lon, lat] = data.coastalSparks[i];
          const v = latLonToVec3(lat, lon, 1.002);
          pos[i * 3] = v.x;
          pos[i * 3 + 1] = v.y;
          pos[i * 3 + 2] = v.z;
          sizes[i] = 4.2 + (i % 4) * 0.75;
          phases[i] = (i * 0.67) % (Math.PI * 2);
        }
        const sparkGeo = new THREE.BufferGeometry();
        sparkGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        sparkGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
        sparkGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
        sparksMat = new THREE.ShaderMaterial({
          vertexShader: COASTAL_SPARKS_VERTEX_SHADER,
          fragmentShader: COASTAL_SPARKS_FRAGMENT_SHADER,
          uniforms: {
            uPixelRatio: { value: pixelRatio },
            uTime: { value: shaderTime },
            uScaleComp: { value: 14.0 },
            uSparkGlow: { value: curVecs.sparkGlow },
            uSparkCore: { value: curVecs.sparkCore },
            uOpacity: { value: 1 },
          },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const sparksPts = new THREE.Points(sparkGeo, sparksMat);
        sparksPts.name = 'coastal-sparks';
        spinGroup.add(sparksPts);
        disposables.push(sparkGeo, sparksMat);
      }
    } catch {
      // Headless / offline test environments fall back smoothly to the shader globe & vectors without crashing
    }
  })();

  // 4. Ocean Corridor Arcs + 5 Surface Beacons (rebuilt if homeCoords override changes)
  let arcsMesh: THREE.LineSegments | null = null;
  let arcsGeo: THREE.BufferGeometry | null = null;
  let arcsAttrState: THREE.BufferAttribute | null = null;
  let arcsAttrPrevState: THREE.BufferAttribute | null = null;
  let arcsAttrTransStart: THREE.BufferAttribute | null = null;
  let arcSpans: ArcSpan[] = [];
  const arcsMat = new THREE.ShaderMaterial({
    vertexShader: ARCS_VERTEX_SHADER,
    fragmentShader: ARCS_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uBasePrimary: { value: curVecs.arcBasePrimary },
      uBaseFeeder: { value: curVecs.arcBaseFeeder },
      uFocusColor: { value: curVecs.arcFocus },
      uTailStart: { value: curVecs.arcTailStart },
      uTailEnd: { value: curVecs.arcTailEnd },
      uDimColor: { value: curVecs.arcDim },
      uWaveCrestColor: { value: curVecs.arcWaveCrest },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(arcsMat);

  let nodesMesh: THREE.Points | null = null;
  let nodesGeo: THREE.BufferGeometry | null = null;
  let nodesAttrState: THREE.BufferAttribute | null = null;
  const nodesMat = new THREE.ShaderMaterial({
    vertexShader: NODES_VERTEX_SHADER,
    fragmentShader: NODES_FRAGMENT_SHADER,
    uniforms: {
      uPixelRatio: { value: pixelRatio },
      uScaleComp: { value: 16.0 },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uGlowColor: { value: curVecs.nodeGlow },
      uFocusGlowColor: { value: curVecs.nodeFocusGlow },
      uCoreColor: { value: curVecs.nodeCore },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  disposables.push(nodesMat);

  const rebuildPlacesAndCorridors = () => {
    const resolved = new Map<EarthPlace, { lat: number; lon: number }>();
    for (const spec of EARTH_PLACE_SPECS) {
      resolved.set(spec.id, resolvePlaceLatLon(spec, currentHomeCoords));
    }

    const coordinates = (id: EarthPlace) => {
      const point = resolved.get(id);
      if (!point) throw new Error(`Missing globe coordinates for ${id}`);
      return point;
    };

    // Arcs geometry
    const strands: {
      from: EarthPlace;
      to: EarthPlace;
      points: THREE.Vector3[];
      speed: number;
      phase: number;
      layer: number;
    }[] = [];

    EARTH_CORRIDOR_SPECS.forEach((corridor, idx) => {
      const a = coordinates(corridor.from);
      const b = coordinates(corridor.to);
      const offsets = corridor.primary ? [-0.0032, 0, 0.0032] : [0];
      const segCount = corridor.primary ? 64 : 44;
      const baseSpeed = (corridor.primary ? 0.13 : 0.09) + ((idx * 11) % 5) * 0.014;
      const basePhase = (idx * 0.6180339887) % 1;

      offsets.forEach((offset, sIdx) => {
        const { points } = buildOceanCorridorCurve(a.lat, a.lon, b.lat, b.lon, offset, segCount, corridor.primary);
        strands.push({
          from: corridor.from,
          to: corridor.to,
          points,
          speed: baseSpeed * (1 + sIdx * 0.06),
          phase: (basePhase + sIdx * 0.24) % 1,
          layer: corridor.primary ? 0 : 1,
        });
      });
    });

    const totalVerts = strands.reduce((sum, s) => sum + (s.points.length - 1) * 2, 0);
    const positions = new Float32Array(totalVerts * 3);
    const progresses = new Float32Array(totalVerts);
    const speeds = new Float32Array(totalVerts);
    const phases = new Float32Array(totalVerts);
    const states = new Float32Array(totalVerts);
    const prevStates = new Float32Array(totalVerts);
    const transStarts = new Float32Array(totalVerts).fill(-10);
    const layers = new Float32Array(totalVerts);

    const nextSpans: ArcSpan[] = [];
    let cursor = 0;

    for (const st of strands) {
      const startVert = cursor;
      const segs = st.points.length - 1;
      for (let i = 0; i < segs; i += 1) {
        const p0 = st.points[i];
        const p1 = st.points[i + 1];
        const t0 = i / segs;
        const t1 = (i + 1) / segs;

        positions[cursor * 3] = p0.x;
        positions[cursor * 3 + 1] = p0.y;
        positions[cursor * 3 + 2] = p0.z;
        progresses[cursor] = t0;
        speeds[cursor] = st.speed;
        phases[cursor] = st.phase;
        layers[cursor] = st.layer;
        cursor += 1;

        positions[cursor * 3] = p1.x;
        positions[cursor * 3 + 1] = p1.y;
        positions[cursor * 3 + 2] = p1.z;
        progresses[cursor] = t1;
        speeds[cursor] = st.speed;
        phases[cursor] = st.phase;
        layers[cursor] = st.layer;
        cursor += 1;
      }
      nextSpans.push({ from: st.from, to: st.to, startVert, vertCount: cursor - startVert });
    }

    arcSpans = nextSpans;
    arcsGeo?.dispose();
    arcsGeo = new THREE.BufferGeometry();
    arcsGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    arcsGeo.setAttribute('aProgress', new THREE.BufferAttribute(progresses, 1));
    arcsGeo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    arcsGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    arcsAttrState = new THREE.BufferAttribute(states, 1);
    arcsAttrPrevState = new THREE.BufferAttribute(prevStates, 1);
    arcsAttrTransStart = new THREE.BufferAttribute(transStarts, 1);
    arcsGeo.setAttribute('aState', arcsAttrState);
    arcsGeo.setAttribute('aPrevState', arcsAttrPrevState);
    arcsGeo.setAttribute('aTransStart', arcsAttrTransStart);
    arcsGeo.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));
    arcsGeo.setDrawRange(0, cursor);

    if (!arcsMesh) {
      arcsMesh = new THREE.LineSegments(arcsGeo, arcsMat);
      arcsMesh.name = 'obsidian-ocean-corridors';
      spinGroup.add(arcsMesh);
    } else {
      arcsMesh.geometry = arcsGeo;
    }

    // 5 place beacons
    const count = EARTH_PLACE_SPECS.length;
    const nodePos = new Float32Array(count * 3);
    const nodeSize = new Float32Array(count);
    const nodeState = new Float32Array(count);
    const nodeSeed = new Float32Array(count);

    EARTH_PLACE_SPECS.forEach((spec, idx) => {
      const coords = coordinates(spec.id);
      const v = latLonToVec3(coords.lat, coords.lon, 1.0045);
      nodePos[idx * 3] = v.x;
      nodePos[idx * 3 + 1] = v.y;
      nodePos[idx * 3 + 2] = v.z;
      nodeSize[idx] = spec.kind === 'home' ? 14.0 : 11.0;
      nodeState[idx] = 0;
      nodeSeed[idx] = (idx * 0.23) % 1;
    });

    nodesGeo?.dispose();
    nodesGeo = new THREE.BufferGeometry();
    nodesGeo.setAttribute('position', new THREE.BufferAttribute(nodePos, 3));
    nodesGeo.setAttribute('aSize', new THREE.BufferAttribute(nodeSize, 1));
    nodesAttrState = new THREE.BufferAttribute(nodeState, 1);
    nodesGeo.setAttribute('aState', nodesAttrState);
    nodesGeo.setAttribute('aSeed', new THREE.BufferAttribute(nodeSeed, 1));

    if (!nodesMesh) {
      nodesMesh = new THREE.Points(nodesGeo, nodesMat);
      nodesMesh.name = 'obsidian-place-beacons';
      spinGroup.add(nodesMesh);
    } else {
      nodesMesh.geometry = nodesGeo;
    }
  };

  rebuildPlacesAndCorridors();

  let lastHoverKey: EarthPlace | null = null;
  let lastSelectKey: EarthPlace | null = null;
  const syncInteractionStates = (hoveredId: EarthPlace | null, selectedId: EarthPlace | null) => {
    if (hoveredId === lastHoverKey && selectedId === lastSelectKey) return;
    lastHoverKey = hoveredId;
    lastSelectKey = selectedId;
    const activeId = hoveredId ?? selectedId;

    if (nodesAttrState) {
      const connected = new Set<EarthPlace>();
      if (activeId) {
        for (const span of arcSpans) {
          if (span.from === activeId) connected.add(span.to);
          if (span.to === activeId) connected.add(span.from);
        }
      }
      const arr = nodesAttrState.array as Float32Array;
      EARTH_PLACE_SPECS.forEach((spec, idx) => {
        if (spec.id === activeId) arr[idx] = 4;
        else if (activeId && connected.has(spec.id)) arr[idx] = 1;
        else if (activeId) arr[idx] = 2;
        else arr[idx] = 0;
      });
      nodesAttrState.needsUpdate = true;
    }

    if (arcsAttrState && arcsAttrPrevState && arcsAttrTransStart) {
      const arr = arcsAttrState.array as Float32Array;
      const prevArr = arcsAttrPrevState.array as Float32Array;
      const transArr = arcsAttrTransStart.array as Float32Array;
      let dirty = false;

      for (const span of arcSpans) {
        const nextState = !activeId ? 0 : span.from === activeId || span.to === activeId ? 1 : 2;
        const curState = arr[span.startVert];
        const changed = Math.abs(curState - nextState) > 0.1;
        const end = span.startVert + span.vertCount;
        for (let k = span.startVert; k < end; k += 1) {
          if (changed) {
            prevArr[k] = curState;
            transArr[k] = shaderTime;
            dirty = true;
          }
          arr[k] = nextState;
        }
      }
      arcsAttrState.needsUpdate = true;
      if (dirty) {
        arcsAttrPrevState.needsUpdate = true;
        arcsAttrTransStart.needsUpdate = true;
      }
    }
  };

  const lerpPalette = (alpha: number) => {
    const p = targetPalette;
    const lerpVec = (v: THREE.Vector3, rgb: [number, number, number]) => {
      v.x += (rgb[0] - v.x) * alpha;
      v.y += (rgb[1] - v.y) * alpha;
      v.z += (rgb[2] - v.z) * alpha;
    };
    lerpVec(curVecs.rimInner, p.rimInner);
    lerpVec(curVecs.rimOuter, p.rimOuter);
    lerpVec(curVecs.atmosInner, p.atmosInner);
    lerpVec(curVecs.atmosOuter, p.atmosOuter);
    lerpVec(curVecs.sparkGlow, p.sparkGlow);
    lerpVec(curVecs.sparkCore, p.sparkCore);
    lerpVec(curVecs.arcBasePrimary, p.arcBasePrimary);
    lerpVec(curVecs.arcBaseFeeder, p.arcBaseFeeder);
    lerpVec(curVecs.arcFocus, p.arcFocus);
    lerpVec(curVecs.arcTailStart, p.arcTailStart);
    lerpVec(curVecs.arcTailEnd, p.arcTailEnd);
    lerpVec(curVecs.arcDim, p.arcDim);
    lerpVec(curVecs.arcWaveCrest, p.arcWaveCrest);
    lerpVec(curVecs.nodeGlow, p.nodeGlow);
    lerpVec(curVecs.nodeFocusGlow, p.nodeFocusGlow);
    lerpVec(curVecs.nodeCore, p.nodeCore);
  };

  const tmpLocal = new THREE.Vector3();
  const tmpWorld = new THREE.Vector3();
  const tmpCenter = new THREE.Vector3();
  const tmpNormal = new THREE.Vector3();
  const centerOfHome = new THREE.Vector3();
  const tmpCamDir = new THREE.Vector3();

  return {
    group: root,
    surface: spinGroup,

    grab: (time) => spin.grab(time),
    applyDrag: (dx, dy, time) => spin.drag(dx, dy, time),
    release: (time) => spin.release(time),

    focusPlace(placeId: EarthPlace) {
      const spec = EARTH_PLACE_SPECS.find((p) => p.id === placeId);
      if (!spec) return;
      const coords = resolvePlaceLatLon(spec, currentHomeCoords);
      spin.focus(yawPitchForLatLon(coords.lat, coords.lon));
    },

    resetView() {
      const coords = currentHomeCoords ?? { lat: 23.7, lon: 121.0 };
      spin.focus(yawPitchForLatLon(coords.lat, coords.lon));
    },

    setTheme(theme: Theme) {
      targetPalette = earthPaletteForTheme(theme);
    },

    setHomeCoords(coords?: { lat: number; lon: number } | null) {
      const next =
        coords && Number.isFinite(coords.lat) && Number.isFinite(coords.lon)
          ? { lat: coords.lat, lon: coords.lon }
          : null;
      const changed =
        Math.abs((currentHomeCoords?.lat ?? 23.7) - (next?.lat ?? 23.7)) > 0.05 ||
        Math.abs((currentHomeCoords?.lon ?? 121.0) - (next?.lon ?? 121.0)) > 0.05;
      if (!changed) return;
      currentHomeCoords = next;
      centerOfHome.set(0, 0, 0);
      rebuildPlacesAndCorridors();
    },

    update(dt, _tSec, mode, camera, hoveredId, selectedId, opacity, reduced) {
      const clampedDt = Math.min(0.05, Math.max(0.001, dt));
      if (!reduced) shaderTime += clampedDt;

      lerpPalette(Math.min(1, clampedDt * 5.2));
      syncInteractionStates(hoveredId, selectedId);

      // Update scale-dependent point attenuation relative to camera distance
      root.getWorldPosition(tmpCenter);
      const camDist = Math.max(6, camera.position.distanceTo(tmpCenter));
      const scaleFactor = mode === 'earth-orbit' ? camDist * 0.92 : camDist * 0.72;
      if (sparksMat) {
        sparksMat.uniforms.uTime.value = shaderTime;
        sparksMat.uniforms.uScaleComp.value = scaleFactor;
        sparksMat.uniforms.uOpacity.value = opacity;
      }
      nodesMat.uniforms.uTime.value = shaderTime;
      nodesMat.uniforms.uScaleComp.value = scaleFactor * 1.15;
      nodesMat.uniforms.uOpacity.value = mode === 'earth-orbit' ? opacity : opacity * 0.55;

      arcsMat.uniforms.uTime.value = shaderTime;
      arcsMat.uniforms.uOpacity.value = mode === 'earth-orbit' ? opacity : opacity * 0.65;

      earthMat.uniforms.uOpacity.value = opacity;
      atmosMat.uniforms.uOpacity.value = opacity;
      if (coastlinesMat) coastlinesMat.opacity = 0.78 * opacity;
      if (riversMat) riversMat.opacity = 0.44 * opacity;

      spin.step(clampedDt, mode === 'cosmos', !hoveredId && !selectedId, reduced);
      spinGroup.rotation.set(spin.pitch, spin.yaw, 0, 'XYZ');
      spinGroup.updateMatrixWorld();
      const m = spinGroup.matrixWorld.elements;
      const bearing = Math.atan2(m[8], m[10]);
      sunDirection.set(
        0.884 * Math.sin(bearing - 0.837) - 0.23,
        0.64 + 0.252 * Math.cos(bearing - 0.7),
        0.186 + 0.258 * Math.cos(bearing),
      );
    },

    homePoint(out) {
      const p = currentHomeCoords ?? { lat: 23.7, lon: 121.0 };
      if (!centerOfHome.lengthSq()) centerOfHome.copy(latLonToVec3(p.lat, p.lon, 1.008));
      return out.copy(centerOfHome).applyMatrix4(spinGroup.matrixWorld);
    },
    projectPlaces(camera, width, height) {
      spinGroup.getWorldPosition(tmpCenter);
      return EARTH_PLACE_SPECS.map((spec) => {
        const coords = resolvePlaceLatLon(spec, currentHomeCoords);
        const v = latLonToVec3(coords.lat, coords.lon, 1.005);
        tmpLocal.copy(v);
        tmpWorld.copy(tmpLocal).applyMatrix4(spinGroup.matrixWorld);

        tmpNormal.copy(tmpWorld).sub(tmpCenter).normalize();
        tmpCamDir.copy(camera.position).sub(tmpWorld).normalize();
        const facing = tmpNormal.dot(tmpCamDir);

        tmpWorld.project(camera);
        return {
          id: spec.id,
          x: (tmpWorld.x * 0.5 + 0.5) * width,
          y: (-tmpWorld.y * 0.5 + 0.5) * height,
          visible: facing > 0.08 && tmpWorld.z < 1,
          facing,
          lat: coords.lat,
          lon: coords.lon,
        };
      });
    },

    dispose() {
      lifetime.disposed = true;
      arcsGeo?.dispose();
      nodesGeo?.dispose();
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
