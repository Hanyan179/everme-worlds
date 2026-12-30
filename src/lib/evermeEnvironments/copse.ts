// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { random } from './landscapes/common';

// A small hand-coloured foliage atlas. R is the wood, G the light
// caught by a leaf cluster, and B its dark underside. One geometry can
// keep its silhouette while season and time move independently.
const width = 1024,
  height = 512;
function paint(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) {
  const r = random(40287);
  for (let i = 0; i < 2; i++) {
    g.save();
    g.translate(512 * i, 0);
    const bunches: number[][] = [];
    function limb(x: number, y: number, angle: number, length: number, w: number, level: number) {
      const u = x + Math.cos(angle) * length,
        v = y + Math.sin(angle) * length;
      g.lineWidth = w;
      g.strokeStyle = 'rgb(193 0 0)';
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo((x + u) * 0.5 + w * 0.47, (y + v) * 0.5, u, v);
      g.stroke();
      if (level < 1) {
        bunches.push([u, v, 17 + 14 * r()]);
        return;
      }
      for (let k = -1; k < 2; k++) {
        const next = angle + k * (0.574 + 0.372 * r()) + 0.411 * (r() - 0.5);
        limb(u, v, next, length * (0.47 + 0.284 * r()), w * 0.632, level - 1);
      }
    }
    if (!i) {
      limb(253, 504, -1.532, 146, 16, 5);
      limb(249, 441, -2.128, 111, 9, 4);
      limb(252, 417, -0.831, 117, 11, 4);
    } else {
      g.fillStyle = 'rgb(161 0 0)';
      g.fillRect(251, 49, 8, 459);
      for (let k = 0; k < 53; k++) {
        const a = k / 53,
          y = 47 + a * 401;
        const len = 4 + a ** 0.677 * (106 + 68 * r());
        for (const s of [-1, 1]) {
          const h = r() * 0.37 + 0.11;
          for (let j = 0; j < 9; j++) {
            const u = j / 9;
            bunches.push([255 + s * (u * len), y + h * (u * len) + r() * 11, 5 + 13 * (1 - u) + 11 * a]);
          }
        }
      }
    }
    for (const [x, y, d] of bunches) {
      const shade = Math.max(0.07, (0.37 + r() * 0.668) * (1.21 - (0.62 * y) / 512));
      for (let k = 0; k < 5; k++) {
        const s = r() * 6.283;
        g.fillStyle = `rgb(0 ${Math.round(shade * (72 + 27 * r()))} 154)`;
        g.beginPath();
        g.ellipse(
          x + Math.cos(s) * d * 0.447,
          y + Math.sin(s) * d * 0.46,
          d * (0.39 + r() * 0.44),
          d * (i ? 0.317 : 0.48),
          i ? 0.27 * Math.sign(x - 256) : s,
          0,
          6.283,
        );
        g.fill();
      }
      for (let j = 0; j < 32; j++) {
        const a = r() * 6.28,
          b = Math.sqrt(r()) * d * 1.361;
        const px = x + b * Math.cos(a),
          py = y + 0.836 * b * Math.sin(a);
        g.fillStyle = `rgb(0 ${Math.round(Math.min(255, shade * (py > y ? 112 : 176) * (r() * 0.74 + 0.96)))} ${Math.round(57 + 87 * r())})`;
        g.beginPath();
        g.ellipse(px, py, 2 + r() * 5, 1.67 + r() * 2.43, a, 0, 6.283);
        g.fill();
      }
    }
    g.restore();
  }
}

// Preparing the crown involves thousands of small strokes. Send pixels
// back with the terrain buffers, keeping all that paint off the walk.
export function crownPixels() {
  if (typeof OffscreenCanvas === 'undefined') return;
  const surface = new OffscreenCanvas(width, height);
  const context = surface.getContext('2d', { willReadFrequently: true });
  if (!context) return;
  paint(context);
  return new Uint8Array(context.getImageData(0, 0, width, height).data.buffer);
}

