// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { copse } from '../copse';
import { RoomFurniture } from '../roomGeometry';
import { harborLaunch, passenger, pitchAtSea } from '../landingLife';
import { fitOars } from '../rowing';
import { gl, random, smooth, terrainHeight } from './common';

// An atmospheric shaft through salt haze. The lamp and its glow share one
// optical axis, including when the lens is below the water for a reflection.
function rotatingLantern(
  scene: T.Scene,
  x: number,
  y: number,
  z: number,
  clock: T.IUniform<number>,
  dusk: T.IUniform<number>,
) {
  const shaft = new T.PlaneGeometry(1, 1, 18, 1);
  const phase = `
    uniform float clock,dusk;
    vec3 bearing(){
      float axis=clock*.731;
      return normalize(vec3(sin(axis),-.066,cos(axis)));
    }
    varying vec2 st;
    varying float strength;
  `;
  const light = (shape: T.PlaneGeometry, vs: string, fs: string) => {
    const mesh = new T.Mesh(
      shape,
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        forceSinglePass: true,
        uniforms: { clock, dusk },
        blending: T.AdditiveBlending,
        vertexShader: phase + vs,
        fragmentShader: phase + fs,
      }),
    );
    mesh.position.set(x, y, z);
    mesh.frustumCulled = false;
    scene.add(mesh);
  };
  light(
    shaft,
    `
    void main(){
      st=uv;vec3 axis=bearing();
      vec3 eye=normalize(cameraPosition-modelMatrix[3].xyz);
      float face=dot(eye,axis);
      vec3 across=cross(axis,eye);
      float d=.39+uv.x*21.;
      vec3 p=modelMatrix[3].xyz+d*axis+(uv.y-.5)*(.337+.184*d)*across/max(.001,length(across));
      strength=(.048+.952*smoothstep(.231,.624,dusk))*(.163+.183*max(.0,face))*
        (1.-smoothstep(.913,.998,face))*smoothstep(-.54,.17,axis.z);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    `
    void main(){
      float y=abs(st.y-.5);
      float mist=(exp(-20.*y*y)+.22*exp(-83.*y*y))*exp(-3.53*st.x)*(1.-st.x);
      gl_FragColor=vec4(1.,.747,.401,mist*strength);
    }`,
  );
  light(
    new T.PlaneGeometry(5.3, 5.3),
    `
    void main(){
      st=uv-.5;
      vec3 eye=normalize(cameraPosition-modelMatrix[3].xyz);
      float sweep=pow(max(.0,dot(bearing(),eye)),86.);
      strength=(.339+1.33*sweep)*(.159+1.58*smoothstep(.227,.578,dusk));
      gl_Position=projectionMatrix*(modelViewMatrix*vec4(.453*eye,1.)+vec4(position,0.));
    }`,
    `
    void main(){
      float radius=length(st);
      float streak=exp(-abs(st.y)*214.-abs(st.x)*9.3);
      gl_FragColor=vec4(1.,.751,.406,(exp(-radius*9.)+1.14*exp(-radius*21.)+.61*streak)*strength);
    }`,
  );
}

// Short, repeated bedding planes under the headland. The lower courses
// darken with the tide, the upper faces catch the same sun as the tower.
function reefShelves(scene: T.Scene, island: T.PlaneGeometry, cliff: T.PlaneGeometry, dusk: T.IUniform<number>) {
  const r = random(342632);
  const blocks: T.Matrix4[] = [];
  const tool = new T.Object3D();
  function ledge(x: number, y: number, z: number, size: number, angle: number, layers: number) {
    const pitch = 0.043 + 0.149 * r();
    const k = 0.19 + r() * 0.189;
    for (let j = 0; j < layers; j++) {
      const scale = size * (1 - 0.177 * j);
      tool.position.set(x + size * 0.112 * j, y + size * (0.312 * j - 0.19), z - size * 0.087 * j);
      tool.scale.set(scale, scale * (k + 0.104 * r()), scale * (0.53 + 0.174 * r()));
      tool.rotation.set(pitch + r() * 0.077, angle + 0.164 * r(), -0.101 + 0.103 * r());
      tool.updateMatrix();
      blocks.push(tool.matrix.clone());
    }
  }
  for (let i = 0; i < 1498; i++) {
    const x = -2.33 + r() * 16.81,
      z = -19.41 + 8.82 * r();
    const y = terrainHeight(island, x, z);
    if (y < -0.27 || y > 2.742 || Math.hypot(x - 3.35, z + 18.61) < 0.789) continue;
    const rise = terrainHeight(island, x, z - 0.585) - y;
    if (rise < 0.222 && y > 0.15 && r() > 0.17) continue;
    if (y > 0.28 && r() < 0.212 + 0.126 * y) continue;
    const width = 0.147 + (0.34 + 0.413 * Math.max(0.0, Math.min(1, rise))) * r();
    ledge(x, y, z, width, -0.412 + 0.88 * r(), y > 0.14 ? 1 + Math.floor(r() * 2.6) : 1);
  }
  for (let i = 0; i < 237; i++) {
    const u = -11 + r() * 14,
      v = 1.128 - u * 0.68 + r() * 1.562;
    const y = terrainHeight(cliff, u, v);
    if (y < -0.56 || y > 0.814 || Math.abs(v - 5.73) < 1.29) continue;
    ledge(u, Math.min(y, 0.161), v, 0.312 + r() * 0.582, 0.527 + 0.73 * r(), 2);
  }
  const basalt = new T.ShaderMaterial({
    uniforms: { dusk },
    vertexShader: `varying vec3 v;
      void main(){
        v=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);
      }`,
    fragmentShader:
      gl +
      `
      varying vec3 v;uniform float dusk;
      void main(){
        vec3 n=normalize(cross(dFdx(v),dFdy(v)));
        vec2 fold=vec2(dot(v.xz,vec2(1.,-.26)),v.y+.085*v.x);
        float seams=evNoise2(fold*vec2(3.7,18.9)+.39*evNoise2(v.xz*4.));
        float cut=evNoise2(fold*vec2(9.43,7.27)+v.z);
        float angle=max(.0,dot(n,vec3(-.86,.347,-.382)));
        float wet=smoothstep(.037,.361,v.y+.121*cut);
        vec3 c=mix(vec3(.171,.134,.172),vec3(.462,.296,.224),angle);
        c+=vec3(.096,.073,.064)*smoothstep(.2,.86,n.y);
        c*=.626+.318*seams+.342*cut;
        c+=vec3(.162,.101,.031)*smoothstep(.53,.81,cut)*smoothstep(.347,.86,n.y)*wet;
        c=mix(c,c*vec3(.356,.49,.718)+vec3(.018,.022,.033),dusk);
        c*=.713+.287*wet;
        c=mix(c,vec3(.728,.453,.389)*(1.-.73*dusk),haze(distance(v,cameraPosition),.0058));
        gl_FragColor=vec4(c+.024*grain(),1.);
      }`,
  });
  const stone = new T.DodecahedronGeometry(1);
  const p = stone.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const k = 1 + 0.112 * Math.sin(11.342 * x + 6.54 * z);
    p.setXYZ(i, x * k + 0.09 * y, Math.tanh(1.77 * y), z * k - 0.159 * y);
  }
  const rocks = new T.InstancedMesh(stone, basalt, blocks.length);
  blocks.forEach((m, i) => rocks.setMatrixAt(i, m));
  scene.add(rocks);
}

// The little tower printed in the notebook stands at the mouth of this
// sheltered bay. The ferry pier meets the same headland as the walker.
export function shoreVillage(
  scene: T.Scene,
  island: T.PlaneGeometry,
  cliff: T.PlaneGeometry,
  clock: T.IUniform<number>,
  dusk: T.IUniform<number>,
  crowns?: Uint8Array,
) {
  const rig = new RoomFurniture(),
    r = random(65172);
  const paper = (tone: number) => rig.own(new T.MeshBasicMaterial({ color: tone }));
  const white = rig.finish(0xf2e2cc, 0.81),
    red = rig.finish(0xad4735, 0.68),
    ink = rig.finish(0x3b3443, 0.54, 0.19),
    light = paper(0xffdf83),
    shadow = rig.finish(0x51434a, 0.79),
    glass = paper(0x4c3f4b);
  // Ambient light from the sea keeps the unlit elevations in the
  // surrounding haze even after the direct sun has gone.
  for (const surface of [shadow, ink, white, red]) surface.emissive.set(0x3a2f3b);
  // Dusk reaches the lantern first, then the keeper's house, then
  // windows down the path. Keep each row a single material batch.
  const eveningWindows = new T.Color(1.36, 0.584, 0.183);
  const dayWindows = new T.Color(0.253, 0.172, 0.164);
  const windows = [glass, paper(0x4c3f4b), paper(0x4c3f4b), paper(0x4c3f4b)];
  const unlit = new T.Color(0.536, 0.373, 0.261),
    shining = new T.Color(1.57, 0.993, 0.426);
  const granite = rig.finish(0x938574, 0.928);
  granite.emissive.setRGB(0.095, 0.067, 0.071);
  const x = 3.35,
    z = -18.61;
  const base = terrainHeight(island, x, z) - 0.078;
  const lampY = base + 3.973;
  const wheel = (y: number, a: number, b: number, h: number, mat: T.Material) =>
    rig.mesh(new T.CylinderGeometry(a, b, h, 32), mat, [x, y + base, z]);
  const facade = rig.own(
    new T.ShaderMaterial({
      uniforms: { dusk },
      vertexShader: `varying vec3 face,vert;void main(){
    face=normal;vert=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
      fragmentShader:
        gl +
        `uniform float dusk;varying vec3 face,vert;
    void main(){
     float sun=clamp(.326+.87*dot(normalize(face),vec3(-.94,.233,.364)),0.,1.);
     float red=1.-smoothstep(.416,.429,abs(vert.y-.367));
     vec3 color=mix(vec3(.964,.854,.737),vec3(.791,.153,.056),red);
     color*=mix(vec3(.51,.469,.611),vec3(1.,.944,.807),sun);
     vec2 uv=vec2(atan(face.z,face.x)*3.81972,vert.y*8.7);
     float edge=abs(fract(uv.y)-.5);
     float patina=evNoise2(vec2(uv.x*1.89,.4*uv.y));
     float course=1.-smoothstep(.47,.496,edge);
     color*=.806+.089*patina+.047*evNoise2(floor(uv+vec2(.5*mod(floor(uv.y),2.),.0)))+.061*course;
     color*=.663+.337*smoothstep(0.,.49,2.118-vert.y)*smoothstep(-1.427,-.75,vert.y);
     color=mix(color,color*vec3(.312,.389,.582)+vec3(.021,.018,.04),dusk);
     color+=vec3(.215,.095,.039)*bell((vert.y-1.976)*4.)*dusk;
     gl_FragColor=vec4(color,1.);
    }`,
    }),
  );
  // The lamp rises from three stone courses cut into the hill.
  // A low trail linking the sills is visible from above the cloud.
  wheel(-0.308, 1.072, 1.294, 0.704, granite);
  wheel(0.077, 0.982, 1.087, 0.143, white);
  wheel(0.158, 0.781, 0.864, 0.089, granite);
  wheel(1.332, 0.389, 0.704, 4.472, facade);
  wheel(3.54, 0.629, 0.452, 0.217, ink);
  wheel(3.633, 0.63, 0.62, 0.043, red);
  wheel(3.724, 0.553, 0.624, 0.097, white);
  wheel(3.332, 0.428, 0.462, 0.067, white);
  wheel(0.255, 0.694, 0.732, 0.355, shadow);
  wheel(0.463, 0.616, 0.687, 0.092, ink);
  wheel(3.967, 0.364, 0.364, 0.434, light);
  wheel(4.24, 0.599, 0.612, 0.116, red);
  wheel(4.499, 0.069, 0.595, 0.427, red);
  for (let i = 0; i < 15; i++) {
    const k = (2 * Math.PI * i) / 15;
    rig.rod(
      [x + 0.571 * Math.cos(k), base + 3.67, z + 0.571 * Math.sin(k)],
      [x + 0.571 * Math.cos(k), base + 4.024, z + 0.571 * Math.sin(k)],
      0.018,
      ink,
    );
    if (i % 2)
      rig.rod(
        [x + 0.362 * Math.cos(k), base + 3.68, z + 0.362 * Math.sin(k)],
        [x + 0.362 * Math.cos(k), base + 4.185, z + 0.362 * Math.sin(k)],
        0.025,
        ink,
      );
  }
  rig.mesh(new T.TorusGeometry(0.572, 0.024, 6, 42), ink, [x, base + 4.024, z]).rotation.x = Math.PI / 2;
  rig.rod([x, base + 4.54, z], [x, base + 5.229, z], 0.027, ink);
  for (let j = 0; j < 4; j++) {
    const y = base + 0.887 + 0.704 * j,
      w = z + 0.586 - j * 0.05;
    rig.box([x, y, w], [0.155, 0.244, 0.081], ink);
    rig.box([x, y, w + 0.041], [0.098, 0.167, 0.012], j % 2 === 0 ? glass : shadow);
    rig.box([x, y - 0.128, w], [0.201, 0.041, 0.116], white);
  }
  // A few keepers' cottages follow the slope. Seat each stone sill just
  // above the highest corner so the eaves never float over the hillside.
  const cottages = [
    [4.91, -18.58, 1],
    [6.13, -18.63, 0.82],
    [7.36, -18.49, 0.92],
    [8.52, -18.64, 0.837],
    [5.69, -15.33, 0.83],
    [7.027, -15.28, 0.69],
    [8.12, -15.841, 0.747],
  ];
  cottages.forEach(([u, v, k], j) => {
    let y = -Infinity;
    for (const dx of [-0.5, 0.5])
      for (const dz of [-0.38, 0.38]) y = Math.max(y, terrainHeight(island, u + dx * k, v + dz * k));
    const wall = j % 3 === 1 ? red : white;
    rig.box([u, y + 0.061 * k, v + 0.354 * k], [1.124 * k, 0.109 * k, 0.414 * k], granite);
    const roof = j % 3 === 0 ? red : shadow;
    rig.box([u, y - 0.498, v], [1.004 * k, 1.166, 0.806 * k], shadow);
    rig.box([u, y + 0.309 * k, v], [k, 0.521 * k, 0.796 * k], wall);
    const gable = rig.mesh(new T.CylinderGeometry(0.71 * k, 0.71 * k, 0.79 * k, 4), wall, [u, y + 0.55 * k, v]);
    gable.rotation.x = Math.PI / 2;
    gable.scale.z = 0.371;
    gable.scale.x = 0.705;
    for (const side of [-1, 1]) {
      rig.box([u + side * 0.268 * k, y + 0.674 * k, v], [0.64 * k, 0.068 * k, 0.947 * k], roof).rotation.z =
        -side * 0.503;
      for (const lateral of [false, true]) {
        const win = lateral ? u - 0.508 * k : u + side * 0.303 * k,
          back = lateral ? v + side * 0.178 * k : v + 0.405 * k;
        const pane = (edge: number, material: T.Material, slip: number) => {
          rig.box(
            [win - (lateral ? slip : 0), y + 0.341 * k, back + (lateral ? 0 : slip)],
            lateral ? [0.043, edge * k, 0.787 * edge * k] : [0.787 * edge * k, edge * k, 0.043],
            material,
          );
        };
        pane(0.224, ink, 0);
        pane(0.158, (j + side) % 3 === 0 ? shadow : windows[1 + (j % 3)], 0.01);
      }
    }
    rig.box([u, y + 0.247 * k, v + 0.412 * k], [0.212 * k, 0.421 * k, 0.039], ink);
    rig.box([u + 0.229 * k, y + 0.77 * k, v - 0.166 * k], [0.128 * k, 0.432 * k, 0.174 * k], wall);
    rig.box([u + 0.229 * k, y + 0.986 * k, v - 0.166 * k], [0.162 * k, 0.071 * k, 0.189 * k], shadow);
  });
  const trail = new T.CatmullRomCurve3([
    new T.Vector3(3.43, 0, -17.72),
    new T.Vector3(4.662, 0, -17.57),
    new T.Vector3(5.784, 0, -17.188),
    new T.Vector3(5.022, 0, -16.1),
    new T.Vector3(4.434, 0, -14.867),
    new T.Vector3(6.644, 0, -14.537),
  ]);
  for (let i = 0; i <= 57; i++) {
    const p = trail.getPoint(i / 57);
    const tangent = trail.getTangent(i / 57);
    const h = terrainHeight(island, p.x, p.z);
    if (h < 0.119) continue;
    rig.box([p.x, h - 0.047, p.z], [0.361, 0.172, 0.156], granite).rotation.y = Math.atan2(tangent.x, tangent.z);
    if (i % 7 === 2) {
      const u = p.x + tangent.z * 0.223;
      const v = p.z - tangent.x * 0.223;
      rig.rod([u, h - 0.081, v], [u, h + 0.111, v], 0.026, ink);
      rig.box([u, h + 0.129, v], [0.064, 0.046, 0.064], light);
    }
  }
  const trees: number[][] = [];
  for (let i = 0; i < 4310; i++) {
    const u = -32 + 64 * r(),
      v = -49 + 39 * r(),
      y = terrainHeight(island, u, v);
    if (y < 0.48 || Math.hypot(u - x, v - z) < 1.53 || (v > z && Math.abs(u - x) < 2.5)) continue;
    if (v > -20 && cottages.some(([a, b]) => Math.abs(u - a) < 0.78 && Math.abs(v - b) < 0.76)) continue;
    const h = 0.416 + r() ** 1.24 * (0.743 + 1.43 * smooth(1, 3.1, y));
    trees.push([u, y - 0.19, v, h, 0.591 + 0.606 * r(), r(), Number(r() < 0.321)]);
  }
  // Low wind-sheared shrubs grow in the cracks below the cottages.
  for (let i = 0; i < 364; i++) {
    const u = 0.16 + r() * 9.51,
      v = -18.31 + 5.92 * r(),
      y = terrainHeight(island, u, v);
    if (y < 0.176 || y > 2.916 || Math.hypot(u - x, v - z) < 0.88) continue;
    const h = 0.208 + 0.47 * r() * (0.389 + 0.611 * Math.abs(Math.sin(1.52 * v + 0.69 * u)));
    trees.push([u, y - 0.105, v, h, 0.613 + 0.46 * r(), 0.17 + 0.72 * r(), Number(r() < 0.23)]);
  }
  // A sheltered walk winds through copper beeches above the landing.
  // Vary their height with the actual bluff so the jetty has a far end.
  for (let i = 0; i < 645; i++) {
    const u = -9.1 + r() * 31,
      v = 2.88 + r() * 10.389;
    const y = terrainHeight(cliff, u, v);
    if (y < 0.616 || (u < 5.3 && v < 8.64) || (u < -6.24 && v < 9.235)) continue;
    const h = 0.57 + r() ** 1.121 * 3.78;
    trees.push([u, y - 0.348, v, h, 0.836 + 0.34 * r(), r(), Number(r() < 0.16)]);
  }
  reefShelves(scene, island, cliff, dusk);
  copse(scene, clock, dusk, trees, crowns);
  rotatingLantern(scene, x, lampY, z, clock, dusk);

  // A floating pontoon, keel posts and a worn timber gangway.
  const timber = rig.own(
    new T.ShaderMaterial({
      uniforms: { dusk },
      vertexShader: `varying vec3 v;void main(){v=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);}`,
      fragmentShader: `varying vec3 v;uniform float dusk;
     float hash(vec2 x){vec3 a=fract(x.xyx*.1341);a+=dot(a,a.zxy+33.11);return fract((a.x+a.y)*a.z);}
     void main(){
       float grain=hash(floor(v.xz*vec2(113.,3.41)));
       float board=hash(floor(v.xz*vec2(5.793,.54)));
       vec3 base=mix(vec3(.137,.072,.041),vec3(.391,.201,.109),board*.691+.183*grain);
       float top=abs(normalize(cross(dFdx(v),dFdy(v))).y);
       float end=1.-smoothstep(.31,.781,abs(v.z-5.73));
       float lamp=exp(-9.*abs(abs(v.z-5.73)-.635));
       gl_FragColor=vec4((base*(.397+.692*top)*(.781+.211*end)+vec3(.16,.067,.019)*lamp)*(1.-.45*dusk),1.);
     }`,
    }),
  );
  const post = rig.finish(0x6d4b32, 0.91);
  const metal = rig.finish(0xbba18c, 0.438, 0.74);
  for (const sign of [-1, 1]) {
    const z = 5.73 + sign * 0.69;
    const rope: [number, number, number][] = [];
    for (let j = 0; j <= 5; j++) {
      const h = 0.384 + 1.737 * smooth(0.244, 0.996, (j * 5) / 26);
      const x = -9.25 + (4.657 * j * 5) / 26;
      rig.rod([x, -0.394, z], [x, h + 0.646, z], 0.072, post);
      rig.rod([x, h + 0.613, z], [x, h + 0.673, z], 0.078, metal);
      rig.rod([x, h + 0.396, z], [x, h + 0.441, z], 0.076, metal);
      if (j > 0) {
        const h0 = rope[rope.length - 1][1];
        rope.push([x - 0.43, 0.5 * (h0 + h + 0.527) - 0.101, z]);
      }
      rope.push([x, h + 0.534, z]);
    }
    rig.wire(rope, 0.019, white);
    rig.box([-8.61, 0.159, z], [1.942, 0.262, 0.179], post, 0.042);
    rig.rod([-9.362, -0.436, z], [-9.362, 0.921, z], 0.101, post);
    rig.rod([-9.362, 0.823, z], [-9.362, 0.881, z], 0.111, metal);
  }
  for (let i = 0; i < 27; i++) {
    const k = i / 26,
      u = -9.25 + 4.657 * k;
    const y = 0.384 + 1.737 * smooth(0.244, 0.996, k);
    rig.box([u, y, 5.73], [0.171, 0.115, 1.527], timber);
    if (!(i % 5)) {
      for (const side of [-1, 1]) {
        const z = 5.73 + side * 0.684;
        rig.box([u, (y - 0.22) * 0.5, z], [0.098, y + 1.32, 0.093], ink);
        rig.box([u, y + 0.51, z], [0.11, 0.08, 0.118], light);
      }
    }
  }
  rig.batch();
  scene.add(rig.group);
  const boat = harborLaunch(clock);
  scene.add(boat);
  const stroke = fitOars(boat, scene, 0);
  const sunlight = new T.HemisphereLight(0xfff1d4, 0x844555, 1.38);
  const sun = new T.DirectionalLight(0xffc578, 1.21);
  sun.position.set(-12, 7, -4);
  scene.add(sun, sunlight);
  const dayLight = sunlight.color.clone(),
    nightLight = new T.Color(0xa6b6ff);
  const landing = new T.Vector3(-5.44, 3.46, 5.87),
    path = new T.Vector3(-3.97, 3.37, 2.133);
  const cabin = new T.Vector3(),
    intent = new T.Vector3();
  return (camera: T.PerspectiveCamera, aim: T.Vector3, t: number) => {
    const night = smooth(0.227, 0.921, dusk.value);
    sunlight.color.lerpColors(dayLight, nightLight, night);
    sunlight.intensity = 1.446 - 0.759 * night;
    sun.intensity = 1.373 - 1.196 * night;
    light.color.lerpColors(unlit, shining, smooth(0.198, 0.453, dusk.value));
    windows.forEach((pane, i) => {
      const start = 0.316 + 0.129 * i;
      pane.color.lerpColors(dayWindows, eveningWindows, smooth(start, start + 0.162, dusk.value));
    });
    white.emissive.setRGB(0.086 - 0.063 * night, 0.062 - 0.036 * night, 0.053 - 0.028 * night);
    granite.emissive.setRGB(0.095 - 0.062 * night, 0.067 - 0.047 * night, 0.071 - 0.031 * night);
    boat.visible = t > 0 && t < 0.914;
    // The mast may already be behind the camera. The climb up the
    // path continues until it meets the coastal viewpoint exactly.
    if (t <= 0) {
      stroke(clock.value, 0);
      return;
    }
    const travel = smooth(0.296, 0.719, t);
    const step = smooth(0.709, 0.937, t);
    const bob = Math.sin(1.52 * clock.value);
    boat.position.set(-68.28 + 56.087 * travel, 0.012 + 0.044 * bob, 19.17 - 12.797 * travel);
    pitchAtSea(boat, clock.value);
    stroke(clock.value, t);
    const shore = smooth(0.794, 0.986, t);
    passenger(clock.value, boat.position.x, boat.position.y, boat.position.z, cabin, intent, t);
    const arc = Math.sin(Math.PI * step);
    cabin.lerp(landing, step);
    cabin.y += arc * 0.351;
    intent.lerp(path, step);
    camera.position.lerp(cabin, 1 - shore);
    aim.lerp(intent, 1 - shore);
  };
}
