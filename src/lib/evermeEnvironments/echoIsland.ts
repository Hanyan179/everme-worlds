// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, noise, random, smooth } from './landscapes/common';
import { vegetation } from './landscapes/inletCliffs';
import type { XYZ } from './roomGeometry';

// The headland in the arch and the headland behind the boat are seen
// from different stretches of water. Keep the notch, stair, roof and
// fresnel lens in island coordinates, including in the water reflection.
const light: XYZ = [-1.36, 7.36, 0.03];
const tau = Math.PI * 2;

function bank(x: number, z: number) {
  const grain = noise(x * 0.94 + 7, z * 0.86, 4);
  const r = Math.hypot((x + 0.44) * 0.135, z * 0.232);
  const shoulder = 1 - smooth(0.35, 1.08, r + 0.31 * (grain - 0.52));
  const ridge = Math.exp(-((x + 1.48) ** 2 * 0.067 + z * z * 0.112));
  const knoll = Math.exp(-((x - 3.34) ** 2 * 0.59 + z * z * 0.56));
  const east = 1 - smooth(0.95, 1.49, Math.hypot(x + 1.36, z));
  const slope =
    shoulder * (1.77 + 3.26 * ridge + 1.96 * knoll + 1.7 * (grain - 0.48)) -
    0.78 +
    (noise(x * 0.46, z * 0.37) - 0.48) * 0.69;
  return T.MathUtils.lerp(slope, 4.22, east);
}

