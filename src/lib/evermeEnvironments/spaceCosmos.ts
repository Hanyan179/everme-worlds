import { createGalaxy } from './landscapes/saturn';
import { disposeScene } from './landscapes/common';
import { createCometBody } from './cometBody';
import { createCometFlight } from './cometFlight';
import type { CometFleet } from '@/lib/cometFleet';
import * as THREE from 'three';
import type { EvermeLandmarkKey } from '@/lib/evermeWorld';
import type { WorldId } from '@everme/api-types';
import { currentTheme, onTheme } from '@/lib/theme';
import { createObsidianEarth } from './obsidianEarth';
import { getEarthHomeCoords, getEarthOrbitFocus, getEarthOrbitHover } from '@/store/evermeStage';
import { GLSL_NOISE, type SharedClimateUniforms } from './climate';

/** Four independent celestial destinations, shared by the star map and space views.
 * Earth uses Natural Earth 1:50m obsidian vector coasts, ocean light corridors, and theme rim glow.
 */
export function createSpaceCosmos(shared: SharedClimateUniforms, pixelRatio: number) {
  const root = new THREE.Group();
  const disposables: { dispose(): void }[] = [];

  const bodyWeights: Record<WorldId, number> = {
    earth: 0,
    comet: 0,
    saturn: 0,
    blackhole: 0,
  };

  /* ── 1. 矢量黑曜石地球：Natural Earth 1:50m 海岸线 + 海洋光轨 + 主题光谱边缘光 ── */
  const obsidianEarth = createObsidianEarth(pixelRatio, currentTheme(), getEarthHomeCoords());
  const earthGroup = obsidianEarth.group;
  root.add(earthGroup);
  const stopThemeSub = onTheme((theme) => {
    obsidianEarth.setTheme(theme);
  });

  /* The comet shares the same sky; its ice nucleus and two tails remain intact. */
  const cometGroup = new THREE.Group();
  let flight: ReturnType<typeof createCometFlight> | undefined;
  const body = createCometBody(shared.u_time, pixelRatio);
  const { cometHeadGroup, cometUniforms } = body;
  cometHeadGroup.position.set(-3.4, 2.35, 1.1);
  disposables.push(body);
  cometGroup.add(cometHeadGroup);
  root.add(cometGroup);

  // One luminous spiral links the sky map, the archive and the journey.
  const saturnGroup = new THREE.Group();
  const ringOpacity = { value: 0 };
  const rings = createGalaxy(shared.u_time, ringOpacity, true);
  rings.scale.setScalar(9.49);
  saturnGroup.add(rings);
  root.add(saturnGroup);
  disposables.push({ dispose: () => disposeScene(rings) });

  /* ── 4. 冬雪：IMAX 级卡冈图雅黑洞（HDR 光子环 + 无缝相对论吸积盘泛光） ── */
  const blackholeGroup = new THREE.Group();
  const bhTilt = new THREE.Group();
  bhTilt.rotation.set(0.24, 0.0, -0.18);
  const blackholeUniforms = {
    u_time: shared.u_time,
    u_opacity: { value: 0 },
  };

  const ehGeo = new THREE.SphereGeometry(2.68, 64, 48);
  const ehMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: blackholeUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      uniform float u_opacity;
      void main() {
        if (u_opacity < 0.01) discard;
        float ndv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
        float photonRing = pow(1.0 - ndv, 9.5) * 1.8 + pow(1.0 - ndv, 24.0) * 3.4;
        vec3 col = mix(vec3(0.001, 0.002, 0.004), vec3(1.15, 1.85, 1.95), clamp(photonRing, 0.0, 2.2));
        gl_FragColor = vec4(col, u_opacity);
      }
    `,
  });
  bhTilt.add(new THREE.Mesh(ehGeo, ehMat));
  disposables.push(ehGeo, ehMat);

  const diskGeo = new THREE.RingGeometry(2.85, 8.7, 144, 14);
  const diskMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: blackholeUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      void main() {
        vLocal = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vLocal;
      uniform float u_time;
      uniform float u_opacity;
      ${GLSL_NOISE}

      void main() {
        if (u_opacity < 0.01) discard;
        float r = length(vLocal.xy);
        float t = clamp((r - 2.85) / (8.7 - 2.85), 0.0, 1.0);
        float ang = atan(vLocal.y, vLocal.x);

        float swirl = log(max(r, 0.5)) * 3.6 - u_time * (1.15 - t * 0.65);
        float cs = cos(swirl);
        float sn = sin(swirl);
        vec2 rotP = mat2(cs, -sn, sn, cs) * (vLocal.xy * 0.44);
        float turb = evFbm2(rotP * 1.45 + vec2(t * 2.2, -u_time * 0.14));
        float rings = 0.55 + 0.45 * sin(t * 26.0 - turb * 4.0);

        float edge = smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.65);
        float doppler = clamp(0.75 - cos(ang) * 0.52, 0.3, 1.55);

        vec3 hotInner = vec3(1.25, 1.85, 2.0);
        vec3 midTeal = vec3(0.277, 0.698, 1.126);
        vec3 outerLilac = vec3(0.661, 0.452, 1.06);
        vec3 col = mix(hotInner, midTeal, smoothstep(0.0, 0.45, t));
        col = mix(col, outerLilac, smoothstep(0.35, 0.95, t) * (0.45 + 0.55 * max(cos(ang), 0.0)));

        float alpha = edge * rings * (0.45 + turb * 0.65) * doppler * 0.85 * u_opacity;
        gl_FragColor = vec4(col * doppler, alpha);
      }
    `,
  });
  const diskMesh = new THREE.Mesh(diskGeo, diskMat);
  diskMesh.rotation.x = Math.PI * 0.5;
  bhTilt.add(diskMesh);
  disposables.push(diskGeo, diskMat);

  const lensGeo = new THREE.RingGeometry(2.74, 4.35, 128, 8);
  const lensMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: blackholeUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vLocal;
      uniform float u_time;
      uniform float u_opacity;
      ${GLSL_NOISE}

      void main() {
        if (u_opacity < 0.01) discard;
        float r = length(vLocal);
        float t = clamp((r - 2.74) / (4.35 - 2.74), 0.0, 1.0);
        float ang = atan(vLocal.y, vLocal.x);
        float verticalArc = pow(abs(sin(ang)), 1.25);
        float upperBoost = vLocal.y > 0.0 ? 1.15 : 0.72;
        float turb = evFbm2(vLocal * 0.65 + vec2(-u_time * 0.16, u_time * 0.08));
        float fade = smoothstep(0.0, 0.14, t) * pow(1.0 - t, 1.9);
        vec3 col = mix(vec3(1.2, 1.75, 1.9), vec3(0.24, 0.85, 0.92), t);
        float alpha = fade * verticalArc * upperBoost * (0.55 + turb * 0.55) * 0.78 * u_opacity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const lensMesh = new THREE.Mesh(lensGeo, lensMat);
  lensMesh.position.z = -0.15;
  bhTilt.add(lensMesh);
  disposables.push(lensGeo, lensMat);

  blackholeGroup.add(bhTilt);
  root.add(blackholeGroup);

  const bodyGroups: Record<WorldId, THREE.Group> = {
    earth: earthGroup,
    comet: cometGroup,
    saturn: saturnGroup,
    blackhole: blackholeGroup,
  };

  // One composition at different depths, not four equally sized tiles. Positions are
  // relative to the visible camera frustum so narrow screens cannot expand the viewport.
  // x, y, depth, projected radius (fraction of viewport height).
  const wideLayout: Record<WorldId, [number, number, number, number]> = {
    earth: [0.32, 0.66, 3, 0.215],
    saturn: [0.76, 0.48, -10, 0.072],
    blackhole: [0.55, 0.25, -25, 0.039],
    comet: [0.79, 0.17, -14, 0.022],
  };
  const narrowLayout: typeof wideLayout = {
    earth: [0.32, 0.69, 3, 0.145],
    saturn: [0.76, 0.46, -10, 0.047],
    blackhole: [0.22, 0.32, -25, 0.029],
    comet: [0.69, 0.25, -14, 0.014],
  };
  const bodyRadii: Record<WorldId, number> = { earth: 4.55, saturn: 3.25, blackhole: 2.68, comet: 1.2 };
  const targetPosition = new THREE.Vector3();
  const targetSize = new THREE.Vector3();
  const anchor = new THREE.Vector3();
  let initialized = false;
  const update = (
    dt: number,
    tSec: number,
    world: WorldId | 'universe',
    spaceVisibility: number,
    camera: THREE.PerspectiveCamera,
    fleet?: CometFleet,
    inspection = 0,
  ) => {
    root.visible = spaceVisibility > 0.01;
    if (!root.visible) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rate = reduced || !initialized ? 1 : Math.min(1, dt * 4.5);
    const narrow = document.documentElement.clientWidth < 768;
    const layout = narrow ? narrowLayout : wideLayout;
    (['earth', 'comet', 'saturn', 'blackhole'] as const).forEach((s) => {
      const target = world === 'universe' || s === world ? 1 : 0;
      bodyWeights[s] += (target - bodyWeights[s]) * rate;
      const w = bodyWeights[s] * spaceVisibility;
      const grp = bodyGroups[s];
      grp.visible = w > 0.01;
      if (world === 'universe') {
        const [x, y, z, radius] = layout[s];
        const halfHeight = ((narrow ? 32.5 : 28) - z) * Math.tan(THREE.MathUtils.degToRad(21));
        const scale = (radius * 2 * halfHeight) / bodyRadii[s];
        targetSize.setScalar(scale);
        targetPosition.set((x - 0.5) * 2 * halfHeight * camera.aspect, (0.5 - y) * 2 * halfHeight, z);
        // Keep the comet's actual nucleus at the chosen point, rather than its group origin.
        if (s === 'comet') targetPosition.addScaledVector(cometHeadGroup.position, -scale);
      } else if (world === 'earth') {
        targetSize.setScalar(narrow ? 0.86 : 1.0);
        targetPosition.set(0, narrow ? 0.35 : 0, 0);
      } else if (narrow && world === 'comet' && fleet) {
        targetSize.setScalar(0.82);
        targetPosition.set(-0.55, 3.32, 0);
      } else {
        targetSize.setScalar(narrow ? 0.66 : 0.95);
        targetPosition.set(narrow ? 1.8 : 3, narrow ? -1.8 : 0, 0);
      }
      grp.scale.lerp(targetSize, rate);
      grp.position.lerp(targetPosition, rate);
    });
    initialized = true;

    const earthOpacity = bodyWeights.earth * spaceVisibility;
    obsidianEarth.setHomeCoords(getEarthHomeCoords());
    if (earthOpacity > 0.005) {
      obsidianEarth.update(
        dt,
        tSec,
        world === 'earth' ? 'earth-orbit' : 'cosmos',
        camera,
        getEarthOrbitHover(),
        getEarthOrbitFocus(),
        earthOpacity,
        reduced,
      );
    }

    cometUniforms.u_opacity.value = bodyWeights.comet * spaceVisibility;
    ringOpacity.value = bodyWeights.saturn * spaceVisibility;
    blackholeUniforms.u_opacity.value = bodyWeights.blackhole * spaceVisibility;

    cometHeadGroup.position.y = 2.35 + Math.sin(tSec * 0.55) * 0.16;
    if (world === 'comet' && fleet) {
      if (!flight) {
        flight = createCometFlight(cometUniforms);
        cometGroup.add(flight.group);
      }
      flight.group.visible = true;
      flight.group.position.copy(cometHeadGroup.position);
      flight.update(fleet, tSec, dt, reduced, narrow, inspection);
    } else if (flight) {
      cometGroup.remove(flight.group);
      flight.dispose();
      flight = undefined;
    }
  };

  const bodyAt = (key: EvermeLandmarkKey): WorldId => {
    switch (key) {
      case 'about':
        return 'earth';
      case 'works':
        return 'comet';
      case 'setup':
        return 'saturn';
      default:
        return 'blackhole';
    }
  };
  return {
    group: root,
    update,
    bodyAt(id: WorldId) {
      return id === 'comet' ? cometHeadGroup : bodyGroups[id];
    },
    get flight() {
      return flight;
    },
    anchorFor: (key: EvermeLandmarkKey, center = false) => {
      const id = bodyAt(key);
      const group = bodyGroups[id];
      anchor.copy(group.position);
      if (id === 'comet') anchor.addScaledVector(cometHeadGroup.position, group.scale.y);
      if (center) return anchor;
      const below = id === 'earth' ? 4.7 : id === 'saturn' ? 4.9 : id === 'blackhole' ? 3.8 : 1.7;
      anchor.y -= below * group.scale.y;
      return anchor;
    },
    dispose: () => {
      stopThemeSub();
      obsidianEarth.dispose();
      flight?.dispose();
      for (const d of disposables) d.dispose();
    },
    earth: obsidianEarth,
  };
}
