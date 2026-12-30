import * as T from 'three';
import { gl, random } from './common';

// Generate a single branch, including lateral shoots and needles, from a seed.
// The texture is used only as a cutout on individual curved boughs, never as a tree silhouette.
function bough() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const ctx = c.getContext('2d'),
    rand = random(8113);
  if (!ctx) throw new Error('无法绘制松枝');
  const ink = ctx;
  const shoots: number[][] = [];
  function twig(x: number, y: number, angle: number, len: number, width: number, level: number) {
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    const line = (x1: number, y1: number, x2: number, y2: number, w: number, col: number) => {
      ink.lineWidth = w;
      ink.strokeStyle = 'rgb(' + col + ',' + col + ',' + col + ')';
      ink.beginPath();
      ink.moveTo(x1, y1);
      ink.lineTo(x2, y2);
      ink.stroke();
    };
    line(x, y, x + dx * len, y + dy * len, width, 25);
    const steps = level === 2 ? 17 : level === 1 ? 9 : 21;
    for (let i = 0; i < steps; i++) {
      const u = (i + rand()) / steps;
      const px = x + dx * u * len,
        py = y + dy * u * len;
      const a = angle + (i % 2 ? 1 : -1) * (0.5 + 0.57 * rand());
      if (level) twig(px, py, a, len * (0.29 + 0.18 * rand()) * (1 - u * 0.63), width * 0.41, level - 1);
      else {
        const l = 6 + rand() * 13;
        line(px, py, px + l * Math.cos(a), py + l * Math.sin(a), 1.3 + 0.9 * rand(), 26 + Math.floor(rand() * 47));
      }
    }
    if (level < 2 && rand() > 0.17) shoots.push([x, y, angle, len, level]);
  }
  twig(8, 188, 0, 450, 10, 2);
  for (const [x, y, angle, len, level] of shoots) {
    const count = level ? 17 : 9;
    const thickness = (level ? 18 : 8) * (0.58 + rand() * 0.56);
    for (let i = 0; i < count; i++) {
      const k = (i + rand()) / count;
      const px = x + Math.cos(angle) * len * k,
        py = y + Math.sin(angle) * len * k;
      const w = thickness * (1 - 0.58 * k) * (0.86 + 0.5 * rand());
      for (let layer = 0; layer < 3; layer++) {
        const l = Math.round(116 + layer * 49 + 23 * rand());
        ctx.fillStyle = 'rgb(' + l + ',' + l + ',' + l + ')';
        ctx.beginPath();
        ctx.ellipse(
          px,
          py - w * layer * 0.27,
          w * (1.54 - 0.12 * layer),
          w * (1 - 0.18 * layer),
          angle,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }
  const tex = new T.CanvasTexture(c);
  tex.anisotropy = 4;
  return tex;
}

function fir() {
  const r = random(7179),
    vert: number[] = [],
    uv: number[] = [],
    light: number[] = [],
    idx: number[] = [];
  for (let j = 0; j < 7; j++) {
    const angle = (j / 7) * Math.PI * 2;
    const start = vert.length / 3;
    for (let k = 0; k < 2; k++) {
      const a = angle + (k * Math.PI * 2) / 7;
      vert.push(Math.cos(a) * 0.014, 0, Math.sin(a) * 0.014, 0, 1, 0);
      uv.push(0.13, 0.5, 0.14, 0.51);
      light.push(0.12, 0.12);
    }
    idx.push(start, start + 1, start + 2);
  }
  for (let i = 0; i < 158; i++) {
    const h = 0.047 + ((i + r() * 0.7) / 158) * 0.946;
    const a = i * 2.399 + r() * 0.6;
    const radius = (0.039 + 0.194 * (1 - h)) * (0.61 + r() * 0.48) * Math.min(1, (1.02 - h) * 7);
    const dx = Math.cos(a),
      dz = Math.sin(a),
      drop = r() * 0.39,
      shade = r() * 0.35;
    for (let plane = 0; plane < 2; plane++) {
      const start = vert.length / 3;
      for (let j = 0; j <= 5; j++)
        for (let b = 0; b <= 1; b++) {
          const t = j / 5;
          const w = (b - 0.5) * (0.85 - 0.1 * t) * radius;
          const width = plane ? w * 0.08 : w;
          const rise = plane ? w * 0.61 : -Math.abs(w) * 0.34;
          vert.push(
            dx * t * radius - dz * width,
            h + rise + radius * (t * (0.07 - drop) - 0.19 * Math.sin(2.52 * t)),
            dz * t * radius + dx * width,
          );
          uv.push(t, b);
          light.push((0.64 + 0.28 * dx + 0.18 * h + shade) * (0.48 + t * 0.61));
          if (j < 5 && !b) {
            const k = start + 2 * j;
            idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
          }
        }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vert, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute('light', new T.Float32BufferAttribute(light, 1));
  geo.setIndex(idx);
  return geo;
}

export function nearFirs(
  scene: T.Scene,
  time: T.IUniform<number>,
  coords: number[][],
  lamps: T.IUniform<T.Vector4[]>,
  year: T.IUniform<number>,
) {
  const tex = bough();
  const mat = new T.ShaderMaterial({
    uniforms: { time, lamps, year, bough: { value: tex } },
    side: T.DoubleSide,
    vertexShader: `
    attribute float light;varying float lum;varying vec2 st;varying vec3 P;
    uniform float time;uniform vec4 lamps[8];varying float warmth;
    void main(){
      vec4 w=instanceMatrix*vec4(position,1.);
      w.x+=position.y*position.y*sin(w.z*.36+time*.66+w.x*.35)*.041;
      P=w.xyz;st=uv;lum=light;
      warmth=.0;
      if(w.y<2.)for(int i=0;i<8;i++){
        vec3 diff=w.xyz-lamps[i].xyz;
        warmth+=lamps[i].w*.37/(.62+4.1*dot(diff,diff));
      }
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
    fragmentShader:
      gl +
      `
    varying float warmth;varying float lum;varying vec2 st;varying vec3 P;uniform sampler2D bough;uniform float year;
    void main(){
      vec4 p=texture2D(bough,st);if(p.a<.4)discard;
      float d=distance(P,cameraPosition);
      float tone=smoothstep(.11,.96,p.r*lum);
      vec3 col=mix(vec3(.019,.061,.125),vec3(.77,.86,1.),tone);
      col+=vec3(.187,.719,1.)*warmth;
      col+=vec3(.15,.062,.025)*smoothstep(.9,1.1,p.r*lum);
      col=mix(col,vec3(.26,.38,.58),haze(d,.033)*.83);
      float light=evNoise3(P*.864);
      vec3 needles=mix(vec3(.018,.115,.144),vec3(.278,.525,.249),.316*tone+.316*lum+.532*light);
      needles=mix(needles,vec3(.686,.811,.739),.724*smoothstep(3.,41.,d));
      col+=vec3(.574,.273,.109)*bell((year-.357)*8.)*tone;
      col=mix(col,needles,smoothstep(.234,.632,year+.145*(light-.4)));
      gl_FragColor=vec4(col+.028*grain(),1.);
    }`,
  });
  const trees = new T.InstancedMesh(fir(), mat, coords.length);
  const plant = new T.Object3D(),
    r = random(123);
  coords.forEach(([x, y, z, h], i) => {
    plant.position.set(x, y, z);
    plant.rotation.y = r() * Math.PI * 2;
    plant.scale.set(h * (0.88 + r() * 0.28), h, h);
    plant.updateMatrix();
    trees.setMatrixAt(i, plant.matrix);
  });
  scene.add(trees);
  return tex;
}
