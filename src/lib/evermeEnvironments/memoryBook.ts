import * as THREE from 'three';
import { journalPrint } from '@/lib/chronicleCoast';
import type { HomeJourney } from '@/lib/homeJourney';
import type { StudyBookSpread, StudyBookState } from '@/store/evermeStage';
import { RoomFurniture } from './roomGeometry';
import { contactShade, wrapSurfaceText } from './roomSurfaces';
import { memoryWarmth } from './memoryStars';

function pageMark(c: CanvasRenderingContext2D, index: number) {
  // The number and the garden star share one printed margin. Both travel
  // with the turning leaf, including a return from the sky to this spread.
  const warmth = THREE.MathUtils.smoothstep(memoryWarmth(index), 0.22, 0.82);
  c.fillStyle = new THREE.Color(0x1c5273).lerp(new THREE.Color(0x9c4123), warmth).getStyle();
  c.fillRect(425, 0, 184, 125);
  c.fillStyle = '#fff2be';
  c.beginPath();
  c.moveTo(468, 35);
  c.quadraticCurveTo(472, 64, 499, 67);
  c.quadraticCurveTo(472, 70, 468, 99);
  c.quadraticCurveTo(464, 70, 437, 67);
  c.quadraticCurveTo(464, 64, 468, 35);
  c.fill();
  c.font = '600 61px Georgia, serif';
  c.fillText(String(index + 1).padStart(2, '0'), 508, 87, 88);
}

