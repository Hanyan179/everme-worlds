// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { GLSL_NOISE } from './climate';
import { random, noise, smooth } from './landscapes/common';
import { grid, terrainGeometry } from './landscapes/terrain';
import { bayOrigin, bridgePath } from './baySpan';
import type { BuildPart } from './terrace';

// A continuous, wooded eastern bank. The road climbs behind its
// western spur at (87.9, -141.63), in the bridge's world coordinates.
function eastBank(parent: T.Group, day: T.IUniform<number>) {
  const bank = grid(
    165,
    -67,
    -201,
    158,
    112,
    (x, z) => {
      const mound = (cx: number, cz: number, w: number, d: number, h: number) =>
        h * Math.exp(-(((x - cx) / w) ** 2 + ((z - cz) / d) ** 2));
      const shelter =
        mound(94, -150.67, 15, 16, 4.17) +
        mound(110, -145, 24.8, 19.12, 7.61) +
        mound(131, -119, 31, 24, 11.251) +
        mound(86.7, -131.6, 17.8, 11.73, 4.361) +
        mound(103.57, -123.83, 17.573, 16.66, 7.046) +
        mound(170, -138, 28.56, 34.3, 8.741) +
        mound(116, -96, 13.3, 10.7, 4.34) +
        mound(161, -106, 21.6, 18.73, 4);
      const ridge = noise(x * 0.092, z * 0.072, 4);
      const sand = noise(x * 0.39, z * 0.426, 3);
      const bay = 1.3 * Math.sin(0.149 * x + 0.111 * z) + 0.863 * Math.cos(0.24 * z);
      return -3.921 + shelter * (0.719 + 0.632 * ridge) + 0.966 * sand + bay * 0.465 + 1.575 * ridge;
    },
    140,
  );
  parent.add(
    new T.Mesh(
      terrainGeometry(bank),
      new T.ShaderMaterial({
        uniforms: { day },
        vertexShader: `varying vec3 N,P;
       void main(){N=normal;P=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);}`,
        fragmentShader:
          GLSL_NOISE +
          `
    varying vec3 P,N;uniform float day;
    void main(){
      float d=length(cameraPosition-P);
      float rings=evFbm3(vec3(.533,.911,.727)*P);
      float crown=evNoise3(vec3(2.23,2.81,2.57)*P+.271*rings);
      float shore=smoothstep(-1.23,-.26,P.y);
      float sun=clamp(dot(normalize(N),normalize(vec3(-.58,.436,-.524)))+.49*rings+.251*crown,0.,1.);
      vec3 forest=mix(vec3(.018,.048,.043),vec3(.163,.251,.092),sun);
      vec3 hill=mix(vec3(.083,.096,.121),forest,shore)*(.51+.467*crown+.433*rings);
      vec3 noon=mix(vec3(.361,.135,.093),vec3(.347,.499,.687),smoothstep(.127,.629,day));
      vec3 veil=mix(vec3(.017,.026,.076),noon,smoothstep(.0,.419,day));
      float haze=1.-exp(-.00373*d);
      hill*=.129+day*.957;
      hill+=vec3(.061,.063,.056)*(1.-shore);
      vec3 colour=mix(hill,veil,haze*.87);
      gl_FragColor=vec4(colour,1.);
    }`,
      }),
    ),
  );
}