function promontory() {
  const rand = random(3319);
  const leaves: number[] = [];
  const coordinates: number[] = [],
    colors: number[] = [],
    types: number[] = [],
    indices: number[] = [];
  const temp = new T.Vector3(),
    tint = new T.Color();
  // One batch for the island, cliff ledges and keeper's joinery.
  function mesh(g: T.BufferGeometry, at: XYZ, color: number, scale: XYZ = [1, 1, 1], kind = 0, angle = 0) {
    const start = types.length,
      p = g.getAttribute('position');
    tint.setHex(color, T.LinearSRGBColorSpace);
    const s = Math.sin(angle),
      c = Math.cos(angle);
    for (let i = 0; i < p.count; i++) {
      temp.fromBufferAttribute(p, i);
      const x = temp.x * scale[0],
        y = temp.y * scale[1],
        z = temp.z * scale[2];
      coordinates.push(at[0] + c * x - s * y, at[1] + s * x + c * y, at[2] + z);
      colors.push(tint.r, tint.g, tint.b);
      types.push(kind);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) indices.push(start + g.index.getX(i));
    } else for (let i = 0; i < p.count; i++) indices.push(start + i);
  }
  const box = new T.BoxGeometry(),
    rock = new T.DodecahedronGeometry(1, 0);
  const shelf = new T.PlaneGeometry(18, 12, 138, 92).rotateX(-Math.PI / 2);
  const points = shelf.getAttribute('position');
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      z = points.getZ(i);
    const y = bank(x, z);
    points.setY(i, y);
    if (y > 0.12 && rand() < 0.347 && (z < 0 || Math.abs(x - (0.195 - 1.96 * Math.sin((4.814 - z) * 1.29))) > 0.453)) {
      leaves.push(x, y, z, 0.14 + 0.467 * rand(), 0.744 * rand() + 0.24, rand());
    }
    if (y < -0.36 || rand() > 0.073 || (Math.abs(x + 1.36) < 0.76 && Math.abs(z) < 0.86)) continue;
    const d = 0.12 + 0.465 * rand() ** 2;
    mesh(
      rock,
      [x, y - 0.22 * d, z],
      0x817965,
      [d * 1.5, d * (0.32 + 0.491 * rand()), d * 0.91],
      1,
      0.46 * (rand() - 0.5),
    );
  }
  mesh(shelf, [0, 0, 0], 0x847661, [1, 1, 1], 1);
  // Umbrella pines lean in the prevailing wind. The exposed path
  // climbs the face between the landing and the keeper's house.
  for (let i = 0; i < 113; i++) {
    const x = 14.54 * rand() - 7.49,
      z = rand() * 6.78 - 3.49,
      y = bank(x, z);
    if (y < 0.43 || Math.hypot(x + 1.36, z) < 1.22 || (z > -0.46 && x > -3.21 && x < 2.31)) continue;
    const h = (0.37 + rand() ** 2 * 1.73) * (0.76 + 0.24 * smooth(1, 3, y));
    mesh(box, [x + 0.061 * h, y + 0.32 * h, z], 0x392f26, [0.06 * h, h, 0.064 * h], 0, -0.155);
    for (let j = 0; j < 44; j++) {
      const branch = tau * rand(),
        w = (0.104 + 0.217 * rand()) * h;
      const top = 0.748 + 0.26 * rand() + 0.072 * Math.cos(branch);
      const r = 0.417 * Math.sqrt(rand());
      leaves.push(
        x + h * (0.173 + r * Math.cos(branch)),
        y + h * top,
        z + r * h * Math.sin(branch),
        w,
        0.48 + 0.51 * rand(),
        rand(),
      );
    }
  }
  const cream = 0xffecd1,
    brick = 0xc03b22,
    dark = 0x283439,
    oak = 0x87502f;
  function rope(a: T.Vector3, b: T.Vector3, thickness: number) {
    const center = a.clone().lerp(b, 0.5);
    const along = b.clone().sub(a);
    const cord = new T.CylinderGeometry(thickness, thickness, along.length(), 5);
    cord.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), along.normalize()));
    mesh(cord, [center.x, center.y, center.z], 0xb19362);
    cord.dispose();
  }
  function drum(x: number, y: number, z: number, foot: number, top: number, h: number, color: number, kind = 0) {
    const g = new T.CylinderGeometry(top, foot, h, 24);
    mesh(g, [x, y + h / 2, z], color, [1, 1, 1], kind);
    g.dispose();
  }
  const [x, y, z] = light;
  drum(x, 4.16, z, 0.96, 0.84, 0.27, dark);
  drum(x, 4.42, z, 0.766, 0.68, 0.78, cream);
  drum(x, 5.19, z, 0.687, 0.591, 0.91, brick);
  drum(x, 6.09, z, 0.59, 0.526, 0.78, cream);
  drum(x, 6.86, z, 0.59, 0.838, 0.121, dark);
  drum(x, 6.98, z, 0.839, 0.83, 0.091, brick);
  drum(x, 7.06, z, 0.471, 0.471, 0.59, 0xffc586, 3);
  drum(x, 7.64, z, 0.66, 0.65, 0.079, dark);
  drum(x, 7.717, z, 0.701, 0.129, 0.446, brick);
  drum(x, 8.16, z, 0.062, 0.029, 0.427, dark);
  for (let i = 0; i < 14; i++) {
    const a = (i * tau) / 14;
    mesh(box, [x + 0.482 * Math.cos(a), y, z + 0.482 * Math.sin(a)], dark, [0.044, 0.67, 0.044]);
    mesh(box, [x + 0.779 * Math.cos(a), 7.183, z + 0.779 * Math.sin(a)], dark, [0.032, 0.244, 0.032]);
  }
  const rail = new T.TorusGeometry(0.78, 0.021, 5, 36).rotateX(Math.PI / 2);
  mesh(rail, [x, 7.289, z], dark);
  for (const h of [4.963, 5.952, 6.389]) mesh(box, [x, h, z + 1.206 - 0.094 * h], dark, [0.125, 0.28, 0.086]);
  for (const [u, v, b] of [
    [0.168, 0.658, 3.327],
    [1.322, 1.218, 2.796],
  ]) {
    mesh(box, [u, b, v], cream, [1.54, 1.974, 1.086]);
    mesh(box, [u, b + 0.843, v], cream, [0.681, 0.681, 1.071], 0, Math.PI / 4);
    mesh(box, [u, b + 0.817, v], oak, [1.621, 0.043, 1.173]);
    mesh(box, [u, b + 0.371, v + 0.548], oak, [0.256, 0.817, 0.04]);
    mesh(box, [u, b + 0.248, v + 0.61], 0x58362a, [0.183, 0.521, 0.026]);
    for (const sign of [-1, 1]) {
      mesh(box, [u + 0.441 * sign, b + 1.058, v], brick, [1.1, 0.155, 1.32], 0, -sign * 0.559);
      mesh(box, [u + 0.441 * sign, b + 1.018, v + 0.663], oak, [1.083, 0.071, 0.04], 0, -sign * 0.559);
    }
    mesh(box, [u + 0.366, b + 1.32, v - 0.276], dark, [0.184, 0.583, 0.121]);
    for (const dx of [-0.432, 0.398]) {
      mesh(box, [u + dx, b + 0.527, v + 0.553], dark, [0.339, 0.431, 0.052]);
      mesh(box, [u + dx, b + 0.547, v + 0.587], 0x955c27, [0.231, 0.297, 0.025], 3);
      mesh(box, [u + dx, b + 0.547, v + 0.613], dark, [0.029, 0.337, 0.034]);
      mesh(box, [u + dx, b + 0.547, v + 0.613], dark, [0.26, 0.033, 0.034]);
      mesh(box, [u + dx, b + 0.296, v + 0.598], oak, [0.432, 0.047, 0.18]);
    }
  }
  // Timber over shallow water gives way to stone treads on the slope.
  // String the handrail between the actual post caps at both bends.
  let last: T.Vector3 | undefined;
  for (let i = 0; i <= 32; i++) {
    const v = i / 38;
    const u = 0.195 - 1.96 * Math.sin(Math.min(v, 29 / 38) * 4.956),
      b = 4.814 - 3.845 * Math.min(v, 29 / 38) - 0.067 * Math.max(0, i - 29);
    const dock = i < 15;
    const step = 0.502 + 0.152 * Math.min(15, Math.max(0, i - 14));
    if (dock) {
      mesh(box, [u, step - 0.067, b], i % 2 ? 0x9b6846 : 0x88543a, [0.609, 0.134, 0.133]);
    } else {
      mesh(box, [u, step - 0.53, b], 0x776551, [0.563, 1.013, 0.241]);
      mesh(box, [u, step - 0.037, b], i % 2 ? 0xb8a18a : 0xcab195, [0.612, 0.074, 0.277]);
    }
    if (i % 3 !== 0) continue;
    const post = new T.Vector3(u - 0.268, step + 0.272, b + 0.071);
    mesh(box, [post.x, step - 0.318, post.z], oak, [0.059, 1.257, 0.059]);
    if (last) {
      const sag = last.clone().lerp(post, 0.5);
      sag.y -= 0.059;
      rope(last, sag, 0.017);
      rope(sag, post, 0.017);
    }
    last = post;
  }
  mesh(box, [0.2, 0.334, 5.33], 0x49281b, [2.64, 0.161, 0.925]);
  for (let i = 0; i < 19; i++)
    mesh(box, [0.2 + (i - 9) * 0.142, 0.456, 5.33], i % 3 ? oak : 0xa5714f, [0.136, 0.092, 0.934]);
  for (const dx of [-1.081, -0.328, 0.43, 1.129]) {
    mesh(box, [dx + 0.2, 0.19, 5.736], dark, [0.084, 1.208, 0.095]);
    mesh(box, [dx + 0.2, 0.718, 5.736], 0xcba373, [0.097, 0.082, 0.108]);
  }
  const buoy = new T.TorusGeometry(0.171, 0.048, 9, 31);
  mesh(buoy, [-0.488, 0.402, 5.834], 0xdb4a24);
  buoy.dispose();
  for (const side of [-1, 1]) mesh(box, [-0.488 + 0.171 * side, 0.402, 5.834], cream, [0.107, 0.077, 0.108]);
  const flag = new T.PlaneGeometry(1.39, 0.34, 21, 3);
  mesh(flag, [x + 0.722, 8.397, z], 0xf44220, [1, 1, 1], 4);
  for (const g of [shelf, rock, box, flag, rail]) g.dispose();
  const shape = new T.BufferGeometry();
  shape.setAttribute('position', new T.Float32BufferAttribute(coordinates, 3));
  shape.setAttribute('albedo', new T.Float32BufferAttribute(colors, 3));
  shape.setAttribute('kind', new T.Float32BufferAttribute(types, 1));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return { shape, leaves: new Float32Array(leaves) };
}
export function echoIsland(parent: T.Object3D, time: T.IUniform<number>, home: boolean) {
  const headland = new T.Group();
  headland.name = 'echo-island';
  const { shape, leaves } = promontory();
  vegetation(headland, time, leaves, home);
  const surface = new T.Mesh(
    shape,
    new T.ShaderMaterial({
      uniforms: { time, evening: { value: Number(home) } },
      side: T.DoubleSide,
      vertexShader: `
      attribute vec3 albedo;attribute float kind;uniform float time;
      varying vec3 K,P,N; varying float part;
      void main(){
        P=position;K=albedo;part=kind;N=normal;
        if(kind>3.5){
          float u=clamp((P.x+1.36)/1.44,0.,1.);
          P.y+=u*(.108*sin(time*4.83-u*5.)-.128);
          P.z+=u*.163*sin(time*5.437-u*9.);
        }
        gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
      }`,
      fragmentShader:
        gl +
        `
      varying vec3 K,P,N;varying float part;uniform float evening;
      void main(){
        vec3 n=normalize(N),albedo=K;
        float detail=evNoise3(P*vec3(7.,16.,8.));
        float fine=evNoise3(P*vec3(19.4,29.8,24.3));
        float fleck=evNoise3(P*vec3(41.,63.,52.));
        float sun=clamp(dot(n,normalize(vec3(.72,.69,.28))),0.,1.);
        float occlusion=smoothstep(-.29,3.4,P.y);
        if(part>.5&&part<1.5){
          float stone=evFbm3(P*vec3(1.49,3.76,1.61));
          float moss=smoothstep(.696,1.18,n.y+.74*(stone-.579)+.53*detail)*smoothstep(.1,.96,P.y);
          albedo=mix(vec3(.261,.274,.244),vec3(.861,.768,.613),.887*stone);
          albedo=mix(albedo,mix(vec3(.044,.181,.116),vec3(.504,.599,.128),.47*detail+.529*stone),moss);
          albedo*=.417+.518*detail+.268*fine+.315*fleck;
          albedo*=.52+.48*smoothstep(.041,.53,P.y);
          albedo+=vec3(.39,.55,.49)*(1.-smoothstep(.006,.137,abs(P.y-.083*detail)));
        }
        vec3 c=albedo*(.384+.606*sun+.122*occlusion)+vec3(.027,.067,.079)*(1.-sun);
        if(part<.5){
          c*=.843+.22*detail+.118*fine;
          c*=1.-.20*bell(65.*fract(P.y*6.24));
        }
        float air=1.-exp(-.00734*max(0.,1./gl_FragCoord.w-12.));
        c=mix(c,vec3(.689,.836,.864),air);
        if(evening>.5)c=pow(c*vec3(.72,.58,.577),vec3(2.17))+.006;
        if(part>2.5&&part<3.5)c=mix(K*1.29,vec3(2.8,1.014,.239),evening);
        gl_FragColor=vec4(c,1.);
      }`,
    }),
  );
  surface.name = 'island-beacon';
  headland.add(surface);
  const halo = new T.Mesh(
    new T.PlaneGeometry(3.18, 3.18),
    new T.ShaderMaterial({
      uniforms: { time, evening: { value: Number(home) } },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 q;void main(){q=uv-.5;
    vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
    p.xy+=position.xy;p.z+=.593;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec2 q;uniform float time,evening;
   void main(){float flash=.22+.78*pow(.5+.5*cos(time*2.15),9.);
    float r=length(q);
    float streak=exp(-abs(q.y)*127.-abs(q.x)*5.51);
    float shine=exp(-r*12.)+1.712*exp(-r*31.)+.51*streak;
    gl_FragColor=vec4(1.61,.746,.249,(.641+evening)*shine*flash*(1.-smoothstep(.37,.48,r)));}`,
    }),
  );
  halo.position.set(...light);
  halo.renderOrder = 6;
  headland.add(halo);
  parent.add(headland);
  return headland;
}