/** A spread uses only the current public profile. Turning a page never creates or edits a source entry. */
export function createMemoryBook(photo?: THREE.Mesh) {
  const rig = new RoomFurniture(),
    group = rig.group;
  const objects: { dispose(): void }[] = [];
  const cloth = rig.finish(0x2b323a, 0.9),
    ribbon = rig.finish(0x9d5c40, 0.8);
  const cut = document.createElement('canvas');
  cut.width = 300;
  cut.height = 96;
  const cc = cut.getContext('2d');
  if (cc) {
    cc.fillStyle = '#cbbfa8';
    cc.fillRect(0, 0, 300, 96);
    for (let i = 0; i < 27; i++) {
      const y = i * 3.69;
      cc.strokeStyle = i % 5 === 0 ? 'rgba(91,75,54,.42)' : 'rgba(115,101,79,.23)';
      cc.lineWidth = i % 5 === 0 ? 1.25 : 0.7;
      cc.beginPath();
      cc.moveTo(0, y);
      cc.bezierCurveTo(93, y + 1.6 * Math.sin(i), 190, y - 0.6, 300, y + 0.52 * Math.sin(i * 0.76));
      cc.stroke();
      cc.fillStyle = 'rgba(251,242,216,.29)';
      cc.fillRect(0, y + 1, 300, 0.75);
    }
  }
  const edgeMap = rig.own(new THREE.CanvasTexture(cut));
  edgeMap.colorSpace = THREE.SRGBColorSpace;
  edgeMap.anisotropy = 6;
  const paper = rig.own(new THREE.MeshStandardMaterial({ map: edgeMap, roughness: 0.96 }));
  const leftHalf = new THREE.Group();
  group.add(leftHalf);
  rig.box([0.8, 0.014, 0], [1.612, 0.049, 2.24], cloth, 0.014);
  for (const sign of [-1, 1]) {
    rig.box([sign * 0.787, 0.079, 0], [1.535, 0.082, 2.117], paper, 0.006, sign < 0 ? leftHalf : group);
  }
  const shade = contactShade(rig);
  shade(0.8, -0.0122, 0, 1.96, 2.52);
  const leftShade = shade(-0.8, -0.0122, 0, 1.96, 2.52);
  const binding = rig.box([0, 0.051, 0], [0.069, 0.12, 2.21], cloth, 0.022);
  for (const z of [-1.061, 1.061]) {
    for (let i = 0; i < 9; i++)
      rig.box([-0.037 + i * 0.009, 0.094, z], [0.008, 0.029, 0.017], i % 2 ? cloth : paper, 0.003);
  }
  const paperHeight = (u: number) => 0.132 + 0.061 * Math.sin(Math.PI * u) - 0.022 * Math.exp(-11 * u);
  const ribbonPath: [number, number, number][] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22,
      x = 0.07 + 0.075 * t + 0.018 * Math.sin(Math.PI * t),
      z = -0.87 + 1.927 * t;
    // The weave rides above the curved page, then folds over both the fore-edge and the wider cover.
    ribbonPath.push([x, z, paperHeight((x + 0.03 - 0.016) / 1.55) + 0.0035]);
  }
  ribbonPath.push(
    [0.145, 1.067, 0.148],
    [0.146, 1.075, 0.132],
    [0.146, 1.079, 0.062],
    [0.15, 1.087, 0.047],
    [0.154, 1.118, 0.045],
    [0.16, 1.135, 0.035],
    [0.171, 1.155, 0.005],
    [0.184, 1.192, -0.01],
    [0.201, 1.28, -0.011],
  );
  const rp: number[] = [],
    ri: number[] = [];
  ribbonPath.forEach(([x, z, y], i) => {
    rp.push(x - 0.03, y, z, x + 0.03, y, z - (i === ribbonPath.length - 1 ? 0.024 : 0));
    if (i) {
      const k = i * 2;
      ri.push(k - 2, k - 1, k, k, k - 1, k + 1);
    }
  });
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setIndex(ri);
  rg.computeVertexNormals();
  ribbon.side = THREE.DoubleSide;
  rig.mesh(rg, ribbon, [0, 0, 0]);
  function paperTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 848;
    const ctx = canvas.getContext('2d');
    const texture = rig.own(new THREE.CanvasTexture(canvas));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return { ctx, texture };
  }
  const stock = document.createElement('canvas');
  stock.width = 640;
  stock.height = 848;
  const sc = stock.getContext('2d');
  if (sc) {
    sc.fillStyle = '#e5dcc9';
    sc.fillRect(0, 0, 640, 848);
    let seed = 17011;
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    sc.strokeStyle = 'rgba(119,106,81,.12)';
    sc.lineWidth = 0.55;
    sc.beginPath();
    for (let i = 0; i < 3500; i++) {
      const x = rnd() * 640,
        y = rnd() * 848;
      sc.moveTo(x, y);
      sc.lineTo(x + 0.6 + 2.9 * rnd(), y + 0.75 * rnd());
    }
    sc.stroke();
  }
  function page(sign: number) {
    const sheetInk = paperTexture();
    const material = rig.own(
      new THREE.MeshStandardMaterial({ map: sheetInk.texture, roughness: 0.94, side: THREE.DoubleSide }),
    );
    const geo = new THREE.PlaneGeometry(1, 1, 32, 8);
    const pos = geo.getAttribute('position'),
      uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const u = sign > 0 ? uv.getX(i) : 1 - uv.getX(i);
      pos.setXYZ(i, sign * (0.016 + u * 1.55), paperHeight(u), (0.5 - uv.getY(i)) * 2.13);
    }
    geo.computeVertexNormals();
    const sheet = new THREE.Mesh(geo, material);
    (sign < 0 ? leftHalf : group).add(sheet);
    sheet.castShadow = true;
    sheet.receiveShadow = true;
    objects.push(geo);
    return { ...sheetInk, sheet };
  }
  const left = page(-1),
    right = page(1);
  const coverCanvas = document.createElement('canvas');
  coverCanvas.width = 640;
  coverCanvas.height = 848;
  const coverCtx = coverCanvas.getContext('2d');
  const coverTexture = new THREE.CanvasTexture(coverCanvas);
  coverTexture.colorSpace = THREE.SRGBColorSpace;
  coverTexture.anisotropy = 4;
  const coverInk = new THREE.MeshStandardMaterial({ map: coverTexture, roughness: 0.85 });
  const hinge = new THREE.Group();
  group.add(hinge);
  rig.box([0.8, 0, 0], [1.612, 0.049, 2.24], cloth, 0.014, hinge);
  const imprintGeo = new THREE.PlaneGeometry(1.575, 2.202);
  const imprint = new THREE.Mesh(imprintGeo, coverInk);
  imprint.rotation.x = -Math.PI / 2;
  imprint.position.set(0.8, 0.0258, 0);
  imprint.receiveShadow = true;
  hinge.add(imprint);
  objects.push(coverTexture, coverInk, imprintGeo);
  let lastStampTitle = '';
  let lastStampDate = '';
  function stamp(authorOrTitle: string, date: string) {
    if (!coverCtx || (lastStampTitle === authorOrTitle && lastStampDate === date)) return;
    lastStampTitle = authorOrTitle;
    lastStampDate = date;
    const c = coverCtx;
    c.fillStyle = '#2b323a';
    c.fillRect(0, 0, 640, 848);
    for (let x = 0; x < 640; x += 3) {
      c.fillStyle = x % 2 ? 'rgba(14,18,24,.22)' : 'rgba(186,182,174,.07)';
      c.fillRect(x, 0, 1, 848);
    }
    c.fillStyle = 'rgba(8,11,16,.16)';
    for (let y = 0; y < 848; y += 4) c.fillRect(0, y, 640, 1);
    c.strokeStyle = 'rgba(181,160,122,.72)';
    c.lineWidth = 1.5;
    c.strokeRect(44, 44, 552, 760);
    c.strokeStyle = 'rgba(181,160,122,.32)';
    c.strokeRect(54, 54, 532, 740);
    c.fillStyle = '#b5a07a';
    c.font = authorOrTitle.length > 10 ? '500 36px Georgia, "Songti SC", serif' : 'italic 48px Georgia, serif';
    const titleLines = wrapSurfaceText(c, authorOrTitle, 476).slice(0, 2);
    const startY = titleLines.length > 1 ? 464 : 520;
    titleLines.forEach((line, idx) => c.fillText(line, 78, startY + idx * 54, 480));
    c.font = '20px ui-monospace, monospace';
    c.fillStyle = 'rgba(181,160,122,.72)';
    c.fillText(date, 78, 742, 476);
    coverTexture.needsUpdate = true;
  }
  const front = paperTexture(),
    back = paperTexture();
  back.texture.wrapS = THREE.RepeatWrapping;
  back.texture.repeat.x = -1;
  back.texture.offset.x = 1;
  const columns = 32,
    rows = 9;
  const leafGeo = rig.own(new THREE.PlaneGeometry(1, 1, columns, rows));
  const movingPositions = leafGeo.getAttribute('position') as THREE.BufferAttribute;
  movingPositions.setUsage(THREE.DynamicDrawUsage);
  const turning = new THREE.Group();
  group.add(turning);
  for (const [ink, side] of [
    [front, THREE.FrontSide],
    [back, THREE.BackSide],
  ] as const) {
    const m = rig.own(new THREE.MeshStandardMaterial({ map: ink.texture, side, roughness: 0.93 }));
    const leaf = rig.mesh(leafGeo, m, [0, 0, 0], turning);
    leaf.frustumCulled = false;
  }
  let lastCurl = -1;
  let shadowCover = -1,
    shadowLeaf = -1;
  function curl(f: number) {
    if (f === lastCurl) return;
    lastCurl = f;
    const p = movingPositions,
      theta = Math.PI * f,
      bend = Math.sin(theta);
    for (let j = 0; j <= rows; j++) {
      const v = j / rows;
      let x = 0.013,
        y = 0.148;
      for (let i = 0; i <= columns; i++) {
        const u = i / columns;
        if (i) {
          const angle = theta + bend * (0.72 * (1 - 1.65 * u) + 0.24 * (v - 0.5));
          x += (1.55 / columns) * Math.cos(angle);
          y += (1.55 / columns) * Math.sin(angle);
        }
        p.setXYZ(j * (columns + 1) + i, x, y + 0.051 * Math.sin(Math.PI * u), (v - 0.5) * 2.117 + 0.052 * bend * u * u);
      }
    }
    p.needsUpdate = true;
    leafGeo.computeVertexNormals();
  }
  let miniature: ReturnType<typeof journalPrint> | undefined;
  function draw(
    target: ReturnType<typeof paperTexture>,
    title: string,
    date: string,
    author: string,
    side: number,
    body = '',
    pageIndex?: number,
    total = 0,
  ) {
    const c = target.ctx;
    if (!c) return;
    c.drawImage(stock, 0, 0);
    const light = c.createLinearGradient(0, 0, 640, 0);
    light.addColorStop(side < 0 ? 1 : 0, 'rgba(85,65,44,.21)');
    light.addColorStop(side < 0 ? 0.84 : 0.16, 'rgba(100,82,60,0)');
    light.addColorStop(side < 0 ? 0 : 1, 'rgba(100,82,60,0)');
    c.fillStyle = light;
    c.fillRect(0, 0, 640, 848);
    const marked = pageIndex !== undefined && pageIndex >= 0 && pageIndex < total;
    const margin = marked ? 84 : 57;
    c.fillStyle = marked ? '#413933' : '#685b4f';
    c.font = marked ? '600 43px ui-monospace, monospace' : '25px ui-monospace, monospace';
    c.fillText(date, margin, 101, marked ? 322 : 530);
    c.strokeStyle = '#a79679';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(margin, 125);
    c.lineTo(marked ? 609 : 578, 125);
    c.stroke();
    if (marked) pageMark(c, pageIndex);
    c.fillStyle = '#282e2e';
    c.font = '500 49px Georgia, "Songti SC", serif';
    const titleWidth = marked ? 514 : 532;
    const lines = wrapSurfaceText(c, title, titleWidth).slice(0, 4);
    lines.forEach((s, i) => c.fillText(s, margin, 220 + i * 66, titleWidth));
    c.font = '26px Georgia, "Songti SC", serif';
    c.fillStyle = '#4b473e';
    const bodyTop = Math.max(288, 231 + lines.length * 66);
    wrapSurfaceText(c, body, 526)
      .slice(0, Math.floor((702 - bodyTop) / 44))
      .forEach((s, i) => c.fillText(s, margin, bodyTop + i * 44));
    if (marked) {
      const card = (miniature ??= journalPrint())(pageIndex, total);
      const width = 448,
        height = 199,
        y = Math.max(bodyTop + 14, 422);
      c.save();
      c.translate(332, y + height * 0.5);
      c.rotate(-0.048);
      c.shadowColor = 'rgba(69,37,27,.32)';
      c.shadowOffsetY = 6;
      c.shadowBlur = 12;
      c.fillStyle = '#fff9df';
      c.fillRect(-width * 0.5 - 12, -height * 0.5 - 12, width + 24, height + 33);
      c.shadowColor = 'transparent';
      c.drawImage(card, -width * 0.5, -height * 0.5, width, height);
      c.restore();
    }
    c.fillStyle = '#8a5d47';
    c.font = 'italic 26px Georgia, serif';
    c.fillText(author, margin, 752, 530);
    target.texture.needsUpdate = true;
  }
  let lastEntries: HomeJourney['entries'] | undefined;
  let lastAuthor: string | undefined;
  let lastPersonal: boolean | undefined;
  let lastSpreads: readonly StudyBookSpread[] | undefined;
  let lastSpread = -1,
    lastUnder = -1;

  function applyOpenPose(opened: number) {
    hinge.rotation.z = opened * Math.PI;
    hinge.position.y = 0.237 - opened * 0.223;
    leftHalf.rotation.z = -Math.PI * (1 - opened);
    leftHalf.position.y = 0.246 * (1 - opened);
    binding.scale.y = 1 + 0.95 * (1 - opened);
    leftShade.visible = opened > 0.18;
    leftShade.scale.x = 1.96 * opened;
    leftShade.position.x = -0.8 * opened;
  }

  const projected = new THREE.Vector3();
  const corners = [-1.6, 1.6].flatMap((x) => [-1.1, 1.1].map((z) => new THREE.Vector3(x, 0.135, z)));

  return {
    group,
    illustration: right.sheet,
    /** Fit the whole paper into the space beside the text. Camera travel and page curl stay independent. */
    compose: (
      camera: THREE.PerspectiveCamera,
      position: number,
      portrait: boolean,
      pan: number,
      tilt: number,
      mix: number,
    ) => {
      const weight =
        mix *
        (portrait
          ? THREE.MathUtils.smootherstep(position, 0.267, 0.365)
          : THREE.MathUtils.smootherstep(position, 0.377, 0.537)) *
        (1 -
          (lastPersonal
            ? THREE.MathUtils.smoothstep(position, 0.59, 0.663)
            : THREE.MathUtils.smootherstep(position, 0.607, 0.687)));
      if (weight < 0.0001) return;
      group.updateWorldMatrix(true, false);
      let left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity;
      for (const point of corners) {
        projected.copy(point).applyMatrix4(group.matrixWorld).project(camera);
        if (projected.z <= -1 || projected.z >= 1) return;
        const x = 0.5 + projected.x * 0.5,
          y = 0.5 - projected.y * 0.5;
        left = Math.min(x, left);
        right = Math.max(x, right);
        top = Math.min(y, top);
        bottom = Math.max(y, bottom);
      }
      let zoom = Math.min(1, (portrait ? 0.858 : 0.506) / (right - left), (portrait ? 0.363 : 0.684) / (bottom - top));
      const unfolded = THREE.MathUtils.smootherstep(position, 0.365, 0.481);
      const cx = (portrait ? 0.382 + 0.118 * unfolded : 0.701) - pan * 0.013;
      let cy = portrait ? 0.308 : 0.521;
      // A photograph only exists after a visit to the album. Fit its real
      // upper edge below the header, keeping the book clear of the text.
      if (portrait && photo?.parent?.visible) {
        photo.updateWorldMatrix(true, false);
        const points = photo.geometry.getAttribute('position');
        let edge = top;
        for (let i = 0; i < points.count; i++) {
          projected.fromBufferAttribute(points, i).applyMatrix4(photo.matrixWorld).project(camera);
          edge = Math.min(edge, 0.5 - projected.y * 0.5);
        }
        zoom = Math.min(zoom, 0.376 / (bottom - edge));
        cy = Math.max(cy, 0.126 + zoom * ((top + bottom) * 0.5 - edge));
      }
      cy += tilt * 0.009;
      const aimX = 0.5 + zoom * ((left + right) * 0.5 - 0.5) - cx;
      const aimY = 0.5 + zoom * ((top + bottom) * 0.5 - 0.5) - cy;
      camera.zoom = THREE.MathUtils.lerp(1, zoom, weight);
      camera.setViewOffset(camera.aspect, 1, camera.aspect * aimX * weight, aimY * weight, camera.aspect, 1);
    },
    anchorLeftPage(out: THREE.Vector3) {
      group.updateMatrixWorld();
      return out.set(-0.78, 0.24, 0.06).applyMatrix4(group.matrixWorld);
    },
    anchorRightPage(out: THREE.Vector3) {
      group.updateMatrixWorld();
      return out.set(0.84, 0.24, 0.06).applyMatrix4(group.matrixWorld);
    },
    update(view: HomeJourney | null, position: number) {
      lastSpreads = undefined;
      const entries = view?.entries;
      const author = view?.author ?? '';
      const count = entries?.length ?? 0;
      const opened = view?.personal
        ? THREE.MathUtils.smootherstep(position, 0.36, 0.53)
        : THREE.MathUtils.smootherstep(position, 0.06, 0.42);
      applyOpenPose(opened);
      const pageNumber = THREE.MathUtils.clamp((position - 0.54) / 0.16, 0, 1) * Math.max(0, count - 1);
      // A reader can stay at the desk and turn one real leaf. A jump of
      // twenty years connects just the two chosen pages, without scrolling
      // past or painting every entry between them.
      const turn = view?.pageTurn;
      const lower = turn ? Math.min(turn.from, turn.to) : Math.floor(pageNumber),
        upper = turn ? Math.max(turn.from, turn.to) : Math.min(lower + 1, Math.max(count - 1, 0));
      const elapsed =
        turn && turn.from !== turn.to ? THREE.MathUtils.smoothstep(performance.now() - turn.started, 0, 680) : 1;
      const f = turn
        ? turn.from > turn.to
          ? 1 - elapsed
          : elapsed
        : THREE.MathUtils.smootherstep(pageNumber - lower, 0.055, 0.94);
      turning.visible = lower !== upper && f > 0 && f < 1;
      if (turning.visible) curl(f);
      const leafPose = turning.visible ? f : 0;
      const shadowChanged = Math.abs(opened - shadowCover) > 0.0001 || Math.abs(leafPose - shadowLeaf) > 0.0001;
      if (shadowChanged) {
        shadowCover = opened;
        shadowLeaf = leafPose;
      }
      const leftIndex = f === 1 ? upper : lower;
      const rightIndex = f > 0 ? upper : lower;
      if (lastAuthor !== author || lastEntries !== entries) stamp(author, entries?.at(0)?.year ?? '');
      if (
        lastEntries === entries &&
        lastAuthor === author &&
        lastPersonal === view?.personal &&
        lastSpread === leftIndex &&
        lastUnder === rightIndex
      )
        return shadowChanged;
      const leftRecord = entries?.[leftIndex],
        rightRecord = entries?.[rightIndex];
      draw(left, leftRecord?.subtitle.trim() ? leftRecord.subtitle : author, '', '', -1, leftRecord?.body);
      draw(
        right,
        rightRecord?.title ?? '',
        rightRecord?.year ?? '',
        author,
        1,
        '',
        view?.personal ? rightIndex : undefined,
        count,
      );
      if (leftIndex !== rightIndex) {
        draw(
          front,
          leftRecord?.title ?? '',
          leftRecord?.year ?? '',
          author,
          1,
          '',
          view?.personal ? leftIndex : undefined,
          count,
        );
        draw(back, rightRecord?.subtitle.trim() ? rightRecord.subtitle : author, '', '', -1, rightRecord?.body);
      }
      lastEntries = entries;
      lastAuthor = author;
      lastPersonal = view?.personal;
      lastSpread = leftIndex;
      lastUnder = rightIndex;
      return shadowChanged;
    },
    updateStudy(bookState: StudyBookState, coverOpen: number, pageIndex: number, cornerPeek = 0) {
      lastEntries = undefined;
      const opened = THREE.MathUtils.clamp(coverOpen, 0, 1);
      applyOpenPose(opened);
      stamp(bookState.coverTitle || bookState.author, bookState.coverDate);

      const spreads = bookState.spreads;
      const count = spreads.length;
      const maxIndex = Math.max(0, count - 1);
      const clamped = THREE.MathUtils.clamp(pageIndex, 0, maxIndex);
      const lower = Math.floor(clamped);
      const upper = Math.min(lower + 1, maxIndex);
      const turnF = THREE.MathUtils.smootherstep(clamped - lower, 0.04, 0.96);
      const activelyTurning = opened > 0.72 && lower !== upper && turnF > 0 && turnF < 1;
      const peekingCorner = opened > 0.72 && !activelyTurning && cornerPeek > 0.01 && count > 0;

      turning.visible = activelyTurning || peekingCorner;
      let leafPose = 0;
      if (activelyTurning) {
        leafPose = turnF;
        curl(leafPose);
      } else if (peekingCorner) {
        leafPose = cornerPeek * 0.16;
        curl(leafPose);
      }

      const shadowChanged = Math.abs(opened - shadowCover) > 0.0001 || Math.abs(leafPose - shadowLeaf) > 0.0001;
      if (shadowChanged) {
        shadowCover = opened;
        shadowLeaf = leafPose;
      }

      const leftIndex = turnF >= 0.99 ? upper : lower;
      const rightIndex = turnF > 0.01 ? upper : lower;
      if (
        lastSpreads === spreads &&
        lastAuthor === bookState.author &&
        lastSpread === leftIndex &&
        lastUnder === rightIndex
      ) {
        return shadowChanged;
      }

      const cur = spreads.at(leftIndex);
      const nxt = spreads.at(rightIndex) ?? cur;
      const pageLeftFooter = cur?.pageLabel ?? bookState.author;
      const leftHead = cur?.subtitle?.trim() ? cur.subtitle : (cur?.title ?? bookState.coverTitle);
      draw(left, leftHead, cur?.meta ?? bookState.coverDate, pageLeftFooter, -1, cur?.body ?? '');
      draw(
        right,
        nxt?.title ?? bookState.coverTitle,
        nxt?.meta ?? bookState.coverDate,
        nxt?.pageLabel ?? bookState.author,
        1,
        nxt?.body ?? '',
      );
      const leafFront = spreads.at(lower) ?? cur;
      const leafBack = spreads.at(upper) ?? nxt;
      draw(
        front,
        leafFront?.title ?? bookState.coverTitle,
        leafFront?.meta ?? bookState.coverDate,
        leafFront?.pageLabel ?? bookState.author,
        1,
        leafFront?.body ?? '',
      );
      draw(
        back,
        leafBack?.subtitle?.trim() ? leafBack.subtitle : (leafBack?.title ?? bookState.coverTitle),
        leafBack?.meta ?? bookState.coverDate,
        leafBack?.pageLabel ?? bookState.author,
        -1,
        leafBack?.body ?? '',
      );

      lastSpreads = spreads;
      lastAuthor = bookState.author;
      lastSpread = leftIndex;
      lastUnder = rightIndex;
      return shadowChanged;
    },
    dispose() {
      rig.dispose();
      objects.forEach((x) => x.dispose());
    },
  };
}
