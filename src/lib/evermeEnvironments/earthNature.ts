import {grid,terrainGeometry} from './landscapes/terrain';
import * as THREE from 'three';
import {
  GLSL_APPLY_FOG,
  GLSL_MOUNTAIN_SHADE,
  GLSL_NOISE,
  GLSL_SKY_EVAL,
  fbm2Cpu,
  hash1,
  type SharedClimateUniforms,
} from './climate';

// The original summer meadow, also used as the project catalog backdrop.
export function prairieHeightAt(x: number, z: number): number {
  const roll =
    Math.sin(x * 0.13 + z * 0.07) * 1.15 +
    Math.cos(z * 0.15 - x * 0.06) * 0.85 +
    fbm2Cpu(x * 0.11 + 4.1, z * 0.11 - 2.3, 3) * 1.2;
  const rightHill = Math.exp(-((x - 10.5) ** 2 * 0.012 + (z + 10.0) ** 2 * 0.015)) * 2.8;
  return roll + rightHill - 4.15;
}

export function prairieTerrain(summerLight=false){
  const hill=grid(140,26,-94,124,108,prairieHeightAt,4);
  const bladeCount=8500;
  const blades=new Float32Array(bladeCount*16);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < bladeCount; i++) {
    const gx = -22.0 + hash1(i * 1.73 + 0.1) * 48.0;
    const gz = -26.0 + hash1(i * 4.19 + 0.5) * 35.0;
    const h = prairieHeightAt(gx, gz);
    const sc = 0.65 + hash1(i * 8.31) * 0.85;
    dummy.position.set(gx, h - 0.06, gz);
    dummy.rotation.set(0, hash1(i * 6.13) * Math.PI * 2, 0);
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    dummy.matrix.toArray(blades,i*16);
  }
  const ridge=grid(130,-31,-65,summerLight?221:96,summerLight?67:36,(gx,gz)=>{
    const r1 = Math.pow(1.0 - Math.abs(fbm2Cpu(gx * 0.08 + 2.1, gz * 0.08 - 1.4, 3) * 2.0 - 1.0), 1.8);
    const p1 = Math.exp(-((gx - 18.0) ** 2 * 0.003 + (gz + 52.0) ** 2 * 0.008)) * 12.5;
    const p2 = Math.exp(-((gx + 16.0) ** 2 * 0.004 + (gz + 50.0) ** 2 * 0.01)) * 8.2;
    const envFade = Math.max(0, 1.0 - Math.abs(gz + 48.0) / 17.0);
    const grove=summerLight?.86*(fbm2Cpu(gx*.577,gz*.52,4)-.5):0;
    return -4.8 + envFade * (p1 + p2 + r1 * 4.2+grove);
  },6);
  return {hill,ridge,blades,summerLight};
}
export function createPrairieEnvironment(shared:SharedClimateUniforms,data=prairieTerrain()){
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];

  // 广阔草原地平线底座（超大尺度 + 无缝远雾融入天际）
  const hillGeo=terrainGeometry(data.hill);

  const hillMat = new THREE.ShaderMaterial({
    uniforms: shared,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      uniform vec3 u_ambientColor;
      uniform vec3 u_groundBase;
      uniform vec3 u_groundHighlight;
      uniform float u_snowCover;
      ${GLSL_NOISE}
      ${GLSL_SKY_EVAL}
      ${GLSL_APPLY_FOG}

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 L = normalize(u_sunDir);
        float windWave = sin(vWorldPos.x * 0.35 - u_time * 1.45 + vWorldPos.z * 0.22) * 0.5 + 0.5;
        float patchNoise = evFbm2(vWorldPos.xz * 0.24);

        vec3 meadow = mix(evToLinear(u_groundBase), evToLinear(u_groundHighlight), clamp(patchNoise * 0.62 + windWave * 0.38, 0.0, 1.0));
        vec3 snowDrift = mix(evToLinear(vec3(0.56, 0.68, 0.80)), evToLinear(vec3(0.90, 0.95, 0.99)), smoothstep(0.15, 0.85, patchNoise));
        vec3 surface = mix(meadow, snowDrift, u_snowCover * 0.96);

        float ndl = max(dot(N, L), 0.0);
        float hemi = 0.5 + 0.5 * N.y;
        vec3 light = evToLinear(u_ambientColor) * (0.58 + 0.45 * hemi) + evToLinear(u_sunColor) * ndl * 0.92;
        light += vec3(0.06, 0.35, 0.32) * u_auroraStrength * 0.32;

        vec3 col = evApplyFog(surface * light, vWorldPos, cameraPosition, 0.024);
        // 远景地平线无缝融入实时天光，无生硬平边
        float dFar = length(vWorldPos.xz - cameraPosition.xz);
        vec3 viewD = normalize(vWorldPos - cameraPosition);
        col = mix(col, evSampleEarthSky(vec3(viewD.x, 0.015, viewD.z), false), smoothstep(42.0, 88.0, dFar));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  group.add(new THREE.Mesh(hillGeo, hillMat));
  disposables.push(hillGeo, hillMat);

  // 8,500 株纤细丝滑 3D 风吹草浪（全幅左至右覆盖，无光秃山坡，不遮挡左侧文字）
  const bladeGeo = new THREE.PlaneGeometry(0.085, 0.78, 1, 4);
  bladeGeo.translate(0, 0.39, 0);
  const bp = bladeGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const yRatio = bp.getY(i) / 0.78;
    bp.setX(i, bp.getX(i) * (1.0 - yRatio * 0.88));
    bp.setZ(i, yRatio * yRatio * 0.12);
  }
  bladeGeo.computeVertexNormals();

  const bladeMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: shared,
    vertexShader: /* glsl */ `
      varying float vTip;
      varying float vSeed;
      varying vec3 vWorldPos;
      uniform float u_time;
      uniform float u_snowCover;

      void main() {
        float yFrac = clamp(position.y / 0.78, 0.0, 1.0);
        vTip = yFrac;
        vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        vSeed = fract(sin(dot(instPos.xz, vec2(12.9898, 78.233))) * 43758.5453);

        float gust = sin(instPos.x * 0.34 - u_time * 2.1 + instPos.z * 0.22) * 0.44
                   + sin(instPos.x * 0.72 - u_time * 3.0 + vSeed * 6.0) * 0.15;
        vec3 local = position;
        local.y *= mix(1.0, 0.48, u_snowCover);
        local.x += gust * yFrac * yFrac * 0.65;
        local.z += gust * yFrac * yFrac * 0.22;

        vec4 wp = modelMatrix * instanceMatrix * vec4(local, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vTip;
      varying float vSeed;
      varying vec3 vWorldPos;
      uniform vec3 u_sunDir;
      uniform vec3 u_sunColor;
      uniform vec3 u_ambientColor;
      uniform vec3 u_groundBase;
      uniform vec3 u_groundHighlight;
      uniform vec3 u_blossomColor;
      uniform vec3 u_skyHorizon;
      uniform float u_snowCover;
      uniform float u_blossomStrength;
      ${GLSL_NOISE}
      ${GLSL_APPLY_FOG}

      void main() {
        vec3 col = mix(evToLinear(u_groundBase) * 0.75, evToLinear(u_groundHighlight) * 1.2, pow(vTip, 1.35));
        float flower = smoothstep(0.84, 0.96, vSeed) * smoothstep(0.55, 1.0, vTip) * u_blossomStrength;
        col = mix(col, evToLinear(u_blossomColor), flower * 0.85);
        col = mix(col, evToLinear(vec3(0.78, 0.88, 0.96)), u_snowCover * (0.55 + 0.45 * vTip));

        vec3 sunL = evToLinear(u_sunColor);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float backLit = pow(max(dot(-V, normalize(u_sunDir)), 0.0), 3.4) * vTip;
        vec3 lit = col * (evToLinear(u_ambientColor) * 0.9 + sunL * (0.45 + 0.55 * vTip)) + sunL * backLit * 0.42;

        lit = evApplyFog(lit, vWorldPos, cameraPosition, 0.025);
        gl_FragColor = vec4(lit, 1.0);
      }
    `,
  });

  const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, data.blades.length/16);
  blades.instanceMatrix.array.set(data.blades);
  blades.instanceMatrix.needsUpdate = true;
  group.add(blades);
  disposables.push(bladeGeo, bladeMat,blades);

  // 远景薄雾连山剪影（视觉串联 /blog 的层峦与 /library 的海湾，移除上游违和大圆环罗盘）
  const farRidgeGeo=terrainGeometry(data.ridge);
  const {summerLight}=data;
  const farRidgeMat = new THREE.ShaderMaterial({
    uniforms: shared,
    defines:summerLight?{SUMMER_LIGHT:1}:{},
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      uniform vec3 u_sunDir;
      uniform vec3 u_sunColor;
      uniform vec3 u_ambientColor;
      uniform vec3 u_groundBase;
      uniform vec3 u_groundHighlight;
      uniform vec3 u_rockColor;
      uniform vec3 u_skyHorizon;
      uniform float u_snowCover;
      uniform float u_auroraStrength;
      ${GLSL_NOISE}
      ${GLSL_APPLY_FOG}
      ${GLSL_MOUNTAIN_SHADE}

      void main() {
        vec3 col = evShadeStylizedMountain(
          vWorldPos,
          vNormalW,
          cameraPosition,
          u_sunDir,
          u_sunColor,
          u_ambientColor,
          u_skyHorizon,
          u_groundBase,
          u_groundHighlight,
          u_rockColor,
          u_snowCover,
          u_auroraStrength,
          4.5,
          0.022
        );
        #ifdef SUMMER_LIGHT
          float mottled=evFbm2(vWorldPos.xz*.45+vWorldPos.y*.39);
          float light=dot(normalize(vNormalW),normalize(vec3(.84,.71,-.42)));
          float scatter=evNoise2(vWorldPos.xz*2.21);
          vec3 shade=mix(vec3(.078,.373,.431),vec3(.528,.711,.418),smoothstep(-.14,1.17,light+mottled*.76-.317));
          shade+=.09*(scatter-.5)+.216*(mottled-.5);
          shade+=vec3(.102,.071,.026)*smoothstep(.59,.73,mottled+.19*light)*smoothstep(.27,.66,scatter);
          col=mix(col,mix(shade,vec3(.635,.849,.932),smoothstep(29.,91.,distance(cameraPosition,vWorldPos))),.776);
        #endif
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  group.add(new THREE.Mesh(farRidgeGeo, farRidgeMat));
  disposables.push(farRidgeGeo, farRidgeMat);

  return {
    group,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
