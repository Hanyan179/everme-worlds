import * as THREE from 'three';
import { assembleNow, RoomFurniture } from './roomGeometry';
import { contactShade, displayGlass } from './roomSurfaces';
import { createWorkbench } from './workbench';
import { createDeskScreens } from './deskScreens';
import type { HomeJourney } from '@/lib/homeJourney';

/** The display is the working surface. Keep the old handset at rest. */
export function createHomeObjects() {
  return assembleNow(buildHomeObjects());
}
export function* buildHomeObjects() {
  const rig = new RoomFurniture(),
    group = rig.group;
  const phoneRig = new RoomFurniture();
  group.add(phoneRig.group);
  const phoneEdge = phoneRig.finish(0x939da2, 0.28, 0.81);
  const shell = phoneRig.finish(0x3d4448, 0.43, 0.43);
  const rubber = phoneRig.finish(0x202428, 0.88);
  const phonePort = phoneRig.finish(0x11161b, 0.79);
  const wornSteel = phoneRig.finish(0x889195, 0.42, 0.81);
  const displays = createDeskScreens(phoneRig);
  yield;
  const desk = createWorkbench(displays.notebook);
  yield;
  const phoneGlass = displayGlass(phoneRig, displays.handset, true);
  phoneGlass.uniforms.u_emission.value = 0;
  const phoneShadowFn = contactShade(phoneRig);
  const port = rig.finish(0x11161b, 0.79);
  const shadow = contactShade(rig);
  const surface = 0.81;

  function plate(parent: THREE.Object3D, w: number, h: number, r: number, z: number, m: THREE.Material) {
    const s = new THREE.Shape();
    const x = w / 2,
      y = h / 2;
    s.moveTo(-x + r, -y);
    s.lineTo(x - r, -y);
    s.quadraticCurveTo(x, -y, x, -y + r);
    s.lineTo(x, y - r);
    s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y);
    s.quadraticCurveTo(-x, y, -x, y - r);
    s.lineTo(-x, -y + r);
    s.quadraticCurveTo(-x, -y, -x + r, -y);
    s.closePath();
    const g = new THREE.ShapeGeometry(s, 12);
    const p = g.getAttribute('position'),
      uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    return phoneRig.mesh(g, m, [0, 0, z], parent);
  }

  function slab(parent: THREE.Object3D, w: number, h: number, r: number, d: number, m: THREE.Material, bevel = 0.006) {
    const s = new THREE.Shape();
    const x = w / 2,
      y = h / 2;
    s.moveTo(-x + r, -y);
    s.lineTo(x - r, -y);
    s.quadraticCurveTo(x, -y, x, -y + r);
    s.lineTo(x, y - r);
    s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y);
    s.quadraticCurveTo(-x, y, -x, y - r);
    s.lineTo(-x, -y + r);
    s.quadraticCurveTo(-x, -y, -x + r, -y);
    s.closePath();
    return phoneRig.mesh(
      new THREE.ExtrudeGeometry(s, {
        depth: d,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 3,
        curveSegments: 12,
      }),
      m,
      [0, 0, 0],
      parent,
    );
  }

  function onDesk(x: number, z: number, yaw = 0, y = surface + 0.008) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    group.add(g);
    return g;
  }

  // Minimalist old phone isolated in phoneRig at (0.44, 0.819, 0.52) so hiding it hides its chassis cleanly
  const phone = new THREE.Group();
  phone.position.set(0.44, 0.819, 0.52);
  phone.scale.setScalar(0.82);
  phone.rotation.set(-Math.PI / 2, 0, -0.19);
  phoneRig.group.add(phone);
  slab(phone, 0.6, 1.18, 0.093, 0.036, wornSteel, 0.006);
  slab(phone, 0.594, 1.172, 0.088, 0.007, phonePort, 0.003).position.z = 0.04;
  plate(phone, 0.582, 1.161, 0.084, 0.051, phoneGlass);
  const speaker = phoneRig.box([-0.005, 0.515, 0.053], [0.114, 0.019, 0.004], phonePort, 0.002, phone);
  speaker.castShadow = false;
  for (let i = 0; i < 11; i++) phoneRig.box([-0.051 + i * 0.009, 0.515, 0.055], [0.003, 0.012, 0.002], shell, 0, phone);
  const lens = phoneRig.mesh(new THREE.CircleGeometry(0.015, 16), phoneEdge, [0.106, 0.514, 0.053], phone);
  lens.castShadow = false;
  phoneRig.mesh(
    new THREE.CircleGeometry(0.0105, 16),
    phoneRig.finish(0x283b4d, 0.18, 0.6),
    [0.106, 0.514, 0.055],
    phone,
  );
  phoneRig.box([-0.303, 0.205, 0.021], [0.009, 0.117, 0.019], phoneEdge, 0.004, phone);
  phoneRig.box([0.303, 0.149, 0.02], [0.009, 0.101, 0.019], phoneEdge, 0.004, phone);
  phoneRig.box([0, -0.592, 0.021], [0.095, 0.007, 0.014], phonePort, 0.003, phone);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 5; i++)
      phoneRig.box([sign * (0.081 + i * 0.019), -0.592, 0.021], [0.01, 0.004, 0.009], phonePort, 0.002, phone);
    for (const y of [-0.427, 0.42]) phoneRig.box([sign * 0.303, y, 0.017], [0.003, 0.009, 0.037], rubber, 0, phone);
  }
  const phoneShadow = phoneShadowFn(0.44, surface + 0.002, 0.52, 0.61, 1.12, -0.19);

  yield;
  // Quiet brass-and-lacquer fountain pen resting near the open journal
  const pen = onDesk(3.18, 0.34, 0.22, surface + 0.033);
  const penLacquer = rig.finish(0x2c3e42, 0.36, 0.48);
  const brassAccent = rig.finish(0xcba364, 0.3, 0.84);
  rig.rod([0, 0, -0.34], [0, 0, 0.35], 0.024, penLacquer, pen, 16);
  rig.rod([0, 0, -0.36], [0, 0, -0.2], 0.025, brassAccent, pen, 24);
  const nose = rig.mesh(new THREE.ConeGeometry(0.025, 0.06, 18), brassAccent, [0, 0, -0.39], pen);
  nose.rotation.x = -Math.PI / 2;
  rig.rod([0, 0, -0.42], [0, 0, -0.445], 0.004, port, pen, 8);
  rig.rod([0, 0, 0.35], [0, 0, 0.378], 0.024, brassAccent, pen);
  shadow(3.18, surface + 0.0015, 0.34, 0.08, 0.94, 0.22);

  // Hand-blown amber tea glass beside the lamp
  const cork = rig.finish(0x886c4d, 0.94);
  const cup = onDesk(3.48, -0.72, 0.08);
  rig.turned(
    [
      [0, 0],
      [0.16, 0],
      [0.174, 0.01],
      [0.174, 0.023],
      [0.162, 0.028],
      [0, 0.028],
    ],
    cork,
    [0, 0, 0],
    cup,
  );
  const clear = rig.own(
    new THREE.MeshStandardMaterial({
      color: 0xd3e4e1,
      roughness: 0.09,
      metalness: 0.1,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const glassWall = rig.turned(
    [
      [0.096, 0.03],
      [0.116, 0.035],
      [0.129, 0.065],
      [0.143, 0.352],
      [0.143, 0.37],
      [0.139, 0.377],
      [0.133, 0.374],
      [0.129, 0.36],
      [0.122, 0.079],
      [0.104, 0.06],
    ],
    clear,
    [0, 0, 0],
    cup,
  );
  glassWall.renderOrder = 3;
  const tea = rig.own(
    new THREE.ShaderMaterial({
      vertexShader: `varying vec3 n,v;varying float level;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;level=position.y/.25;
      gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec3 n,v;varying float level;
      void main(){vec3 N=normalize(n),V=normalize(v);float edge=1.-abs(dot(N,V));
        float surface=smoothstep(.96,1.,level);
        vec3 c=mix(vec3(.053,.014,.003),vec3(.30,.120,.025),.56*edge+.31*level);
        c=mix(c,vec3(.135,.061,.014),surface*.68);
        c+=vec3(.16,.104,.027)*pow(edge,6.);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
  rig.turned(
    [
      [0.124, 0.078],
      [0.13, 0.24],
      [0.129, 0.247],
      [0.127, 0.25],
      [0.119, 0.244],
      [0, 0.243],
    ],
    tea,
    [0, 0, 0],
    cup,
  );
  shadow(3.48, surface + 0.0015, -0.72, 0.44, 0.42);
  yield* phoneRig.batchSteps();
  yield* rig.batchSteps();
  group.add(desk.group);

  // Keep one small print beside the journal. The album already decoded
  // it. Nothing is requested or stored by the renderer.
  // Leave a clear strip above the spine, away from both the caption
  // and the pages. The same photograph fits the narrower phone lens.
  const print = onDesk(1.96, -1.021, 0.149, surface + 0.014);
  const paper = rig.finish(0xfff4df, 0.68);
  const frame = rig.box([0, 0, 0], [1, 0.009, 1], paper, 0.004, print);
  frame.castShadow = false;
  const shade = shadow(0, -0.011, 0, 1.085, 1.115, 0, print);
  shade.castShadow = false;
  const stock = rig.finish(0xf8f2e8, 0.581);
  const photo = rig.mesh(new THREE.PlaneGeometry(0.918, 0.849), stock, [0, 0.0056, -0.024], print);
  photo.rotation.x = -Math.PI / 2;
  photo.castShadow = false;
  stock.emissive.setHex(0xffffff);
  stock.emissiveIntensity = 0.359;
  let snapshot: HTMLImageElement | undefined;
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 1;
  const paint = sheet.getContext('2d');
  const texture = rig.own(new THREE.CanvasTexture(sheet));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  stock.map = stock.emissiveMap = texture;
  function develop(image?: HTMLImageElement) {
    if (snapshot === image) return;
    snapshot = image;
    // Dispose before changing the size of the backing store. A withdrawn
    // image must not survive in an offscreen buffer or a GPU texture.
    texture.dispose();
    sheet.width = sheet.height = 1;
    if (!image || !paint || !image.naturalWidth || !image.naturalHeight) return;
    const ratio = image.naturalWidth / image.naturalHeight;
    const w = Math.min(0.999, 0.858 * ratio),
      h = Math.min(0.838, 0.932 / ratio);
    print.scale.set(Math.max(0.525, w), 1, Math.max(0.481, h));
    sheet.width = Math.round(print.scale.x * 698);
    sheet.height = Math.round(print.scale.z * 646);
    const fit = Math.min(sheet.width / image.naturalWidth, sheet.height / image.naturalHeight);
    const dx = image.naturalWidth * fit,
      dy = image.naturalHeight * fit;
    paint.fillStyle = '#fff6e7';
    paint.fillRect(0, 0, sheet.width, sheet.height);
    paint.drawImage(image, (sheet.width - dx) / 2, (sheet.height - dy) / 2, dx, dy);
    texture.needsUpdate = true;
  }

  return {
    sketch: desk.sketch,
    album: desk.cover,
    monitor: desk.monitor,
    photo,
    group,
    update(view: HomeJourney | null, progress: number, showPhone: boolean, hour: number, seconds: number) {
      desk.group.visible = showPhone;
      // The monitor contains only the coast. Use the same light on either
      // side of an album visit, including while the page is remounting.
      desk.update(progress, hour, seconds);
      develop(showPhone ? view?.desk.gallery?.print : undefined);
      print.visible = !!snapshot && !!paint;
      const handset = showPhone && !print.visible;
      phoneRig.group.visible = handset;
      phone.visible = handset;
      phoneShadow.visible = handset;
      if (handset && view) {
        displays.update(view);
        phoneGlass.uniforms.u_emission.value = 0;
      }
    },
    dispose: () => {
      rig.dispose();
      desk.dispose();
      phoneRig.dispose();
    },
  };
}
