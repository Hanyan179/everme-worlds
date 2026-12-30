import * as THREE from 'three';
import { PRODUCT_BRAND } from '@/lib/productBrand';
import type { RoomFurniture } from './roomGeometry';

export const deskLampPosition = new THREE.Vector3(4.15, 1.92, -0.78);
export const deskLampAim = new THREE.Vector3(2.35, 0.78, 0.3);

/** Luminous Blue-Hour Coastal PMREM: slate enclosure, cerulean twilight + turquoise sea bounce, warm brass lamp. */
export function createStudyEnvMap(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const roomBox = new THREE.BoxGeometry(18, 11, 18);
  const roomMat = new THREE.MeshBasicMaterial({ color: 0x182436, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(roomBox, roomMat));

  const windowGeo = new THREE.PlaneGeometry(11.5, 4.5);
  const windowMat = new THREE.MeshBasicMaterial({ color: 0x4a7eb0 });
  const windowMesh = new THREE.Mesh(windowGeo, windowMat);
  windowMesh.position.set(1.2, 2.7, -7.8);
  envScene.add(windowMesh);

  const seaBounceGeo = new THREE.PlaneGeometry(11.5, 2.0);
  const seaBounceMat = new THREE.MeshBasicMaterial({ color: 0x2a8c9e });
  const seaBounce = new THREE.Mesh(seaBounceGeo, seaBounceMat);
  seaBounce.position.set(1.2, 0.25, -7.6);
  envScene.add(seaBounce);

  const horizonGeo = new THREE.PlaneGeometry(11.5, 0.7);
  const horizonMat = new THREE.MeshBasicMaterial({ color: 0xc98862 });
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
  horizonMesh.position.set(1.8, 1.25, -7.7);
  envScene.add(horizonMesh);

  const lampGeo = new THREE.SphereGeometry(1.15, 16, 12);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffc680 });
  const lampMesh = new THREE.Mesh(lampGeo, lampMat);
  lampMesh.position.set(4.1, 2.0, -0.7);
  envScene.add(lampMesh);

  const deskBounceGeo = new THREE.PlaneGeometry(8, 5);
  const deskBounceMat = new THREE.MeshBasicMaterial({ color: 0x3b2b20 });
  const deskBounce = new THREE.Mesh(deskBounceGeo, deskBounceMat);
  deskBounce.rotation.x = -Math.PI / 2;
  deskBounce.position.set(1.5, -2.0, 0);
  envScene.add(deskBounce);

  const target = pmrem.fromScene(envScene, 0.06);
  roomBox.dispose();
  roomMat.dispose();
  windowGeo.dispose();
  windowMat.dispose();
  seaBounceGeo.dispose();
  seaBounceMat.dispose();
  horizonGeo.dispose();
  horizonMat.dispose();
  lampGeo.dispose();
  lampMat.dispose();
  deskBounceGeo.dispose();
  deskBounceMat.dispose();
  pmrem.dispose();
  return target;
}