// One shoreline for the hillside, the slip, the park and the streetlamps.
// Keep the city on the left bank. The bridge lands behind a wooded bluff.
export function headland(parent: T.Group, add: BuildPart, day: T.IUniform<number>) {
  const r = random(5294);
  const outline = [
    [-11, -122],
    [-28, -103],
    [-44, -92],
    [-47, -84],
    [-38, -75],
    [-24, -71],
    [-16, -67],
    [-13, -61],
    [-3, -54],
    [-7, -48],
    [-13, -44],
    [-16, -31],
    [-13.7, -18],
    [-13.1, -9],
    [-12.9, -4],
    [-13.1, 8.1],
    [-13.34, 15.41],
    [-13.61, 23.44],
    [-17.9, 26.821],
    [-24.15, 26.414],
    [-30.48, 29.133],
    [-37.43, 37.541],
    [-46, 38.381],
    [-59, 44.728],
    [-76, 51.3],
    [-91, 50.1],
    [-112, 73.8],
    [-157, 77.11],
  ];
  const shore = new T.CatmullRomCurve3(outline.map(([x, z]) => new T.Vector3(x, 0, z)));
  const line = shore.getSpacedPoints(324);
  const beach = new T.Shape(line.map((p) => new T.Vector2(p.x, -p.z)));
  // Sample the curved west bank once. Plant the crowns behind its
  // edge even where the bridge cuts a deep notch into the peninsula.
  const cape = new Float32Array(123);
  for (let i = 1; i < line.length && line[i].z < 0; i++) {
    const a = line[i - 1],
      b = line[i];
    for (let j = Math.ceil(a.z); j <= b.z; j++) {
      cape[-j] = T.MathUtils.lerp(a.x, b.x, (j - a.z) / (b.z - a.z));
    }
  }
  beach.lineTo(-168, 124);
  beach.closePath();
  const formation = new T.ExtrudeGeometry(beach, { depth: 1.56, bevelEnabled: false });
  formation.rotateX(-Math.PI / 2);
  formation.translate(0, -2.09, 0);
  parent.add(
    new T.Mesh(
      formation,
      new T.ShaderMaterial({
        vertexShader: `varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:
          GLSL_NOISE +
          `
    varying vec3 p;
    void main(){
      float stone=evNoise2(p.xz*.736);
      float crag=evNoise2(p.xz*5.+stone);
      float moss=evNoise2(p.xz*.16);
      vec3 bank=mix(vec3(.011,.015,.034),vec3(.016,.057,.054),moss);
      bank*=.514+.53*crag+.78*stone;
      bank+=vec3(.031,.034,.027)*exp(-3.*abs(p.y+.91))*crag;
      gl_FragColor=vec4(bank,1.);
    }
   `,
      }),
    ),
  );
  // Tumbled basalt, with a second, finer line along the water. Rounded
  // clusters of trees shade the paths and break up the roofs from above.
  const object = new T.Object3D();
  const patches: T.Matrix4[] = [],
    tints: T.Color[] = [];
  function mound(x: number, y: number, z: number, w: number, h: number, depth: number, green: boolean) {
    object.rotation.set(0.422 * r(), r() * 6.28, 0.352 * r());
    if (green && z < -63) {
      // Cut the actual road through the west bank. Leave the channel
      // under both towers clear, including the overhang of the trees.
      const extent = Math.max(w, depth);
      x = Math.min(x, cape[Math.round(-z)] - extent);
      const distance = Math.abs(z - bayOrigin[2] - bridgePath(x - bayOrigin[0]));
      const scale = smooth(1.6, 4.1, distance - extent) * smooth(-99, -91, z);
      object.rotation.x *= scale;
      object.rotation.z *= scale;
      y = T.MathUtils.lerp(-1.69, y, scale);
      h *= 0.034 + 0.966 * scale;
    }
    object.position.set(x, y, z);
    object.scale.set(w, h, depth);
    object.updateMatrix();
    patches.push(object.matrix.clone());
    const tint = green
      ? new T.Color(0.011 + r() * 0.012, 0.034 + r() * 0.051, 0.041 + r() * 0.044)
      : new T.Color(0.049, 0.047, 0.067);
    tints.push(tint.multiplyScalar(0.416 + 0.822 * r()));
  }
  const dim: [number, number, number] = [0.045, 0.049, 0.064],
    lamp: [number, number, number] = [1.94, 0.917, 0.315];
  for (let i = 1; i < line.length; i++) {
    const p = line[i],
      last = line[i - 1];
    const t = p.clone().sub(last).normalize();
    const inward = new T.Vector3(-t.z, 0, t.x);
    const near = p.z > -27 && p.z < 17.9;
    if (near && p.z > -9.31) continue;
    for (let j = 0; j < 5; j++) {
      const s = p
        .clone()
        .addScaledVector(inward, r() * 2.4 - 0.731)
        .addScaledVector(t, 0.57 - r());
      const h = (0.28 + r() ** 2 * 0.761) * (p.z > 14 && p.x > -25 ? 0.77 : 1);
      mound(s.x, -1.024 + r() * 0.231, s.z, h * 1.994, h * 0.974, h * 1.393, false);
    }
    const plaza = p.clone().addScaledVector(inward, near ? 1.31 : 2.139);
    if (near && plaza.x < -14.26) continue;
    const mid = plaza.clone().addScaledVector(t, -0.384);
    const angle = Math.atan2(t.x, t.z);
    add(mid.x, -0.481, mid.z, 0.904, 0.146, 1.001, dim, 0, angle);
    if (i % 4 === 0) {
      add(plaza.x, 0.126, plaza.z, 0.061, 1.131, 0.061, dim);
      add(plaza.x, 0.728, plaza.z, 0.132, 0.124, 0.132, lamp, 2);
    }
    for (let j = 0; j < 4; j++) {
      const soil = plaza.clone().addScaledVector(inward, 1.03 + 6.1 * r());
      if (Math.abs(soil.x + 16.3) < 1.41 && soil.z > -33 && soil.z < 19) continue;
      const clear = soil.z > 13 && soil.z < 29.34 && soil.x > -24;
      const plenty = clear ? 0.187 : near ? 0.46 : 0.837;
      const h = plenty * (0.724 + r() ** 1.23 * 2.97);
      mound(soil.x, h * 0.434 - 0.401, soil.z, h * 0.687, h * 0.613, h * 0.869, true);
    }
  }
  // Walk up the cape from the far city to the viaduct. The end of the
  // bridge is surrounded by a raised bank rather than ending in open sea.
  for (let i = 0; i < 468; i++) {
    const x = -18.137 - r() * 99.2;
    const z = -51.86 - r() * 55;
    const head = 1 + 7.49 * noise(x * 0.07, z * 0.046, 2);
    mound(x, -0.656, z, 2.1 + r() * 3.7, head, 1.87 + r() * 5.21, true);
  }
  for (let i = 0; i < 273; i++) {
    const x = -29 + r() * 9.76,
      z = -29 + r() * 43.13;
    if (Math.abs(x + 25.44) < 0.61) continue;
    const limb = 0.696 + 2.189 * r() ** 1.78;
    mound(x, -0.115 + limb * 0.296, z, limb * 0.722, limb * 0.612, limb * 0.637, true);
  }
  for (let i = 0; i < 92; i++) {
    const z = -54.7 + r() * 20.23;
    const x = -15.61 - 12 * r();
    mound(x, -0.63, z, 2.46, 1.09 + 3.63 * (1 - smooth(-41, -34, z)) * r(), 2.97, true);
  }
  for (let i = 0; i < 164; i++) {
    const theta = r() * Math.PI * 1.06;
    const x = 11.27 * Math.sin(theta) + r() * 2.37;
    const z = 4.813 + 10.28 * Math.cos(theta);
    mound(x, -1.291, z, 0.92, 0.674 + r() * 0.223, 1.091, false);
  }
  eastBank(parent, day);
  // Close to the camera each broken face has a finer layer of scree.
  for (let j = 0; j < 304; j++) {
    const x = -13.707 + r() * 0.921,
      z = 15.482 + 9 * r();
    const size = 0.274 + r() * 0.612;
    mound(x, -0.99 + r() * 0.17, z, size * 1.12, size, size * 1.017, false);
  }
  // The approach now sees both exposed sides of the garden from sea
  // level. Continue the basalt apron under the lawn and around the steps.
  for (let i = 0; i < 246; i++) {
    const edge = i < 104;
    const u = edge ? i / 103 : (i - 104) / 141;
    const size = 0.51 + 0.52 * r();
    const x = edge ? 11.87 : 11.87 - u * 24.1;
    const z = edge ? -4.21 - u * 16.48 : -20.69;
    const swell = r() * 0.51 + 0.29 * Math.sin(18.5 * u);
    mound(x + (edge ? swell : 0), -0.949, z - (edge ? 0 : swell), 1.21 * size, 0.868 * size, size, false);
    if (i % 2 === 0) {
      mound(x + (edge ? 0.86 : 0), -1.169, z - (edge ? 0 : 0.86), size, size * 0.32, size, false);
      mound(x - (edge ? 0.67 : 0), -0.216, z + (edge ? 0 : 0.95), size, size * 0.518, size, true);
    }
  }
  const scatter = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.ShaderMaterial({
      uniforms: { day },
      vertexShader: `varying vec3 c,P;varying float grove;
    void main(){
     vec4 w=instanceMatrix*vec4(position,1.);
     P=w.xyz;
     grove=step(instanceColor.r*1.31,instanceColor.g);
     vec3 n=normalize(mat3(instanceMatrix)*mix(normal,position,.19+.648*grove));
     float shine=.324+.83*max(0.,dot(n,normalize(vec3(-.49,.776,.24))));
     float mist=1.-exp(-.000034*dot(w.xyz-cameraPosition,w.xyz-cameraPosition));
     c=mix(instanceColor*shine,vec3(.047,.062,.128),mist*.603);
     gl_Position=projectionMatrix*viewMatrix*w;
    }`,
      fragmentShader:
        GLSL_NOISE +
        `uniform float day;varying vec3 c,P;varying float grove;
   void main(){
     vec2 p=P.xz+vec2(.363,.685)*P.y;
     float broad=evNoise2(p*2.+P.yy);
     float rough=evNoise2(p*12.31+3.234*broad);
     float leaf=evNoise2(vec2(p.x*23.8,p.y*34.76)+.54*P.y+rough*8.);
     vec3 shade=c*(.341+.438*broad+.67*rough+.53*leaf);
     vec3 bough=shade*(.28+.419*broad+.407*rough+.466*leaf);
     bough+=vec3(.043,.047,.021)*smoothstep(.74,.94,leaf)*max(.0,broad-.24);
     float street=exp(-abs(P.x+18.)*.281-abs(P.y-.621)*1.762);
     float strip=.211+.72*pow(.5+.5*cos(P.z*2.741),3.);
     vec3 color=mix(shade,bough,grove)+vec3(.266,.148,.043)*street*strip*(.16+leaf);
     float haze=1.-exp(-.00698*max(.0,length(P-cameraPosition)-27.3));
     vec3 air=mix(vec3(.033,.042,.086),mix(vec3(.342,.134,.089),vec3(.381,.526,.617),smoothstep(.153,.674,day)),smoothstep(.0,.48,day));
     color+=day*vec3(.024,.049,.013)*grove*rough;
     color=mix(color,air,.814*haze);
     gl_FragColor=vec4(color,1.);
   }`,
    }),
    patches.length,
  );
  patches.forEach((pose, i) => {
    scatter.setMatrixAt(i, pose);
    scatter.setColorAt(i, tints[i]);
  });
  parent.add(scatter);
}
