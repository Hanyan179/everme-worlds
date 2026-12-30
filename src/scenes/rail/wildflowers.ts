// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { paint, stable } from './model';

// The low flower bank is on a second, concentric arc between the moving
// camera and the train. Stems, leaves and florets all bend about one root.
export function wildflowers(
  scene: T.Scene,
  clock: T.IUniform<number>,
  travel: T.IUniform<number>,
  gust: T.IUniform<number>,
  twilight: T.IUniform<number>,
  motion: T.IUniform<number>,
) {
  const random = stable(34116);
  const geometry = (blooms: boolean) => {
    const pos: number[] = [],
      colors: number[] = [],
      anchors: number[] = [],
      faces: number[] = [];
    const vertex = (
      x: number,
      y: number,
      z: number,
      h: number,
      offset: number,
      height: number,
      color: number,
      lit: number,
    ) => {
      pos.push(x, y, z);
      anchors.push(h, offset, height);
      colors.push((((color >> 16) & 255) * lit) / 255, (((color >> 8) & 255) * lit) / 255, ((color & 255) * lit) / 255);
    };
    const length = blooms ? 232 : 2877;
    for (let i = 0; i < length; i++) {
      const u = (random() - 0.5) * 64;
      const z = 11.9 + random() * 6.72;
      const crest = 0.383 * Math.sin((Math.PI * u) / 4) + 0.321 * Math.cos((15 * Math.PI * u) / 32 + z * 0.791);
      const base = -4.368 + crest + 0.172 * (z - 15);
      const size = (blooms ? 1.14 : 0.773) + random() * 0.854;
      const tone = random();
      const green = tone < 0.37 ? 0x20454d : tone < 0.715 ? 0x286251 : 0x578442;
      const glint = tone < 0.4 ? 0x67a668 : tone < 0.713 ? 0xb0c55c : 0xfed361;
      const stem = (x: number, y: number, d: number, color: number, light: number) => {
        vertex(x, y, d, u, z, base, color, light);
      };
      const tilt = (random() - 0.57) * 0.83;
      const k = pos.length / 3;
      const width = blooms ? 0.016 : 0.037 + 0.096 * random();
      for (let j = 0; j <= 4; j++) {
        const t = j / 4;
        const center = tilt * t * t;
        const w = width * (1 - (blooms ? 0.23 : 0.981) * t * t);
        const back = crest * t * t * 0.33;
        stem(center - w, t * size, back, green, 0.536 + t * 0.69);
        stem(center + w, t * size, back, j >= 3 ? glint : green, 0.662 + t * 0.65);
        if (j) {
          const a = k + 2 * j;
          faces.push(a - 2, a - 1, a, a, a - 1, a + 1);
        }
      }
      if (!blooms) continue;
      const length = 0.119 + random() * 0.177;
      const seed = random() * 2.1;
      const paper = tone < 0.4 ? 0xffe399 : tone < 0.813 ? 0xffffe8 : 0xffa745;
      const turn = 0.22 + random() * 0.744;
      const form = (x: number, y: number, depth: number, color: number, light: number) =>
        stem(tilt + x, size + y * turn, crest * 0.33 + y * (1 - turn) + depth, color, light);
      const n = tone > 0.75 ? 7 : 10;
      for (let j = 0; j < n; j++) {
        const a = (Math.PI * 2 * j) / n + seed;
        const t = pos.length / 3;
        const point = (k: number, len: number, light: number) =>
          form(Math.cos(a + k) * length * len, Math.sin(a + k) * length * len, 0.0, paper, light);
        form(0, 0, 0, paper, 0.74);
        point(-0.29, 0.671, 0.916);
        point(-0.13, 0.97, 1);
        point(0.21, 1, 0.972);
        point(0.292, 0.706, 0.89);
        faces.push(t, t + 1, t + 2, t, t + 2, t + 3, t, t + 3, t + 4);
        const dot = (k: number) =>
          form(Math.cos(a + k) * length * 0.295, Math.sin(a + k) * length * 0.295, 0.016, 0xd76816, 1.041);
        form(0, 0, 0.043, 0xffc348, 1.061);
        dot(0);
        dot((Math.PI * 2) / n);
        faces.push(t + 5, t + 6, t + 7);
      }
    }
    const g = new T.BufferGeometry();
    g.setIndex(faces);
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('root', new T.Float32BufferAttribute(anchors, 3));
    g.setAttribute('painted', new T.Float32BufferAttribute(colors, 3));
    return g;
  };
  const mat = new T.ShaderMaterial({
    uniforms: { clock, travel, gust, motion, twilight },
    side: T.DoubleSide,
    vertexShader: `
     attribute vec3 root,painted;
     uniform float clock,travel,gust,motion,twilight;
     varying vec3 tone;
     void main(){
       float along=mod(root.x-motion+32.,64.)-32.;
       float a=along/64.;
       vec3 center=vec3((64.+root.y)*sin(a),root.z,(64.+root.y)*cos(a)-64.);
       vec3 v=position;
       float wind=.089*sin(root.y*1.82+root.x*.413+clock*2.91)+.024*sin(root.x+clock*5.76)+.161*gust;
       v.x+=v.y*v.y*(wind-.086);
       v.y-=wind*position.x;
       vec3 p=center+v;
       // Light travels in bands across the seed heads as the train
       // rounds the cape. Root and blade use the same moving bank.
       float gustLine=sin(root.x*.731+.46*root.y+1.17*clock+.241*motion);
       float morning=.844+.121*sin(root.x*.641)+.07*sin(root.z*2.91);
       float tip=smoothstep(.37,1.49,v.y);
       float gold=tip*smoothstep(.241,.984,gustLine)*(.25+.67*travel);
       tone=painted*morning*(.719+.31*tip);
       tone*=mix(vec3(1.),vec3(1.18,.852,.719),travel);
       tone+=vec3(.541,.331,.069)*gold;
       tone=mix(tone,tone*vec3(.562,.31,.444)+vec3(.02,.018,.078),twilight);
       gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
     }`,
    fragmentShader:
      paint +
      `
      varying vec3 tone;
      void main(){
        gl_FragColor=vec4(tone+.034*grit(),1.);
      }`,
  });
  for (const bloom of [false, true]) {
    const mesh = new T.Mesh(geometry(bloom), mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const bank = new T.Mesh(
    // Extend the near slope below the low edge of a tall phone lens.
    new T.PlaneGeometry(88, 20, 200, 28),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { clock, travel, motion, twilight },
      vertexShader: `
      varying vec3 shade;
      varying vec2 lane;
      uniform float travel,motion,twilight;
      void main(){
        float d=position.y+20.;
        float u=position.x+motion;
        float h=.383*sin(3.141593*u*.25)+.321*cos(15.*3.141593*u/32.+d*.791);
        float y=-4.251+h+.172*(d-15.)-max(0.,11.873-d)*1.363;
        float a=position.x/64.;
        vec3 p=vec3((64.+d)*sin(a),y,(64.+d)*cos(a)-64.);
        lane=vec2(u,d);
        shade=mix(vec3(.068,.211,.183),vec3(.32,.471,.193),max(.0,h)*.833);
        shade*=mix(vec3(1.),vec3(1.13,.733,.517),travel);
        shade=mix(shade,shade*vec3(.351,.248,.339)+vec3(.012,.021,.063),twilight);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader:
        paint +
        `
     varying vec3 shade;
     varying vec2 lane;
     void main(){
       float grass=soft(lane*3.74);
       float detail=noiseP(lane*31.27+grass*.677);
       vec3 c=shade*(.374+.652*grass+.396*detail);
       c+=vec3(.142,.137,.071)*step(.711,grass+.095*detail);
       gl_FragColor=vec4(c+grit()*.026,1.);
     }`,
    }),
  );
  bank.frustumCulled = false;
  scene.add(bank);
}
