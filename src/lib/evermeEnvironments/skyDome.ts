import * as THREE from 'three';
import { GLSL_NOISE, GLSL_SKY_EVAL, type SharedClimateUniforms } from './climate';

/**
 * 全站 3D 天空与深空双态穹顶（线性 HDR 输出，匹配 ACESFilmic + UnrealBloomPass）
 *   + 冬雪 3D 体积翡翠极光绸带
 *   + 星球 ↔ 地球穿越云雾散射幕
 */
export function createSkyAndAtmosphere(shared: SharedClimateUniforms) {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];

  const domeGeo = new THREE.SphereGeometry(148, 56, 36);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: shared,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      varying vec2 vScreenUv;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        vec4 clip = projectionMatrix * viewMatrix * wp;
        vScreenUv = (clip.xy / max(clip.w, 0.0001)) * 0.5 + 0.5;
        gl_Position = clip;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldDir;
      varying vec2 vScreenUv;
      ${GLSL_NOISE}
      ${GLSL_SKY_EVAL}

      void main() {
        vec3 d = normalize(vWorldDir);

        // A continuous dust river connects the foreground Earth and distant destinations.
        // Low luminance and broad falloff retain the quiet, deep-space character.
        vec3 spaceCol = vec3(0.003, 0.006, 0.012);
        float bandAxis = d.y * 1.5 - d.x * 0.7 + 0.10;
        float neb = evFbm2(d.xy * 3.2 + d.z * 1.6);
        float wisps = evFbm2(d.xy * 9.0 + d.z * 3.0);
        float galacticBand = exp(-pow(bandAxis + (neb - 0.5) * 0.22, 2.0) * 10.0);
        float dust = smoothstep(0.25, 0.82, neb * 0.72 + wisps * 0.28);
        vec3 haze = mix(vec3(0.017, 0.040, 0.065), vec3(0.041, 0.037, 0.055), smoothstep(-0.3, 0.6, d.x));
        spaceCol += haze * galacticBand * (0.22 + dust * 0.78);
        spaceCol *= 1.0 - smoothstep(0.50, 0.69, wisps) * galacticBand * 0.32;

        vec3 sGrid1 = d * 72.0;
        vec3 sCell1 = floor(sGrid1);
        float sr1 = evHash31(sCell1);
        if (sr1 > 0.968) {
          vec3 off1 = vec3(evHash31(sCell1 + 1.7), evHash31(sCell1 + 5.3), evHash31(sCell1 + 9.1)) * 0.6 + 0.2;
          float sd1 = length(fract(sGrid1) - off1);
          float tw1 = 0.72 + 0.28 * sin(u_time * (1.3 + sr1 * 2.5) + sr1 * 50.0);
          spaceCol += mix(vec3(0.74, 0.86, 1.0), vec3(1.0, 0.9, 0.72), fract(sr1 * 43.0))
                    * smoothstep(0.13, 0.015, sd1) * tw1 * 1.25;
        }
        vec3 sGrid2 = d * 145.0;
        vec3 sCell2 = floor(sGrid2);
        float sr2 = evHash31(sCell2);
        if (sr2 > 0.972) {
          float sd2 = length(fract(sGrid2) - 0.5);
          spaceCol += vec3(0.58, 0.72, 0.95) * smoothstep(0.16, 0.025, sd2) * 0.45;
        }

        spaceCol = pow(max(spaceCol, vec3(0.0)), vec3(0.65));
        vec3 earthCol = evSampleEarthSky(d, true);

        if (u_zenithCalm > 0.01) {
          vec3 calmSky = mix(
            evToLinear(u_spaceBg) * 1.1,
            evToLinear(u_skyZenith) * 0.85
              + evToLinear(u_skyHorizon) * 0.16 * smoothstep(0.35, 1.0, vScreenUv.x) * smoothstep(0.72, 0.0, vScreenUv.y),
            0.72
          );
          earthCol = mix(earthCol, calmSky, u_zenithCalm);
        }

        float leftCalm = smoothstep(0.58, 0.02, vScreenUv.x) * (1.0 - u_spaceMix) * (1.0 - u_zenithCalm * 0.6);
        float topCalm = smoothstep(0.74, 0.99, vScreenUv.y) * (1.0 - u_spaceMix);
        earthCol *= 1.0 - leftCalm * 0.36 - topCalm * 0.22;

        vec3 finalCol = mix(earthCol, spaceCol, clamp(u_spaceMix, 0.0, 1.0));
        gl_FragColor = vec4(finalCol, 1.0);
      }
    `,
  });
  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  domeMesh.renderOrder = -10;
  group.add(domeMesh);
  disposables.push(domeGeo, domeMat);

  const auroraGroup = new THREE.Group();
  const auroraUniforms = {
    u_time: shared.u_time,
    u_auroraStrength: shared.u_auroraStrength,
    u_spaceMix: shared.u_spaceMix,
    u_zenithCalm: shared.u_zenithCalm,
  };
  const auroraMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: auroraUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      uniform float u_time;
      void main() {
        vUv = uv;
        vec3 p = position;
        float wave = sin(p.x * 0.12 + u_time * 0.42 + p.z * 0.08) * 2.4
                   + cos(p.x * 0.22 - u_time * 0.31) * 1.15;
        p.z += wave;
        p.y += sin(p.x * 0.09 + u_time * 0.28) * 1.2 * uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float u_time;
      uniform float u_auroraStrength;
      uniform float u_spaceMix;
      uniform float u_zenithCalm;
      ${GLSL_NOISE}

      void main() {
        float vis = u_auroraStrength * (1.0 - u_spaceMix) * (1.0 - u_zenithCalm * 0.75);
        if (vis < 0.01) discard;

        float rays = evFbm2(vec2(vUv.x * 11.0 + u_time * 0.09, vUv.y * 1.6 - u_time * 0.05));
        float fineRays = sin(vUv.x * 58.0 + rays * 6.0 + u_time * 0.8) * 0.5 + 0.5;
        float intensity = smoothstep(0.28, 0.88, rays * 0.72 + fineRays * 0.28);

        float vFade = smoothstep(0.0, 0.18, vUv.y) * pow(1.0 - vUv.y, 1.65);
        float hFade = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);

        vec3 colBottom = vec3(0.05, 0.92, 0.58);
        vec3 colMid = vec3(0.05, 0.58, 0.86);
        vec3 colTop = vec3(0.28, 0.16, 0.88);
        vec3 col = mix(colBottom, colMid, smoothstep(0.1, 0.52, vUv.y));
        col = mix(col, colTop, smoothstep(0.48, 0.92, vUv.y));

        float alpha = intensity * vFade * hFade * vis * 0.42;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const ribbonSpecs = [
    { x: 6, y: 17, z: -50, w: 68, h: 16, rotY: -0.18 },
    { x: 18, y: 21, z: -64, w: 78, h: 19, rotY: -0.3 },
    { x: -6, y: 15, z: -58, w: 54, h: 14, rotY: -0.06 },
  ];
  for (const r of ribbonSpecs) {
    const geo = new THREE.PlaneGeometry(r.w, r.h, 64, 10);
    const mesh = new THREE.Mesh(geo, auroraMat);
    mesh.position.set(r.x, r.y, r.z);
    mesh.rotation.y = r.rotY;
    mesh.renderOrder = -6;
    auroraGroup.add(mesh);
    disposables.push(geo);
  }
  group.add(auroraGroup);
  disposables.push(auroraMat);

  const veilUniforms = {
    u_time: shared.u_time,
    u_veil: { value: 0 },
    u_horizon: shared.u_skyHorizon,
    u_mid: shared.u_skyMid,
  };
  const veilGeo = new THREE.PlaneGeometry(4, 4);
  const veilMat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: veilUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float u_time;
      uniform float u_veil;
      uniform vec3 u_horizon;
      uniform vec3 u_mid;
      ${GLSL_NOISE}

      void main() {
        if (u_veil < 0.005) discard;
        vec2 p = vUv * 2.0 - 1.0;
        float radial = smoothstep(1.45, 0.15, length(p * vec2(0.85, 1.05)));
        float wisps = evFbm2(vUv * 4.2 + vec2(u_time * 0.45, -u_time * 0.25));
        float wisps2 = evFbm2(vUv * 8.0 - vec2(u_time * 0.3, u_time * 0.18));
        float cloud = smoothstep(0.22, 0.85, wisps * 0.65 + wisps2 * 0.35);
        vec3 col = mix(evToLinear(u_mid) * 0.72, evToLinear(u_horizon) * 0.92, cloud * 0.65 + radial * 0.35);
        float alpha = u_veil * (0.42 + cloud * 0.58) * (0.65 + radial * 0.35);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.78));
      }
    `,
  });
  const veilMesh = new THREE.Mesh(veilGeo, veilMat);
  veilMesh.frustumCulled = false;
  veilMesh.renderOrder = 99;
  disposables.push(veilGeo, veilMat);

  return {
    group,
    domeMesh,
    auroraGroup,
    veilMesh,
    veilUniforms,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