/** The open journal and the devices share the same Latin word and CJK line breaks. */
export function wrapSurfaceText(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const c of text.match(/[A-Za-z0-9]+(?:[-’'][A-Za-z0-9]+)*|[\s\S]/gu) ?? []) {
    if (c === '\n' || (line && ctx.measureText(line + c).width > width)) {
      lines.push(line);
      line = '';
      if (c === '\n') continue;
    }
    line += c;
  }
  if (line) lines.push(line);
  return lines;
}

const lattice = new Float32Array(256);
let randomState = 0x42c61;
for (let n = 0; n < lattice.length; n++) {
  randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
  lattice[n] = randomState / 4294967296;
}
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u *= u * (3 - 2 * u);
  v *= v * (3 - 2 * v);
  const k = i + 47 * j,
    a = lattice[k & 255],
    b = lattice[(k + 1) & 255],
    c = lattice[(k + 47) & 255],
    d = lattice[(k + 48) & 255];
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
function dataTexture(bytes: Uint8Array, w: number, h: number, srgb = false) {
  const map = new THREE.DataTexture(bytes, w, h);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4;
  if (srgb) map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;
  return map;
}

/** Dark oiled smoked walnut boards with subtle cathedral grain and anisotropic-style sheen. */
export function walnutBoards() {
  const w = 768,
    h = 384,
    rgb = new Uint8Array(w * h * 4),
    surface = new Uint8Array(w * h * 4);
  function draw(top: number, bottom: number) {
    for (let y = top; y < bottom; y++)
      for (let x = 0; x < w; x++) {
        const u = x / w,
          v = y / h,
          board = Math.floor(v * 4),
          cut = v * 4 - board;
        const wave = noise(u * 3.8 + 8, board * 8.13 + cut * 2.2);
        const drift = (wave - 0.5) * 0.115 + 0.036 * Math.sin(u * 7 + board * 1.83);
        const rings = Math.sqrt((cut + 0.46 + drift) ** 2 + (0.87 * (u - 0.26 - board * 0.14)) ** 2);
        const growth = 0.5 + 0.5 * Math.sin(rings * 57 + 2.9 * noise(u * 4.3, cut * 7 + board * 11));
        const fibre = noise(u * 17.8 + board * 9, (cut + drift) * 160);
        const pores = Math.max(0, noise(u * 85, (cut + drift) * 226) - 0.68) * 2.6;
        const fleck = noise(x * 0.77, y * 1.27) - 0.5;
        const seam = Math.min(1, Math.min(cut, 1 - cut) * 410);
        const grain =
          7.8 * (growth - 0.49) + 12 * (fibre - 0.5) - 11 * pores + 2.8 * fleck + (lattice[board * 31] - 0.45) * 8;
        const i = (y * w + x) * 4;
        rgb[i] = Math.max(12, Math.min(255, (64 + grain * 0.92) * (0.85 + 0.15 * seam)));
        rgb[i + 1] = Math.max(10, Math.min(255, (44 + grain * 0.66) * (0.85 + 0.15 * seam)));
        rgb[i + 2] = Math.max(8, Math.min(255, (32 + grain * 0.48) * (0.85 + 0.15 * seam)));
        rgb[i + 3] = 255;
        surface[i] = Math.max(0, Math.min(255, 128 + 20 * (fibre - 0.5) - 21 * pores + 3 * fleck));
        surface[i + 1] = Math.max(0, Math.min(255, 191 + 24 * (fibre - 0.5) + 16 * pores));
        surface[i + 2] = 0;
        surface[i + 3] = 255;
      }
  }
  return { draw, pixels: { rgb, surface, w, h } };
}
export function walnutPixels() {
  const boards = walnutBoards();
  boards.draw(0, boards.pixels.h);
  return boards.pixels;
}
export function deskWalnut(rig: RoomFurniture, grain = walnutPixels()) {
  const { rgb, surface, w, h } = grain;
  const map = rig.own(dataTexture(rgb, w, h, true)),
    detail = rig.own(dataTexture(surface, w, h));
  return rig.own(
    new THREE.MeshStandardMaterial({
      map,
      bumpMap: detail,
      bumpScale: 0.005,
      roughnessMap: detail,
      roughness: 0.64,
      metalness: 0.03,
    }),
  );
}

export function contactShade(rig: RoomFurniture) {
  const n = 64,
    bytes = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = Math.abs((2 * (x + 0.5)) / n - 1),
        v = Math.abs((2 * (y + 0.5)) / n - 1);
      const d = Math.hypot(Math.max(0, u - 0.64), Math.max(0, v - 0.64)) / 0.36;
      const a = 1 - THREE.MathUtils.smootherstep(d, 0, 1);
      const k = (y * n + x) * 4;
      bytes[k] = bytes[k + 1] = bytes[k + 2] = 255;
      bytes[k + 3] = Math.round(a * 255);
    }
  const map = rig.own(dataTexture(bytes, n, n));
  const material = rig.own(
    new THREE.MeshBasicMaterial({
      map,
      color: 0x211b1d,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const plane = rig.own(new THREE.PlaneGeometry(1, 1));
  return (x: number, y: number, z: number, w: number, d: number, angle = 0, parent: THREE.Object3D = rig.group) => {
    const pad = rig.mesh(plane, material, [x, y, z], parent);
    pad.rotation.order = 'YXZ';
    pad.rotation.set(-Math.PI / 2, angle, 0, 'YXZ');
    pad.scale.set(w, d, 1);
    pad.receiveShadow = false;
    pad.renderOrder = 1;
    return pad;
  };
}

/** Quiet mineral lime plaster catching blue-hour sea-window skylight and warm lamp bounce. */
export function roomPlaster(rig: RoomFurniture, color: number, windowDay: THREE.IUniform<number>) {
  const m = rig.finish(color, 0.94);
  m.onBeforeCompile = (shader) => {
    shader.uniforms.windowDay = windowDay;
    shader.vertexShader =
      'varying vec3 vRoomPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\n vRoomPos=(modelMatrix*vec4(transformed,1.)).xyz;',
      );
    shader.fragmentShader =
      'varying vec3 vRoomPos;uniform float windowDay;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
      vec3 p=vRoomPos;
      float vertical=min(abs(p.y-5.5),abs(p.y+.03)),sides=min(abs(p.x+10.5),abs(p.x-10.5));
      float corner=exp(-2.4*vertical)+.68*exp(-2.8*sides);
      vec2 nearest=max(vec2(0.),max(vec2(-6.8,0.35)-p.xy,p.xy-vec2(8.8,5.05)));
      float daylight=exp(-.46*length(nearest)-.18*abs(p.z+4.55));
      float warmPool=exp(-.32*length(p-vec3(4.1,1.9,-1.2)));
      float stipple=fract(sin(dot(floor(p*108.),vec3(17.31,113.4,33.71)))*43758.54)-.5;
      diffuseColor.rgb*=mix(vec3(.58,.64,.74),vec3(.92,1.02,1.16),daylight)*(1.-.26*min(1.,corner))*(1.+.04*stipple);
      float sunset=smoothstep(.093,.257,windowDay)*(1.-smoothstep(.403,.741,windowDay));
      diffuseColor.rgb+=vec3(.028,.018,.009)*warmPool;
      diffuseColor.rgb+=vec3(.147,.061,.023)*daylight*sunset*exp(-.36*abs(p.y-1.63));
    `,
      );
  };
  return m;
}

/** The two wallpapers share the glass. Only the large display follows the daylight study. */
export function orbitalScreen(rig: RoomFurniture) {
  const canvas = document.createElement('canvas');
  canvas.width = 864;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const sky = ctx.createLinearGradient(0, 0, 800, 460);
    sky.addColorStop(0, '#111b2b');
    sky.addColorStop(0.65, '#162f43');
    sky.addColorStop(1, '#34404a');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 864, 480);
    let seed = 21803;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let n = 0; n < 205; n++) {
      const x = rand() * 864,
        y = rand() * 480,
        r = 0.3 + rand() ** 3 * 1.07;
      ctx.fillStyle = 'rgba(212,228,237,' + (0.24 + 0.6 * rand()) + ')';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    }
    // Model a sunlit cloud deck on a sphere. Latitude and longitude compress the clouds at the horizon.
    const cx = 626,
      cy = 734,
      radius = 525;
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height),
      px = pixels.data;
    for (let y = cy - radius - 22; y < canvas.height; y++)
      for (let x = 0; x < canvas.width; x++) {
        const nx = (x - cx) / radius,
          ny = (cy - y) / radius,
          q = nx * nx + ny * ny;
        if (q > 1.083) continue;
        const rad = Math.sqrt(q),
          h = (rad - 1) * radius,
          i = (y * canvas.width + x) * 4;
        const sun = Math.exp(-((nx - 0.28) ** 2) * 16);
        if (h > 0) {
          const halo = Math.exp(-h / (3.2 + 4.3 * sun));
          px[i] += halo * (68 + 100 * sun);
          px[i + 1] += halo * (99 + 75 * sun);
          px[i + 2] += halo * (132 + 36 * sun);
          continue;
        }
        const nz = Math.sqrt(1 - q),
          lat = Math.asin(ny),
          lon = Math.atan2(nx, nz);
        const weather = noise(lon * 3.7 + 9, lat * 5.9 + 2);
        const weave = noise(lon * 16 + weather * 2, lat * 35 + weather * 3);
        const thread = noise(lon * 39 + 4 * weave, lat * 110 + 4 * weather);
        const vapor = THREE.MathUtils.smoothstep(
          0.53 * weave + 0.27 * thread + 0.2 * noise(lon * 7, lat * 14),
          0.43,
          0.72,
        );
        const lit = Math.max(0, nx * 0.39 + ny * 0.68 - nz * 0.71);
        const rim = Math.exp(-nz * 13),
          sunlit = lit * (0.32 + 0.65 * Math.max(0, 1 - nz)),
          cloud = vapor * (0.18 + 0.82 * sunlit);
        px[i] = 12 + lit * 23 + cloud * 114 + rim * (47 + 103 * sun);
        px[i + 1] = 30 + lit * 41 + cloud * 110 + rim * (74 + 73 * sun);
        px[i + 2] = 46 + lit * 60 + cloud * 96 + rim * (98 + 30 * sun);
      }
    ctx.putImageData(pixels, 0, 0);
    ctx.strokeStyle = 'rgba(175,194,205,.36)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(581, 251, 264, 56, -0.25, 0.25, Math.PI * 1.6);
    ctx.stroke();
    ctx.fillStyle = '#d4ad84';
    ctx.beginPath();
    ctx.arc(464, 234, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#233344';
    ctx.fillRect(0, 0, 864, 47);
    for (const [i, color] of ['#ca9786', '#c4ae86', '#8aab9e'].entries()) {
      ctx.beginPath();
      ctx.fillStyle = color;
      ctx.arc(24 + i * 16, 23, 4.5, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.fillStyle = '#172635';
    ctx.beginPath();
    ctx.roundRect(173, 7, 518, 31, 8);
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#a7bdc4';
    ctx.font = '19px ui-monospace, monospace';
    ctx.fillText('/worlds/earth', 432, 29);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8e9e1';
    ctx.font = '66px Georgia,serif';
    ctx.fillText(PRODUCT_BRAND.name, 59, 183);
    ctx.font = 'italic 25px Georgia,serif';
    ctx.fillStyle = '#b7cdd0';
    ctx.fillText(PRODUCT_BRAND.tagline, 62, 223);
  }
  const tex = rig.own(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Screen emission sits underneath the glass, inside the handset bezel and clear of the earpiece. */
export function displayGlass(rig: RoomFurniture, image: THREE.Texture, handheld = false) {
  return rig.own(
    new THREE.ShaderMaterial({
      uniforms: {
        u_screen: { value: image },
        u_lamp: { value: deskLampPosition },
        u_emission: { value: handheld ? 0.9 : 0.72 },
        u_coast: { value: new THREE.Vector2() },
      },
      defines: handheld ? { HANDSET: 1 } : {},
      vertexShader: `varying vec3 wp;varying vec3 wn;varying vec2 st;
      void main(){st=uv;wp=(modelMatrix*vec4(position,1.)).xyz;wn=normalize(mat3(modelMatrix)*normal);
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
      fragmentShader: `uniform sampler2D u_screen;uniform vec3 u_lamp;uniform float u_emission;varying vec3 wp;varying vec3 wn;varying vec2 st;
      float band(float a,float b,float x,float feather){return smoothstep(a-feather,a+feather,x)*(1.-smoothstep(b-feather,b+feather,x));}
      #ifndef HANDSET
      uniform vec2 u_coast;
      float speck(vec2 cell) {
        vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      // The same two towers visible from the garden, etched into the
      // desktop print. The lit deck and its reflection follow the dial.
      vec3 bridge(vec3 color,float x,float y,float lamp,float ripple,float pixel){
        float span=abs(x);
        float pier=abs(span-.251);
        float deck=.047-.061*x*x;
        float rise=clamp(1.-pier/(span<.251?.251:.395),0.,1.);
        float cable=deck+.013+.134*rise*rise;
        float height=deck+.152;
        float reach=1.-smoothstep(.536,.676,span);
        float road=1.-smoothstep(.002,.006+pixel,abs(y-deck));
        float wire=1.-smoothstep(0.,.002+pixel,abs(y-cable));
        float mast=(1.-smoothstep(.003,.005+pixel,pier))*band(-.018,height,y,pixel);
        float interval=abs(fract(x/.031375+.5)-.5)*.031375;
        float hanger=(1.-smoothstep(0.,.001+pixel,interval))*band(deck,cable,y,pixel);
        float steel=max(max(road,mast),max(.77*wire,.32*hanger))*reach;
        color=mix(color,vec3(.014,.024,.043),.92*steel);
        float lamps=road*(.21+.68*exp(-interval*186.))+.48*wire;
        float beacon=exp(-length(vec2(pier,y-height))*151.);
        float wake=exp(-abs(pier-.009*ripple)*62.)*exp(-abs(y)*12.)
          *smoothstep(.03,1.56,ripple)*(1.-smoothstep(-.023,-.006,y));
        return color+lamp*vec3(1.,.476,.137)*(reach*lamps+2.29*beacon+.86*wake);
      }
      vec3 coast(vec2 uv,vec3 printColor) {
        float hour=u_coast.x, time=u_coast.y;
        float dusk=smoothstep(.03,.49,hour)*(1.-smoothstep(.52,.85,hour));
        float night=smoothstep(.48,.98,hour);
        float y=uv.y-.40936; // horizon on the original canvas
        float x=1.697*(uv.x-mix(.256,.466,hour));
        vec2 point=vec2(x,y-.189+.317*hour);
        float gap=length(point);
        vec3 color=mix(printColor*vec3(.99,1.12,1.26),printColor*vec3(.115,.191,.335),night);
        color+=vec3(.58,.114,.027)*exp(-4.*abs(y))*dusk;
        color*=mix(1.,.48,night*(1.-smoothstep(.00,.27,abs(y))));
        float pixel=clamp(fwidth(uv.y),.001,.031);
        float waves=0.;
        if(y>0.) {
          float aa=clamp(fwidth(gap),.0008,.009);
          float disk=1.-smoothstep(.018-aa,.018+aa,gap);
          color+=(vec3(2.4,1.83,1.35)*disk+vec3(1.3,.55,.19)*exp(-15.*gap))*(1.-night);
          // A pair of colours like the two stars at arrival.
          vec2 cell=uv*vec2(53.,32.);
          float r=speck(floor(cell));
          float dotLight=1.-smoothstep(.032,.124,length(fract(cell)-.5));
          color+=mix(vec3(.46,.77,1.),vec3(1.,.64,.23),step(.95,r))*dotLight
                *step(.899,r)*night*smoothstep(.05,.21,y)*(.72+.28*sin(1.7*time+r*92.));
        } else {
          waves=sin(392.*y+.65*sin(20.*x)+time*1.53)+sin(246.*y+4.*x-time*1.32);
          float fleck=smoothstep(.11,1.59,waves)*exp(-abs(x+.019*waves)/(.014-.234*y));
          color+=vec3(.84,.53,.29)*fleck*(1.-night)*smoothstep(0.,.024,-y);
        }
        return bridge(color,1.697*(uv.x-.635),y,smoothstep(.37,.85,hour),waves,pixel);
      }
      #endif
      void main(){
        vec3 view=normalize(cameraPosition-wp),n=normalize(wn),r=reflect(-view,n);
        float facing=clamp(dot(n,view),0.,1.);
        float shade=clamp(.48+.42*r.y+.09*r.x,0.,1.);
        vec3 c=mix(vec3(.0016,.0022,.0031),vec3(.006,.010,.016),shade);
        float t=(-4.6-wp.z)/(abs(r.z)<.001?.001:r.z);vec2 frame=wp.xy+t*r.xy;
        float opening=step(.01,t)*band(-6.8,8.8,frame.x,.14)*band(.35,5.05,frame.y,.12);
        float mullion=(1.-.48*exp(-16.*abs(frame.x+1.6)))*(1.-.48*exp(-16.*abs(frame.x-4.1)));
        float fresnel=.35+.65*pow(1.-facing,2.);
        c+=vec3(.078,.138,.208)*opening*mullion*fresnel;
        vec3 lamp=normalize(u_lamp-wp);
        float spec=max(0.,dot(r,lamp));c+=vec3(.65,.42,.20)*pow(spec,94.)+vec3(.10,.056,.026)*pow(spec,16.);
        c+=vec3(.042,.056,.068)*pow(1.-facing,3.);
        vec2 panel=st;float ink=1.;
        #ifdef HANDSET
          panel=(st-vec2(.034,.055))/vec2(.932,.85);
          vec2 halfSize=vec2(.5,.91);
          vec2 edge=abs((panel-.5)*2.*halfSize)-halfSize+.052;
          float sdf=length(max(edge,0.))+min(max(edge.x,edge.y),0.)-.052;
          float aa=max(.0005,fwidth(sdf));
          ink=1.-smoothstep(-aa,aa,sdf);
          vec2 mark=(st-vec2(.715,.71))*vec2(1.,1.91);
          float arc=length(mark+vec2(.038*sin(mark.y*18.),0.));
          float swipe=exp(-35.*abs(arc-.165))*smoothstep(.02,.15,mark.x);
          c+=vec3(.006,.007,.007)*swipe*(.22+.78*opening);
          for(int i=0;i<7;i++){
            float k=float(i);vec2 q=st-vec2(.917+.0045*k,.107+.018*k);
            float line=abs(q.y-.32*q.x);
            float hair=(1.-smoothstep(0.,max(.00062,fwidth(line)),line))*exp(-2100.*q.x*q.x);
            c+=vec3(.0064)*hair*(.4+.6*(1.-facing));
          }
        #endif
        // A white page on an LCD should never light the room like the lamp.
        // Keep shadow contrast, roll off highlights below the bloom threshold.
        vec3 page=texture2D(u_screen,clamp(panel,0.,1.)).rgb;
        #ifndef HANDSET
          page=coast(panel,page);
        #endif
        page*=u_emission*ink;
        float peak=max(page.r,max(page.g,page.b));
        c+=page/(1.+.99*max(0.,peak-.177));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
    }),
  );
}