function crowns(pixels?: Uint8Array) {
  if (pixels) {
    const map = new T.DataTexture(pixels, width, height, T.RGBAFormat);
    map.flipY = true;
    map.generateMipmaps = true;
    map.minFilter = T.LinearMipmapLinearFilter;
    map.magFilter = T.LinearFilter;
    map.needsUpdate = true;
    return map;
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context) paint(context);
  return new T.CanvasTexture(canvas);
}
export function copse(
  parent: T.Object3D,
  clock: T.IUniform<number>,
  dusk: T.IUniform<number>,
  cells: number[][],
  pixels?: Uint8Array,
) {
  const sheet = crowns(pixels);
  sheet.anisotropy = 4;
  const geometry = new T.PlaneGeometry(1, 1, 2, 3);
  geometry.translate(0, 0.5, 0);
  const leaves = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { clock, dusk, sheet: { value: sheet } },
    vertexShader: `uniform float clock;varying vec2 st;varying vec3 tint,p;
   void main(){
     vec4 v=instanceMatrix*vec4(position,1.);
     st=vec2(.5*uv.x+.5*step(.58,instanceColor.b),uv.y);
     v.x+=.019*uv.y*uv.y*sin(v.z*2.632+v.x*.716+clock*.64);
     p=v.xyz;tint=instanceColor;
     gl_Position=projectionMatrix*viewMatrix*v;
   }`,
    fragmentShader: `uniform sampler2D sheet;uniform float dusk;varying vec3 p,tint;varying vec2 st;
   void main(){
     vec4 sample0=texture2D(sheet,st);if(sample0.a<.405)discard;
     float strong=clamp(sample0.g-.134*sample0.b,0.,1.);
     float depth=distance(cameraPosition,p);
     float rim=1.-smoothstep(.405,.83,sample0.a);
     float back=smoothstep(.0,.68,1.-fract(st.x*2.))*smoothstep(.09,.92,st.y);
     float glints=(.26*rim+strong*strong)*back;
     float slope=smoothstep(-.21,.87,st.y-.21*fract(st.x*2.));
     vec3 shadow=vec3(.107,.091,.124);
     vec3 autumn=mix(vec3(.378,.132,.119),vec3(.921,.398,.094),tint.y);
     vec3 green=mix(vec3(.074,.12,.143),vec3(.347,.384,.237),tint.y);
     vec3 base=mix(autumn,green,step(.59,tint.z));
     vec3 col=mix(shadow,base,clamp((.33+.6*slope)*(.38+strong)*tint.x,0.,1.));
     col+=vec3(.736,.483,.151)*strong*strong*slope*(1.-step(.59,tint.z)*.72);
     col=mix(col,vec3(.157,.069,.057),sample0.r);
     col+=vec3(.763,.461,.158)*glints*.612;
     float far=smoothstep(1.6,71.,depth);
     vec3 haze=mix(vec3(.447,.213,.278),vec3(.924,.56,.404),far);
     col=mix(col,haze,far*.682);
     // Dusk lowers the contrast of distant crowns before it drains
     // the colour of the needles and leaves near the water.
     vec3 dim=col*vec3(.311,.359,.518)+vec3(.019,.027,.061);
     dim=mix(dim,vec3(.191,.143,.223),.781*far);
     gl_FragColor=vec4(mix(col,dim,dusk),1.);
   }`,
  });
  const group = new T.InstancedMesh(geometry, leaves, cells.length * 2);
  const tool = new T.Object3D();
  for (const [i, [x, y, z, height, light, color, pine]] of cells.entries()) {
    tool.position.set(x, y, z);
    tool.scale.set(height * 0.864, height, height);
    for (let side = 0; side < 2; side++) {
      tool.rotation.y = (side + light - 0.87) * 1.571;
      tool.updateMatrix();
      group.setMatrixAt(i * 2 + side, tool.matrix);
      group.setColorAt(i * 2 + side, new T.Color(light, color, pine));
    }
  }
  leaves.addEventListener('dispose', () => sheet.dispose());
  parent.add(group);
  return group;
}
