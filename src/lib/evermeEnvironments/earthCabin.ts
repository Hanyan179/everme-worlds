import * as THREE from 'three';
import type { EvermeSeason } from '@/lib/evermeWorld';
import {
  GLSL_APPLY_FOG,
  GLSL_MOUNTAIN_SHADE,
  GLSL_NOISE,
  GLSL_SKY_EVAL,
  fbm2Cpu,
  hash1,
  type SharedClimateUniforms,
} from './climate';
import {
  createBlossomCardTexture,
  createDeskScreenTexture,
  createLeafCardTexture,
  createLinenTextures,
  createOpenBookTexture,
  createPlasterTextures,
  createWallArtTexture,
  createWaterNormalTexture,
  createWoodTextures,
} from './pbrTextures';

/** An interpreted coastal studio for writing, interaction design and voice work. */
function headlandHeightAt(x: number, z: number): number {
  const r1 = Math.pow(1.0 - Math.abs(fbm2Cpu(x * 0.085 + 2.3, z * 0.085 - 1.4, 4) * 2.0 - 1.0), 1.9);
  const r2 = Math.pow(1.0 - Math.abs(fbm2Cpu(x * 0.21 - 1.1, z * 0.21 + 3.2, 3) * 2.0 - 1.0), 2.0);
  const rightHeadland = Math.exp(-((x - 10.2) ** 2 * 0.0085 + (z + 34.0) ** 2 * 0.012)) * 5.6;
  const farAlpine = Math.exp(-((x - 20.0) ** 2 * 0.0045 + (z + 48.0) ** 2 * 0.008)) * 8.4;
  const leftRange = Math.exp(-((x + 17.5) ** 2 * 0.0038 + (z + 52.0) ** 2 * 0.006)) * 7.8;
  const centerDistant = Math.exp(-((x + 1.5) ** 2 * 0.006 + (z + 64.0) ** 2 * 0.007)) * 6.8;
  const env = rightHeadland + farAlpine + leftRange + centerDistant;
  return env + (r1 * 2.6 + r2 * 1.1) * Math.min(1.2, 0.18 + env * 0.12) - 2.35;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 0, size * 0.5, size * 0.5, size * 0.5);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.28, 'rgba(255, 240, 214, 0.42)');
    g.addColorStop(0.65, 'rgba(255, 210, 150, 0.08)');
    g.addColorStop(1.0, 'rgba(255, 200, 140, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCabinEnvironment(shared: SharedClimateUniforms) {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];

  /* ── A. 程序化高清 PBR 纹理资产 ── */
  const walnutTex = createWoodTextures('walnut', 2, 2);
  const oakTex = createWoodTextures('oak', 1.4, 1.4);
  const weatheredTex = createWoodTextures('weathered', 2, 4);
  const plasterTex = createPlasterTextures();
  const linenTex = createLinenTextures();
  const bookTex = createOpenBookTexture();
  const artTex = createWallArtTexture();
  const deskScreen = createDeskScreenTexture();
  const leafTex = createLeafCardTexture();
  const blossomTex = createBlossomCardTexture();
  const waterNormalTex = createWaterNormalTexture();
  const glowTex = createSoftGlowTexture();

  const addGlowSprite = (
    parent: THREE.Object3D,
    colorHex: number,
    scale: number,
    opacity: number,
    x: number,
    y: number,
    z: number,
  ) => {
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: colorHex,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(scale);
    parent.add(sprite);
    disposables.push(mat);
    return mat;
  };

  disposables.push(
    walnutTex,
    oakTex,
    weatheredTex,
    plasterTex,
    linenTex,
    bookTex,
    artTex,
    deskScreen,
    leafTex,
    blossomTex,
    waterNormalTex,
    glowTex,
  );

  /* ── B. 真实物理光影体系（半球天光 + 窗外主日光/月光 + 台灯软阴影聚光灯 + 壁灯与烛光） ── */
  const hemiLight = new THREE.HemisphereLight(0x8ea8cf, 0x261d17, 0.72);
  group.add(hemiLight);

  const exteriorSun = new THREE.DirectionalLight(0xffdfb8, 1.25);
  exteriorSun.position.set(-2.5, 4.2, -12.0);
  group.add(exteriorSun);

  const deskSpotTarget = new THREE.Object3D();
  deskSpotTarget.position.set(1.06, 0.56, 1.38);
  group.add(deskSpotTarget);

  const deskSpot = new THREE.SpotLight(0xffbe74, 6.2, 6.5, Math.PI * 0.44, 0.72, 1.5);
  deskSpot.position.set(1.77, 1.28, 1.24);
  deskSpot.target = deskSpotTarget;
  deskSpot.castShadow = true;
  deskSpot.shadow.mapSize.set(512, 512);
  deskSpot.shadow.camera.near = 0.2;
  deskSpot.shadow.camera.far = 4.5;
  deskSpot.shadow.bias = -0.0006;
  group.add(deskSpot);

  const wallSconceLight = new THREE.PointLight(0xffb466, 2.2, 5.2, 1.6);
  wallSconceLight.position.set(1.88, 1.85, 0.42);
  group.add(wallSconceLight);

  const candleLight = new THREE.PointLight(0xff9b48, 0.85, 3.0, 1.8);
  candleLight.position.set(0.22, 0.66, 0.08);
  group.add(candleLight);

  /* ── C. 共用 PBR 材质 ── */
  const walnutMat = new THREE.MeshStandardMaterial({
    map: walnutTex.map,
    bumpMap: walnutTex.bumpMap,
    bumpScale: 0.014,
    roughnessMap: walnutTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.05,
  });
  const oakMat = new THREE.MeshStandardMaterial({
    map: oakTex.map,
    bumpMap: oakTex.bumpMap,
    bumpScale: 0.012,
    roughnessMap: oakTex.roughnessMap,
    roughness: 0.62,
    metalness: 0.04,
  });
  const weatheredWoodMat = new THREE.MeshStandardMaterial({
    map: weatheredTex.map,
    bumpMap: weatheredTex.bumpMap,
    bumpScale: 0.018,
    roughnessMap: weatheredTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.02,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    map: plasterTex.map,
    bumpMap: plasterTex.bumpMap,
    bumpScale: 0.016,
    roughness: 0.92,
    metalness: 0.0,
    color: 0xb8c3b9,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a862,
    roughness: 0.24,
    metalness: 0.88,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1b1f26,
    roughness: 0.42,
    metalness: 0.65,
  });
  const stonewareMat = new THREE.MeshStandardMaterial({
    color: 0xe6ddd0,
    roughness: 0.56,
    metalness: 0.04,
  });
  const terracottaMat = new THREE.MeshStandardMaterial({
    color: 0xa66348,
    roughness: 0.85,
    metalness: 0.02,
  });

  disposables.push(
    walnutMat,
    oakMat,
    weatheredWoodMat,
    plasterMat,
    brassMat,
    darkMetalMat,
    stonewareMat,
    terracottaMat,
  );

  /* ── D. 前景室内观测书房结构（胡桃木宽幕观海窗框 + 天花木椽 + 灰泥墙） ── */
  const roomGroup = new THREE.Group();

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    shadow = true,
  ) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const m = new THREE.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    disposables.push(g);
    return m;
  };

  // 胡桃木观海主窗框：左侧完全敞开至 x=-2.45，右侧衔接书房实墙（x=1.55）
  // 窗台尺寸贯穿完整窗宽 [-2.65 .. +1.62]
  const sillGeo = new THREE.BoxGeometry(4.4, 0.11, 0.58);
  const sillMesh = new THREE.Mesh(sillGeo, walnutMat);
  sillMesh.position.set(-0.5, 0.42, 0.04);
  sillMesh.castShadow = true;
  sillMesh.receiveShadow = true;
  roomGroup.add(sillMesh);
  disposables.push(sillGeo);

  // 窗台下方实木护墙板与顶梁、两侧立柱、精致上横棂
  addBox(roomGroup, 4.6, 1.15, 0.24, -0.5, -0.2, 0.0, walnutMat);
  addBox(roomGroup, 4.6, 0.28, 0.36, -0.5, 2.86, 0.02, walnutMat);
  addBox(roomGroup, 0.34, 3.2, 0.34, -2.56, 1.42, 0.02, walnutMat);
  addBox(roomGroup, 0.26, 3.2, 0.34, 1.56, 1.42, 0.02, walnutMat);
  // 细优雅上横窗棂 + 右侧细竖棂（保持左侧中心视野完全通透）
  addBox(roomGroup, 4.1, 0.045, 0.06, -0.48, 2.38, -0.02, walnutMat, false);
  addBox(roomGroup, 0.045, 1.98, 0.06, 0.52, 1.42, -0.02, walnutMat, false);

  // 室内天花斜梁木椽（营造真实木屋坡顶空间感）
  for (let i = 0; i < 4; i++) {
    const beamGeo = new THREE.BoxGeometry(0.14, 0.16, 4.8);
    const beam = new THREE.Mesh(beamGeo, walnutMat);
    beam.position.set(-1.6 + i * 1.35, 3.05, 1.4);
    beam.rotation.x = 0.08;
    roomGroup.add(beam);
    disposables.push(beamGeo);
  }

  // 右侧灰泥建筑墙与侧转墙（x = +1.58 .. +3.4）
  addBox(roomGroup, 2.2, 3.8, 0.22, 2.68, 1.55, 0.04, plasterMat);
  addBox(roomGroup, 0.24, 3.8, 4.8, 2.68, 1.55, 2.2, plasterMat);
  // 顶部与地面灰泥延展防止边缘露缝
  addBox(roomGroup, 7.6, 0.45, 4.8, 0.6, 3.3, 1.6, walnutMat, false);

  // 外窗台冬雪积雪条（u_snowCover > 0.3 时丝滑显隐）
  const sillSnowGeo = new THREE.BoxGeometry(4.12, 0.07, 0.18);
  const sillSnowMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: shared,
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      void main() {
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vNormalW;
      uniform float u_snowCover;
      uniform vec3 u_sunColor;
      uniform vec3 u_ambientColor;
      ${GLSL_NOISE}

      void main() {
        float vis = smoothstep(0.32, 0.86, u_snowCover);
        if (vis < 0.01) discard;
        vec3 snow = evToLinear(vec3(0.9, 0.95, 1.0));
        vec3 light = evToLinear(u_ambientColor) * 0.72 + evToLinear(u_sunColor) * (0.35 + 0.45 * max(vNormalW.y, 0.0));
        gl_FragColor = vec4(snow * light, vis);
      }
    `,
  });
  const sillSnow = new THREE.Mesh(sillSnowGeo, sillSnowMat);
  sillSnow.position.set(-0.48, 0.5, -0.2);
  roomGroup.add(sillSnow);
  disposables.push(sillSnowGeo, sillSnowMat);

  /* ── E. 左侧海风褶皱亚麻纱帘 + 窗台右侧闪烁琥珀烛杯 ── */
  const curtainW = 0.56;
  const curtainH = 3.12;
  const curtainGeo = new THREE.PlaneGeometry(curtainW, curtainH, 20, 16);
  const cPos = curtainGeo.attributes.position;
  const curtainBaseX = new Float32Array(cPos.count);
  const curtainBaseZ = new Float32Array(cPos.count);
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const u = (x + curtainW * 0.5) / curtainW;
    const pleat = Math.sin(u * Math.PI * 10.0) * 0.045;
    const drape = (1.0 - (y + curtainH * 0.5) / curtainH) * 0.08;
    const zVal = pleat + drape * 0.4;
    cPos.setZ(i, zVal);
    curtainBaseX[i] = x;
    curtainBaseZ[i] = zVal;
  }
  curtainGeo.computeVertexNormals();

  const curtainMat = new THREE.MeshStandardMaterial({
    map: linenTex.map,
    bumpMap: linenTex.bumpMap,
    bumpScale: 0.008,
    color: 0x9e958a,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.62,
    side: THREE.DoubleSide,
  });
  const curtainMesh = new THREE.Mesh(curtainGeo, curtainMat);
  curtainMesh.position.set(-2.38, 1.24, 0.26);
  curtainMesh.castShadow = true;
  roomGroup.add(curtainMesh);
  disposables.push(curtainGeo, curtainMat);

  // 窗台小琥珀玻璃烛杯（置于右侧近浑仪处，避让左侧文本区）
  const votiveGeo = new THREE.CylinderGeometry(0.052, 0.044, 0.095, 16);
  const votiveMat = new THREE.MeshStandardMaterial({
    color: 0xd98a4a,
    roughness: 0.25,
    metalness: 0.08,
    transparent: true,
    opacity: 0.82,
  });
  const votive = new THREE.Mesh(votiveGeo, votiveMat);
  votive.position.set(0.22, 0.525, 0.08);
  roomGroup.add(votive);

  const flameGeo = new THREE.SphereGeometry(0.018, 10, 10);
  const flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.45, 0.55) });
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flame.scale.set(0.8, 1.55, 0.8);
  flame.position.set(0.22, 0.57, 0.08);
  roomGroup.add(flame);
  const candleGlowMat = addGlowSprite(roomGroup, 0xffb45a, 0.24, 0.42, 0.22, 0.58, 0.08);
  disposables.push(votiveGeo, votiveMat, flameGeo, flameMat);

  /* ── F. 右侧灰泥墙悬空胡桃木书架（罗纹球灯 + Everme 版画 + 精装书 + 绿植） ── */
  addBox(roomGroup, 0.86, 0.038, 0.26, 2.02, 1.88, 0.24, walnutMat); // 上层书架
  addBox(roomGroup, 0.86, 0.038, 0.26, 2.02, 1.38, 0.24, walnutMat); // 下层书架

  // 上层书架左侧：暖白磨砂罗纹球灯（HDR + 局部光学微晕）
  const globeLampGeo = new THREE.SphereGeometry(0.11, 20, 16);
  const globeLampMat = new THREE.MeshStandardMaterial({
    color: 0xffe4b8,
    emissive: 0xffb868,
    emissiveIntensity: 1.05,
    roughness: 0.35,
  });
  const globeLamp = new THREE.Mesh(globeLampGeo, globeLampMat);
  globeLamp.position.set(1.8, 2.01, 0.24);
  roomGroup.add(globeLamp);
  const globeGlowMat = addGlowSprite(roomGroup, 0xffd6a0, 0.62, 0.44, 1.8, 2.01, 0.24);
  disposables.push(globeLampGeo, globeLampMat);

  // Pinned page layouts and signal sketches behind the workbench.
  addBox(roomGroup, 0.85, 0.57, 0.028, 2.04, 2.22, 0.16, walnutMat);
  const artPlaneGeo = new THREE.PlaneGeometry(.81, .53);
  const artPlaneMat = new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.65 });
  const artPlane = new THREE.Mesh(artPlaneGeo, artPlaneMat);
  artPlane.position.set(2.04,2.22,.178);
  
  roomGroup.add(artPlane);
  disposables.push(artPlaneGeo, artPlaneMat);

  // 下层书架左侧：8 本高度、厚薄、亚麻布脊色各异的精装书
  const bookTones = [0x3b4859, 0x7a5442, 0xd8cbb8, 0x4c5e4f, 0x8f7458, 0x2c3440, 0xb89a78, 0x5c4648];
  let bx = 1.66;
  bookTones.forEach((tone, idx) => {
    const bh = 0.22 + (idx % 3) * 0.025;
    const bt = 0.032 + (idx % 2) * 0.012;
    const bMat = new THREE.MeshStandardMaterial({ color: tone, roughness: 0.85 });
    const bMesh = addBox(roomGroup, bt, bh, 0.17, bx + bt * 0.5, 1.4 + bh * 0.5, 0.23, bMat);
    if (idx === bookTones.length - 1) bMesh.rotation.z = 0.18;
    bx += bt + 0.008;
    disposables.push(bMat);
  });

  // 书架小陶盆与垂叶植物
  const potGeo = new THREE.CylinderGeometry(0.068, 0.052, 0.11, 14);
  const shelfPot = new THREE.Mesh(potGeo, terracottaMat);
  shelfPot.position.set(2.26, 1.455, 0.25);
  shelfPot.castShadow = true;
  roomGroup.add(shelfPot);
  disposables.push(potGeo);

  const leafCardMat = new THREE.MeshStandardMaterial({
    map: leafTex.map,
    alphaMap: leafTex.alphaMap,
    alphaTest: 0.36,
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  disposables.push(leafCardMat);

  const potLeafGeo = new THREE.PlaneGeometry(0.22, 0.24, 2, 3);
  for (let i = 0; i < 6; i++) {
    const card = new THREE.Mesh(potLeafGeo, leafCardMat);
    const a = (i / 6) * Math.PI * 2;
    card.position.set(2.26 + Math.cos(a) * 0.06, 1.56, 0.25 + Math.sin(a) * 0.06);
    card.rotation.set(-0.35 + (i % 2) * 0.2, a, 0.22);
    roomGroup.add(card);
  }
  disposables.push(potLeafGeo);

  /* ── G. 前景右下：定制胡桃木书桌（台灯软阴影 + 翻开的书 + 浑仪 + 时钟屏 + 咖啡） ── */
  const deskGroup = new THREE.Group();
  // 橡木实木桌面（接收台灯软阴影与日光）
  const deskTopGeo = new THREE.BoxGeometry(1.96, 0.065, 0.96);
  const deskTop = new THREE.Mesh(deskTopGeo, oakMat);
  deskTop.position.set(1.22, 0.56, 1.38);
  deskTop.receiveShadow = true;
  deskTop.castShadow = true;
  deskGroup.add(deskTop);
  disposables.push(deskTopGeo);

  // 书桌侧腿
  addBox(deskGroup, 0.065, 0.85, 0.74, 0.36, 0.12, 1.38, walnutMat);
  addBox(deskGroup, 0.065, 0.85, 0.74, 2.08, 0.12, 1.38, walnutMat);

  // 1) 黄铜鹅颈穹顶建筑台灯（真实发出 SpotLight 照亮翻开的书、手冲杯与桌角）
  const lampGroup = new THREE.Group();
  lampGroup.position.x = .19;
  deskGroup.add(lampGroup);
  const lampBaseGeo = new THREE.CylinderGeometry(0.082, 0.095, 0.026, 20);
  const lampBase = new THREE.Mesh(lampBaseGeo, brassMat);
  lampBase.position.set(1.72, 0.605, 1.24);
  lampBase.castShadow = true;
  lampGroup.add(lampBase);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.72, 0.615, 1.24),
    new THREE.Vector3(1.75, 0.98, 1.21),
    new THREE.Vector3(1.66, 1.29, 1.23),
    new THREE.Vector3(1.56, 1.26, 1.25),
  ]);
  const neckGeo = new THREE.TubeGeometry(neckCurve, 18, 0.014, 8, false);
  const neckMesh = new THREE.Mesh(neckGeo, brassMat);
  neckMesh.castShadow = true;
  lampGroup.add(neckMesh);

  const shadeGeo = new THREE.ConeGeometry(0.145, 0.13, 24, 1, true);
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.36,
    metalness: 0.68,
    side: THREE.DoubleSide,
  });
  const shade = new THREE.Mesh(shadeGeo, shadeMat);
  shade.position.set(1.54, 1.21, 1.25);
  shade.rotation.z = 0.24;
  shade.castShadow = true;
  lampGroup.add(shade);

  const bulbGeo = new THREE.SphereGeometry(0.038, 12, 10);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff0cc,
    emissive: 0xffb85c,
    emissiveIntensity: 1.45,
  });
  const bulb = new THREE.Mesh(bulbGeo, bulbMat);
  bulb.position.set(1.54, 1.18, 1.25);
  lampGroup.add(bulb);
  const deskLampGlowMat = addGlowSprite(lampGroup, 0xffca84, 0.48, 0.38, 1.54, 1.15, 1.25);
  disposables.push(lampBaseGeo, neckGeo, shadeGeo, shadeMat, bulbGeo, bulbMat);

  // The author’s editable prototype sits on the primary display.
  const standGeo = new THREE.BoxGeometry(0.09, 0.22, 0.03);
  const standMesh = new THREE.Mesh(standGeo, darkMetalMat);
  standMesh.position.set(1.04, 0.77, 0.98);
  standMesh.rotation.y = -0.26;
  standMesh.castShadow = true;
  deskGroup.add(standMesh);

  const baseFootGeo = new THREE.BoxGeometry(0.2, 0.012, 0.14);
  const baseFoot = new THREE.Mesh(baseFootGeo, darkMetalMat);
  baseFoot.position.set(1.04, 0.6, 0.99);
  baseFoot.rotation.y = -0.26;
  baseFoot.castShadow = true;
  deskGroup.add(baseFoot);

  const bezelGroup = new THREE.Group();
  bezelGroup.position.set(1.04, 1.06, 1.0);
  bezelGroup.rotation.y = -0.26;
  const bezelGeo = new THREE.BoxGeometry(1.24, 0.697, 0.032);
  const bezelMesh = new THREE.Mesh(bezelGeo, darkMetalMat);
  bezelMesh.castShadow = true;
  bezelGroup.add(bezelMesh);

  const scrGeo = new THREE.PlaneGeometry(1.205, 0.654);
  const scrMat = new THREE.MeshBasicMaterial({ map: deskScreen.texture, toneMapped: false });
  const scrMesh = new THREE.Mesh(scrGeo, scrMat);
  scrMesh.position.z = 0.018;
  bezelGroup.add(scrMesh);
  deskGroup.add(bezelGroup);
  disposables.push(standGeo, baseFootGeo, bezelGeo, scrGeo, scrMat);

  // 3) 翻开的精装笔记本（“翻翻书” —— 真实弧形书页曲面 + 皮革封底 + 钢笔）
  const bookGroup = new THREE.Group();
  bookGroup.position.set(0.52, 0.608, 1.54);
  bookGroup.scale.setScalar(0.74);
  bookGroup.rotation.y = 0.22;

  const coverGeo = new THREE.BoxGeometry(0.37, 0.012, 0.25);
  const coverMat = new THREE.MeshStandardMaterial({ color: 0x352923, roughness: 0.75 });
  const coverMesh = new THREE.Mesh(coverGeo, coverMat);
  coverMesh.castShadow = true;
  coverMesh.receiveShadow = true;
  bookGroup.add(coverMesh);

  const pagesGeo = new THREE.PlaneGeometry(0.34, 0.23, 24, 4);
  pagesGeo.rotateX(-Math.PI * 0.5);
  const pgPos = pagesGeo.attributes.position;
  for (let i = 0; i < pgPos.count; i++) {
    const px = pgPos.getX(i);
    const normX = Math.abs(px) / 0.17;
    const arch = Math.sin(normX * Math.PI) * 0.018;
    pgPos.setY(i, 0.012 + arch);
  }
  pagesGeo.computeVertexNormals();
  const pagesMat = new THREE.MeshStandardMaterial({
    map: bookTex,
    roughness: 0.88,
    metalness: 0.0,
  });
  const pagesMesh = new THREE.Mesh(pagesGeo, pagesMat);
  pagesMesh.castShadow = true;
  pagesMesh.receiveShadow = true;
  bookGroup.add(pagesMesh);

  const penGeo = new THREE.CylinderGeometry(0.005, 0.004, 0.145, 8);
  penGeo.rotateZ(Math.PI * 0.5);
  const pen = new THREE.Mesh(penGeo, brassMat);
  pen.position.set(0.22, 0.014, 0.02);
  pen.rotation.y = -0.35;
  pen.castShadow = true;
  bookGroup.add(pen);
  deskGroup.add(bookGroup);
  disposables.push(coverGeo, coverMat, pagesGeo, pagesMat, penGeo);

  // One instanced mesh for the keycaps. The recorder has a real silhouette and two angled capsules.
  const graphite = new THREE.MeshStandardMaterial({ color: 0x303c40, roughness: 0.58, metalness: 0.32 });
  const ivory = new THREE.MeshStandardMaterial({ color: 0xbcc4b9, roughness: 0.52, metalness: 0.24 });
  const signal = new THREE.MeshBasicMaterial({ color: 0xf18a5a });
  disposables.push(graphite, ivory, signal);
  const keyboard = new THREE.Group();
  keyboard.position.set(1.06, 0.61, 1.52);
  keyboard.rotation.y = -0.15;
  deskGroup.add(keyboard);
  addBox(keyboard, 0.65, 0.022, 0.235, 0, 0, 0, graphite);
  const capsGeo = new THREE.BoxGeometry(0.039, 0.017, 0.033);
  const capCount = 4 * 12 + 7;
  const caps = new THREE.InstancedMesh(capsGeo, ivory, capCount);
  const transform = new THREE.Object3D();
  let index = 0;
  for (let row = 0; row < 5; row++) {
    const cols = row === 4 ? 7 : 12;
    for (let col = 0; col < cols; col++) {
      const spacebar = row === 4 && col === 3;
      const x = row === 4 ? [-0.267, -0.219, -0.171, 0, 0.171, 0.219, 0.267][col] : (col - 5.5) * 0.047;
      transform.position.set(x, 0.017, (row - 2) * 0.042);
      transform.scale.set(spacebar ? 6.1 : 1, 1, 1);
      transform.updateMatrix();
      caps.setMatrixAt(index++, transform.matrix);
    }
  }
  keyboard.add(caps);
  disposables.push(caps, capsGeo);
  const recorder = new THREE.Group();
  recorder.position.set(1.58, 0.623, 1.62);
  recorder.rotation.set(-0.18, -0.4, 0);
  deskGroup.add(recorder);
  addBox(recorder, 0.14, 0.047, 0.255, 0, 0, 0, graphite);
  const oled = new THREE.MeshBasicMaterial({ color: 0x82c1ba });
  disposables.push(oled);
  addBox(recorder, 0.095, 0.004, 0.079, 0, 0.026, -0.016, oled, false);
  for (let i = 0; i < 9; i++)
    addBox(
      recorder,
      0.005,
      0.005,
      0.012 + 0.037 * Math.abs(Math.sin(i * 2.1)),
      (i - 4) * 0.008,
      0.03,
      -0.016,
      graphite,
      false,
    );
  const recordKey = new THREE.CylinderGeometry(0.015, 0.015, 0.006, 16);
  const key = new THREE.Mesh(recordKey, signal);
  key.position.set(0, 0.026, 0.064);
  recorder.add(key);
  const capsuleGeo = new THREE.CapsuleGeometry(0.026, 0.058, 4, 12);
  const ringGeo = new THREE.TorusGeometry(0.026, 0.0024, 5, 12);
  for (const side of [-1, 1]) {
    const head = new THREE.Group();
    head.position.set(side * 0.045, 0.036, -0.126);
    head.rotation.set(-1.07, 0, side * 0.62);
    head.add(new THREE.Mesh(capsuleGeo, ivory));
    for (let i = -2; i <= 2; i++) {
      const rib = new THREE.Mesh(ringGeo, graphite);
      rib.rotation.x = Math.PI / 2;
      rib.position.y = i * 0.012;
      head.add(rib);
    }
    recorder.add(head);
  }
  disposables.push(recordKey, capsuleGeo, ringGeo);

  // 5) 手工粗陶咖啡杯与升腾柔蒸汽
  const mugGroup = new THREE.Group();
  mugGroup.position.set(0.68, 0.595, 1.5);
  const mugProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.042, 0.045),
    new THREE.Vector2(0.04, 0.088),
    new THREE.Vector2(0.035, 0.088),
    new THREE.Vector2(0.034, 0.015),
    new THREE.Vector2(0.0, 0.015),
  ];
  const mugGeo = new THREE.LatheGeometry(mugProfile, 20);
  const mugMesh = new THREE.Mesh(mugGeo, stonewareMat);
  mugMesh.castShadow = true;
  mugGroup.add(mugMesh);

  const handleGeo = new THREE.TorusGeometry(0.022, 0.0055, 8, 16, Math.PI);
  const handle = new THREE.Mesh(handleGeo, stonewareMat);
  handle.rotation.z = -Math.PI * 0.5;
  handle.position.set(0.038, 0.046, 0);
  mugGroup.add(handle);

  const steamGeo = new THREE.PlaneGeometry(0.09, 0.14);
  const steamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: shared,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform float u_time;
      void main() {
        float w = sin(vUv.y * 8.0 - u_time * 2.2) * 0.14;
        float r = length(vec2((vUv.x - 0.5 + w) * 2.2, (vUv.y - 0.5) * 1.4));
        float a = smoothstep(0.9, 0.1, r) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.35, vUv.y) * 0.14;
        gl_FragColor = vec4(vec3(0.85, 0.85, 0.88), a);
      }
    `,
  });
  const steamMesh = new THREE.Mesh(steamGeo, steamMat);
  steamMesh.position.set(0, 0.16, 0);
  mugGroup.add(steamMesh);
  deskGroup.add(mugGroup);
  disposables.push(mugGeo, handleGeo, steamGeo, steamMat);

  // 右下前景微露的曲线实木椅背（自然构图前景锚点）
  const chairGroup = new THREE.Group();
  chairGroup.position.set(1.26, 0.36, 2.02);
  chairGroup.rotation.y = 0.22;
  addBox(chairGroup, 0.04, 0.44, 0.04, -0.18, 0, 0, walnutMat);
  addBox(chairGroup, 0.04, 0.44, 0.04, 0.18, 0, 0, walnutMat);
  addBox(chairGroup, 0.42, 0.12, 0.04, 0, 0.18, 0, walnutMat);
  deskGroup.add(chairGroup);

  roomGroup.add(deskGroup);

  /* ── H. 上窗檐右侧自然垂蔓绿叶（26 片错落卡片避让左侧文字区） ── */
  const vineGeo = new THREE.PlaneGeometry(0.32, 0.38, 2, 4);
  const vinePos = vineGeo.attributes.position;
  for (let i = 0; i < vinePos.count; i++) {
    const py = vinePos.getY(i);
    const t = (0.19 - py) / 0.38;
    vinePos.setZ(i, Math.sin(t * Math.PI) * 0.065);
  }
  vineGeo.computeVertexNormals();

  const vineGroup = new THREE.Group();
  const vineCards: THREE.Mesh[] = [];
  for (let i = 0; i < 26; i++) {
    const card = new THREE.Mesh(vineGeo, leafCardMat);
    const vx = 0.26 + (i / 26) * 1.3 + (hash1(i * 3.1) - 0.5) * 0.14;
    const drop = hash1(i * 5.7) * 0.26;
    const vy = 2.74 - drop;
    const vz = 0.14 + (hash1(i * 8.3) - 0.5) * 0.16;
    const sc = 0.58 + hash1(i * 2.9) * 0.44;
    card.position.set(vx, vy, vz);
    card.rotation.set(0.15 + hash1(i * 4.7) * 0.25, (hash1(i * 7.1) - 0.5) * 0.9, (hash1(i * 9.3) - 0.5) * 0.45);
    card.scale.setScalar(sc);
    vineGroup.add(card);
    vineCards.push(card);
  }
  vineGroup.scale.setScalar(.62);
  vineGroup.position.set(.95,1.05,0);
  roomGroup.add(vineGroup);
  disposables.push(vineGeo);

  /* ── I. 窗外右上四季花枝（春晓淡粉樱花簇 / 秋暮暖红叶） ── */
  const blossomMat = new THREE.MeshStandardMaterial({
    map: blossomTex.map,
    alphaMap: blossomTex.alphaMap,
    alphaTest: 0.32,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
    color: 0xffd8e4,
  });
  const blossomGeo = new THREE.PlaneGeometry(0.95, 0.85, 2, 2);
  const extBranchGroup = new THREE.Group();
  extBranchGroup.scale.setScalar(.62);
  extBranchGroup.position.set(1.48, 2.45, -0.58);
  const b1 = new THREE.Mesh(blossomGeo, blossomMat);
  b1.rotation.set(0.08, -0.15, -0.1);
  const b2 = new THREE.Mesh(blossomGeo, blossomMat);
  b2.position.set(-0.35, -0.12, -0.12);
  b2.scale.setScalar(0.82);
  b2.rotation.set(0.1, 0.2, 0.18);
  extBranchGroup.add(b1, b2);
  roomGroup.add(extBranchGroup);
  disposables.push(blossomMat, blossomGeo);

  group.add(roomGroup);

  /* ── J. 窗外无垠峡湾海湾（高频水波法线 + 碎光银道 + 木栈桥铜灯 + 小舟 + 远岛） ── */
  const pierLanternPos = new THREE.Vector3(-0.62, -0.62, -10.1);

  const bayGeo = new THREE.PlaneGeometry(360, 260, 110, 90);
  bayGeo.rotateX(-Math.PI * 0.5);
  const bayMat = new THREE.ShaderMaterial({
    uniforms: {
      ...shared,
      u_waterNormal: { value: waterNormalTex },
      u_pierLanternPos: { value: pierLanternPos },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying float vWaveH;
      uniform float u_time;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float w1 = sin(wp.x * 0.22 + wp.z * 0.15 + u_time * 0.9) * 0.085;
        float w2 = cos(wp.z * 0.30 - wp.x * 0.11 - u_time * 0.72) * 0.055;
        float wave = w1 + w2;
        wp.y += wave;
        vWaveH = wave;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying float vWaveH;
      uniform sampler2D u_waterNormal;
      uniform vec3 u_waterDeep;
      uniform vec3 u_waterShallow;
      uniform vec3 u_hearthWarm;
      uniform vec3 u_pierLanternPos;
      uniform float u_hearthIntensity;
      ${GLSL_NOISE}
      ${GLSL_SKY_EVAL}
      ${GLSL_APPLY_FOG}

      void main() {
        vec2 p = vWorldPos.xz;
        // 旋转混合双尺度涌浪与细浪法线，告别重复方格感
        mat2 rA = mat2(0.84, 0.54, -0.54, 0.84);
        mat2 rB = mat2(0.68, -0.73, 0.73, 0.68);
        vec2 n1 = texture2D(u_waterNormal, (rA * p) * 0.085 + vec2(u_time * 0.018, -u_time * 0.013)).xy * 2.0 - 1.0;
        vec2 n2 = texture2D(u_waterNormal, (rB * p) * 0.22 - vec2(u_time * 0.014, u_time * 0.022)).xy * 2.0 - 1.0;
        vec2 swellSlope = vec2(
          cos(p.x * 0.22 + p.y * 0.15 + u_time * 0.9) * 0.06,
          -sin(p.y * 0.30 - p.x * 0.11 - u_time * 0.72) * 0.045
        );
        vec2 grad = swellSlope + (n1 * 0.60 + n2 * 0.40) * 0.13;

        vec3 N = normalize(vec3(grad.x, 1.0, grad.y));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 R = reflect(-V, N);
        R.y = abs(R.y);

        float fresnel = 0.08 + 0.92 * pow(1.0 - max(dot(N, V), 0.0), 3.5);
        vec3 skyRefl = evSampleEarthSky(R, false);

        // Stillwater 波峰青碧透光（次表面散射感）
        float crest = smoothstep(-0.05, 0.14, vWaveH + n1.x * 0.04);
        vec3 deepCol = evToLinear(u_waterDeep);
        vec3 shallowCol = evToLinear(u_waterShallow);
        vec3 baseWater = mix(deepCol, shallowCol, clamp(smoothstep(44.0, 6.0, length(p)) * 0.65 + crest * 0.35, 0.0, 1.0));
        baseWater += mix(shallowCol * 1.4, evToLinear(u_skyHorizon), 0.25) * pow(crest, 2.2) * 0.28;

        // 柔和碎光日光 / 月光海道
        vec3 sunL = evToLinear(u_sunColor);
        vec3 H = normalize(normalize(u_sunDir) + V);
        float glint = pow(max(dot(N, H), 0.0), 190.0) * 1.25 + pow(max(dot(N, H), 0.0), 38.0) * 0.13;

        // 栈桥暖灯投射在近海波浪上的长条金影
        vec3 toLamp = u_pierLanternPos - vWorldPos;
        float dLamp = length(toLamp.xz);
        vec3 Hl = normalize(normalize(toLamp) + V);
        float lampGlint = pow(max(dot(N, Hl), 0.0), 48.0) * exp(-dLamp * 0.22) * 1.1 * u_hearthIntensity;

        vec3 col = mix(baseWater * 0.88, skyRefl * 0.86, clamp(fresnel * 0.78, 0.16, 0.84))
                 + sunL * glint
                 + evToLinear(u_hearthWarm) * lampGlint;

        col = evApplyFog(col, vWorldPos, cameraPosition, 0.011);

        // 远端地平线无缝融合真实天光
        float distHoriz = length(p - cameraPosition.xz);
        vec3 dirHoriz = normalize(vWorldPos - cameraPosition);
        vec3 horizonSky = evSampleEarthSky(vec3(dirHoriz.x, 0.014, dirHoriz.z), false);
        col = mix(col, horizonSky, smoothstep(55.0, 145.0, distHoriz));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const bayMesh = new THREE.Mesh(bayGeo, bayMat);
  bayMesh.position.set(0, -1.45, -110);
  group.add(bayMesh);
  disposables.push(bayGeo, bayMat);

  /* ── K. 窗外左侧木栈桥、微光铜灯与轻摇木舟 ── */
  const pierGroup = new THREE.Group();
  const plankGeo = new THREE.BoxGeometry(0.95, 0.045, 0.24);
  for (let i = 0; i < 16; i++) {
    const pk = new THREE.Mesh(plankGeo, weatheredWoodMat);
    pk.position.set(-1.95 + i * 0.1, -1.16, -7.2 - i * 0.22);
    pk.rotation.y = -0.38;
    pierGroup.add(pk);
  }
  disposables.push(plankGeo);

  // 栈桥纵梁与木桩
  const pilingGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.9, 8);
  [-7.5, -8.6, -9.6, -10.2].forEach((pz, i) => {
    const pl = new THREE.Mesh(pilingGeo, weatheredWoodMat);
    pl.position.set(-1.7 + i * 0.34, -1.4, pz);
    pierGroup.add(pl);
  });
  disposables.push(pilingGeo);

  // 栈桥尽头木灯柱与暖金铜灯（HDR Bloom 点睛）
  const lampPostGeo = new THREE.CylinderGeometry(0.032, 0.038, 0.62, 8);
  const lampPost = new THREE.Mesh(lampPostGeo, weatheredWoodMat);
  lampPost.position.set(-0.62, -0.9, -10.1);
  pierGroup.add(lampPost);
  disposables.push(lampPostGeo);

  const lanternCoreGeo = new THREE.SphereGeometry(0.075, 12, 10);
  const lanternCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.48, 0.62) });
  const lanternCore = new THREE.Mesh(lanternCoreGeo, lanternCoreMat);
  lanternCore.position.copy(pierLanternPos);
  pierGroup.add(lanternCore);
  const pierGlowMat = addGlowSprite(
    pierGroup,
    0xffbe72,
    0.56,
    0.42,
    pierLanternPos.x,
    pierLanternPos.y,
    pierLanternPos.z,
  );
  disposables.push(lanternCoreGeo, lanternCoreMat);

  // 栈桥旁停泊的弧形木舟（随海浪轻轻摇曳）
  const boatGroup = new THREE.Group();
  boatGroup.position.set(-1.35, -1.41, -11.3);
  boatGroup.rotation.y = 0.28;
  const hullGeo = new THREE.SphereGeometry(0.45, 18, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
  hullGeo.scale(2.1, 0.58, 0.72);
  const hull = new THREE.Mesh(hullGeo, walnutMat);
  boatGroup.add(hull);
  const seatGeo = new THREE.BoxGeometry(0.14, 0.025, 0.48);
  const seat = new THREE.Mesh(seatGeo, oakMat);
  seat.position.y = 0.02;
  boatGroup.add(seat);
  pierGroup.add(boatGroup);
  disposables.push(hullGeo, seatGeo);

  group.add(pierGroup);

  /* ── L. 窗外远景峡湾群峰与海角灯塔微光（线性雾效透视融入天色） ── */
  const fjordGeo = new THREE.PlaneGeometry(140, 88, 120, 80);
  fjordGeo.rotateX(-Math.PI * 0.5);
  const fPos = fjordGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const gx = fPos.getX(i) + 2.0;
    const gz = fPos.getZ(i) - 54.0;
    fPos.setXYZ(i, gx, headlandHeightAt(gx, gz), gz);
  }
  fjordGeo.computeVertexNormals();

  const fjordMat = new THREE.ShaderMaterial({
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
          3.2,
          0.013
        );
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  group.add(new THREE.Mesh(fjordGeo, fjordMat));
  disposables.push(fjordGeo, fjordMat);

  // 远岸山岬暖光灯塔微点与极小远岸小屋灯火
  const distBeaconGeo = new THREE.SphereGeometry(0.18, 12, 10);
  const distBeaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.75, 0.9) });
  const distBeacon = new THREE.Mesh(distBeaconGeo, distBeaconMat);
  const dhY = headlandHeightAt(9.2, -33.0);
  distBeacon.position.set(9.2, dhY + 0.45, -33.0);
  group.add(distBeacon);
  disposables.push(distBeaconGeo, distBeaconMat);

  /* ── M. 每帧更新时钟屏幕、灯光氛围、窗帘海风与小舟 ── */
  const tmpSun = new THREE.Color();
  const tmpAmb = new THREE.Color();

  const update = (tSec: number, season: EvermeSeason) => {
    const snow = shared.u_snowCover.value;
    const hearth = shared.u_hearthIntensity.value;
    const blossom = shared.u_blossomStrength.value;

    // 1. 同步外部天光至实体 PBR 灯光
    tmpSun.copy(shared.u_sunColor.value);
    tmpAmb.copy(shared.u_skyMid.value).lerp(shared.u_skyHorizon.value, 0.35);
    exteriorSun.color.copy(tmpSun);
    exteriorSun.intensity = season === 'spring' || season === 'autumn' ? 1.85 : 0.95;
    exteriorSun.position.copy(shared.u_sunDir.value).multiplyScalar(24);
    hemiLight.color.copy(tmpAmb);
    hemiLight.intensity = season === 'spring' ? 1.25 : season === 'autumn' ? 1.05 : 0.88;

    // 暖灯随气候自然调节明暗（克制收敛，确保桌面白纸笔迹清晰不死白）
    deskSpot.intensity = 1.9 + hearth * 1.8;
    wallSconceLight.intensity = 1.0 + hearth * 1.1;
    globeLampMat.emissiveIntensity = 1.05 + hearth * 0.45;
    bulbMat.emissiveIntensity = 1.45 + hearth * 0.55;
    globeGlowMat.opacity = 0.36 + hearth * 0.2;
    deskLampGlowMat.opacity = 0.3 + hearth * 0.18;
    pierGlowMat.opacity = 0.36 + hearth * 0.22;

    // 烛焰轻颤
    const flick = 0.88 + 0.12 * Math.sin(tSec * 9.3) * cos(tSec * 5.7);
    candleLight.intensity = (0.55 + hearth * 0.35) * flick;
    candleGlowMat.opacity = (0.34 + hearth * 0.16) * flick;
    flame.scale.set(0.75 * flick, 1.5 * flick, 0.75 * flick);

    // 2. 更新桌面显示器实时时间与 Everme 季节标

    // 3. 轻风拂动左侧纱帘与上窗檐绿叶
    const curAttr = curtainGeo.attributes.position;
    for (let i = 0; i < curAttr.count; i++) {
      const bx = curtainBaseX[i] ?? 0;
      const bz = curtainBaseZ[i] ?? 0;
      const yNorm = 1.0 - (curAttr.getY(i) + curtainH * 0.5) / curtainH;
      const gust = Math.sin(tSec * 1.35 + yNorm * 3.2 + bx * 2.5) * 0.045 * yNorm;
      curAttr.setX(i, bx + gust * 0.55);
      curAttr.setZ(i, bz + gust);
    }
    curAttr.needsUpdate = true;

    vineCards.forEach((c, idx) => {
      c.rotation.z = (hash1(idx * 9.3) - 0.5) * 0.35 + Math.sin(tSec * 1.6 + idx * 0.7) * 0.055;
    });

    // 4. 窗外四季花枝根据春夏秋冬变幻（春=粉樱，秋=红橙秋叶，夏冬隐退）
    const branchVis = season === 'spring' || season === 'autumn';
    extBranchGroup.visible = branchVis;
    if (branchVis) {
      if (season === 'spring') {
        blossomMat.color.setHex(0xffdce8);
      } else {
        blossomMat.color.setHex(0xd86234);
      }
      extBranchGroup.rotation.z = Math.sin(tSec * 1.15) * 0.03;
    }

    // 5. 外窗台冬雪显隐与海湾小舟摇曳
    sillSnow.visible = snow > 0.32;
    boatGroup.position.y = -1.41 + Math.sin(tSec * 1.45) * 0.025;
    boatGroup.rotation.z = Math.sin(tSec * 1.15) * 0.045;
    boatGroup.rotation.x = Math.cos(tSec * 0.95) * 0.025;
    lanternCoreMat.color.setRGB(1.8 + hearth * 0.65, 1.1 + hearth * 0.35, 0.45 + blossom * 0.08);

    const pulse = 0.8 + 0.35 * Math.sin(tSec * 2.2);
    distBeacon.scale.setScalar(pulse);

  };

  return {
    group,
    update,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

function cos(x: number): number {
  return Math.cos(x);
}

/**
 * 地球内部克制微景氛围层（冬雪窗外雪花 / 夏夜流萤 / 春樱飘瓣 / 秋叶微光）
 */
export function createGroundAmbientAccents(shared: SharedClimateUniforms, pixelRatio: number) {
  const count = 340;
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = -10.0 + hash1(i * 1.91) * 24.0;
    pos[i * 3 + 1] = -2.2 + hash1(i * 4.37) * 9.0;
    pos[i * 3 + 2] = -26.0 + hash1(i * 7.13) * 23.0; // 严格落在窗外 z <= -3，不会穿过室内桌椅
    seed[i] = hash1(i * 9.83);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      ...shared,
      u_pixelRatio: { value: pixelRatio },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying float vAlpha;
      varying vec3 vColor;
      uniform float u_time;
      uniform float u_pixelRatio;
      uniform float u_spaceMix;
      uniform float u_zenithCalm;
      uniform float u_snowCover;
      uniform float u_fireflyStrength;
      uniform float u_blossomStrength;
      uniform vec3 u_blossomColor;
      uniform vec3 u_hearthWarm;

      void main() {
        vec3 p = position;
        float envVis = (1.0 - u_spaceMix) * (1.0 - u_zenithCalm * 0.85);
        float twinkle = 0.7;

        if (u_snowCover > 0.55) {
          p.y = mod(p.y + 2.2 - u_time * (0.65 + aSeed * 0.45), 9.0) - 2.2;
          p.x += sin(u_time * 0.8 + aSeed * 15.0) * 0.55;
          vColor = vec3(0.82, 0.92, 1.0);
          twinkle = 0.55 + 0.35 * sin(u_time * 1.5 + aSeed * 12.0);
        } else if (u_fireflyStrength > 0.5) {
          p.y = -1.3 + aSeed * 4.2 + cos(u_time * (0.55 + aSeed * 0.3) + aSeed * 16.0) * 0.55;
          p.x += sin(u_time * (0.45 + aSeed * 0.25) + aSeed * 20.0) * 0.95;
          vColor = mix(vec3(0.85, 1.15, 0.45), u_hearthWarm * 1.35, 0.42);
          twinkle = pow(max(0.0, sin(u_time * (1.6 + aSeed * 1.4) + aSeed * 28.0)), 3.0) * 1.35;
        } else {
          p.x = mod(p.x + 10.0 + u_time * (0.7 + aSeed * 0.45), 24.0) - 10.0;
          p.y = mod(p.y + 2.2 - u_time * (0.18 + aSeed * 0.14) + sin(u_time * 1.2 + aSeed * 10.0) * 0.35, 9.0) - 2.2;
          vColor = u_blossomColor;
          twinkle = (0.45 + 0.35 * sin(u_time * 2.0 + aSeed * 18.0)) * (0.45 + 0.55 * u_blossomStrength);
        }

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = max(-mv.z, 2.0);
        vAlpha = envVis * twinkle * (0.28 + aSeed * 0.42);
        gl_PointSize = clamp((1.3 + aSeed * 2.0) * (15.0 / dist) * u_pixelRatio, 1.1 * u_pixelRatio, 4.4 * u_pixelRatio);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha < 0.01) discard;
        float r = length(gl_PointCoord - 0.5);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.06, r) * vAlpha;
        gl_FragColor = vec4(vColor, a);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return {
    points,
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
