// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, random, smooth } from './common';

type Point = [number, number, number];

// A folded blade with seven serrated lobes. The breeze belongs to the trees on the bank.
function blade(detail = 5, divisions = 1) {
  const vertices: number[] = [0, 0, 0],
    uv: number[] = [0, 0],
    indices: number[] = [];
  const add = (x: number, y: number, z: number, stem = false) => {
    vertices.push(x, y, z);
    uv.push(x, stem ? -2 : y);
    const end = vertices.length / 3 - 1;
    if (!stem && end > 1) indices.push(0, end - 1, end);
  };
  for (let i = -3; i <= 3; i++) {
    const size = [1, 0.91, 0.724, 0.421][Math.abs(i)];
    for (let j = -detail; j <= detail; j++) {
      if (i > -3 && j === -detail) continue;
      const k = Math.abs(j) / detail;
      const span = i * 0.694 + 0.347 * Math.sign(j) * Math.pow(k, 0.826);
      const teeth = k === 0 ? 1.167 : j % 2 !== 0 && k < 1 ? 1.019 : 0.961;
      const length =
        divisions > 1
          ? size *
            (1 - 0.596 * k ** 1.283) *
            teeth *
            (1 + 0.053 * Math.sin(4.67 * i) + 0.024 * Math.sin(j * 0.479 + i * 2.03))
          : size * (1 - 0.664 * k ** 0.83) * teeth;
      add(
        Math.sin(span) * length,
        Math.cos(span) * length,
        0.098 * length * (1 - k * k) + 0.079 * Math.sin(i * 5.2) * length,
      );
    }
  }
  indices.push(0, 1, vertices.length / 3 - 1);
  // Only the travelling leaf needs a curved midrib between its centre
  // and the teeth. The entire crown keeps the original single fan.
  if (divisions > 1) {
    const ring = vertices.length / 3 - 1;
    const outside = vertices.slice(3);
    vertices.length = 3;
    uv.length = 2;
    indices.length = 0;
    for (let row = 1; row <= divisions; row++) {
      const r = row / divisions;
      for (let i = 0; i < ring; i++) {
        const x = outside[3 * i] * r,
          y = outside[3 * i + 1] * r;
        const z = outside[3 * i + 2] * r + 0.216 * x * x - 0.113 * y * y + 0.042 * Math.sin(7 * x + 3 * y) * r;
        vertices.push(x, y, z);
        uv.push(x, y);
        const now = 1 + (row - 1) * ring + i;
        const next = i + 1 === ring ? now + 1 - ring : now + 1;
        if (row === 1) indices.push(0, now, next);
        else indices.push(now - ring, now, next, now - ring, next, next - ring);
      }
    }
  }
  const start = vertices.length / 3;
  add(-0.021, 0.024, 0, true);
  add(0.021, 0.024, 0, true);
  add(0.061, -0.518, 0.044, true);
  add(0.043, -0.523, 0.042, true);
  indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  return geometry;
}
function crown() {
  const r = random(751),
    wood: number[] = [],
    dark: number[] = [],
    leaves: { position: T.Vector3; hue: number; radius: number }[] = [];
  const twig = (a: T.Vector3, b: T.Vector3, ra: number, rb: number) => {
    const along = b.clone().sub(a).normalize();
    const right = new T.Vector3(0, 0, 1).cross(along).normalize();
    const other = new T.Vector3().crossVectors(right, along).normalize();
    const around = (k: number) => right.clone().multiplyScalar(Math.cos(k)).addScaledVector(other, Math.sin(k));
    const n = ra > 0.024 ? 7 : 4;
    for (let i = 0; i < n; i++) {
      const p = around((i * 2 * Math.PI) / n),
        q = around(((i + 1) * 2 * Math.PI) / n);
      const c = a.clone().addScaledVector(p, ra),
        d = a.clone().addScaledVector(q, ra),
        e = b.clone().addScaledVector(p, rb),
        f = b.clone().addScaledVector(q, rb);
      const value = 0.43 + 0.56 * Math.max(0, -p.x + 0.28 * p.y) + r() * 0.12;
      for (const point of [c, d, e, d, f, e]) {
        wood.push(point.x, point.y, point.z);
        dark.push(0.217 * value, 0.098 * value, 0.086 * value);
      }
    }
  };
  function shoot(p: T.Vector3, dir: T.Vector3, length: number, generation: number, hue: number) {
    const tip = p.clone().addScaledVector(dir, length);
    const size = 0.004 + 0.015 * generation ** 1.5;
    twig(p, tip, size * length, Math.max(0.0013, size * 0.51 * length));
    if (generation) {
      for (let j = 0; j < 3; j++) {
        const branch = dir
          .clone()
          .multiplyScalar(0.82)
          .add(new T.Vector3(r() - 0.59, r() * 1.39 - 0.754, r() * 1.67 - 0.84))
          .normalize();
        shoot(tip, branch, length * (0.49 + r() * 0.323), generation - 1, hue + 0.23 * (r() - 0.5));
      }
    } else {
      for (let j = 0; j < 10; j++) {
        const point = tip.clone().lerp(p, r() * 0.48);
        point.x += (r() - 0.5) * 0.214;
        point.z += (r() - 0.5) * 0.276;
        point.y += (r() - 0.692) * 0.178;
        leaves.push({ position: point, hue: hue + 0.347 * (r() - 0.5), radius: 0.061 + r() * 0.087 });
      }
    }
  }
  function fork(points: Point[], width: number) {
    const nodes = points.map((p) => new T.Vector3(...p));
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1],
        b = nodes[i],
        left = 1 - i / nodes.length;
      twig(a, b, width * (left + 0.117), width * left * 0.882);
      if (i < 2) continue;
      const n = i === 2 ? 1 : 2;
      for (let k = 0; k < n; k++) {
        const v = new T.Vector3(
          -0.315 - r() * 0.467,
          k === 0 ? 0.06 - r() * 0.947 : r() * 0.571,
          1.52 * r() - 0.718,
        ).normalize();
        shoot(b, v, (0.318 + 0.274 * r()) * (0.63 + 0.537 * left), i % 3 === 0 ? 2 : 1, r() * 0.809 + 0.07);
      }
    }
  }
  fork(
    [
      [3.67, 2.2, 3.47],
      [3.624, 4.15, 3.379],
      [3.162, 4.96, 3.266],
      [2.477, 5.36, 3.45],
      [1.786, 5.371, 3.65],
      [1.229, 5.47, 3.82],
      [0.67, 5.396, 3.785],
      [0.236, 5.417, 3.63],
      [-0.382, 5.236, 3.475],
      [-0.683, 5.183, 3.387],
      [-1.16, 5.139, 3.62],
    ],
    0.119,
  );
  fork(
    [
      [3.25, 4.843, 3.31],
      [2.745, 5.07, 2.83],
      [1.97, 5.16, 2.514],
      [1.231, 4.996, 2.283],
      [0.817, 5.083, 2.136],
      [0.421, 5.051, 2.085],
    ],
    0.087,
  );
  fork(
    [
      [2.992, 4.942, 3.37],
      [2.264, 5.47, 3.112],
      [1.271, 5.817, 3.04],
      [0.488, 5.861, 2.734],
      [-0.177, 5.76, 2.78],
      [-0.782, 5.747, 2.612],
      [-1.269, 5.789, 2.534],
      [-1.891, 5.61, 2.667],
    ],
    0.099,
  );
  const stem = new T.BufferGeometry();
  stem.setAttribute('position', new T.Float32BufferAttribute(wood, 3));
  stem.setAttribute('color', new T.Float32BufferAttribute(dark, 3));
  return { stem, leaves };
}

// Thin paper, lit from the back. The secondary veins fork outwards
// on both sides of each of the seven primary ribs.
function autumnLeaf() {
  const leaf = new T.Mesh(
    blade(19, 12),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: `varying vec3 P;varying vec2 q;
    void main(){
      q=uv;vec4 p=modelMatrix*vec4(position,1.);
      P=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;
    }`,
      fragmentShader:
        gl +
        `
      varying vec3 P;varying vec2 q;
      void main(){
        if(q.y<-1.){
          gl_FragColor=vec4(.427,.133,.034,1.);
          return;
        }
        float a=atan(q.x,q.y);
        float r=length(q);
        float axis=mod(a+.347,.694)-.347;
        float rib=abs(sin(axis))*r;
        float pulp=evFbm2(q*8.7);
        float fleck=evNoise2(q*128.);
        float fibre=evNoise2(q*291.);
        float light=smoothstep(.08,.928,r+.31*(pulp-.49));
        float primary=1.-smoothstep(.001, .0112-.008*light+.384*fwidth(rib),rib);
        float v=(r-rib*.926+rib*rib*1.214+.013*pulp)*14.;
        float side=bell(sin(v*3.14159)*6.)*(1.-smoothstep(.041,.153,rib));
        float capillary=bell(sin((v*4.8+rib*66.+.551*fleck)*3.14)*4.);
        float mottle=smoothstep(.49,.861,.56*pulp+.26*fleck+.16*fibre+.23*rib);
        vec3 n=normalize(cross(dFdx(P),dFdy(P)));
        float shine=abs(dot(n,normalize(vec3(-.56,.27,-1.))));
        vec3 red=mix(vec3(.673,.043,.018),vec3(.917,.428,.072),1.-light);
        red=mix(red,vec3(.724,.096,.019),smoothstep(.523,.816,pulp+.279*rib));
        red=mix(red,vec3(.541,.039,.026),mottle*.834);
        red*=.599+.316*pulp+.195*fleck+.092*fibre+.147*shine;
        red+=vec3(.224,.088,.012)*shine*shine;
        float copper=smoothstep(.39,.797,evFbm2(q*4.71+1.56*pulp)+.12*fleck);
        red+=vec3(.09,.17,.016)*copper;
        red+=vec3(.319,.341,.123)*(.823*primary+.421*side+.084*capillary);
        red+=vec3(.123,.079,.016)*bell(rib*23.);
        red*=1.-.531*bell((pulp-.361)*17.)*smoothstep(.624,.911,fleck);
        red*=1.-.346*smoothstep(.621,.826,pulp+.129*fleck)*smoothstep(.281,.791,r);
        float pit=min(length(q-vec2(-.313,.537)),length(q-vec2(.581,.142))*1.6);
        if(pit+.012*fleck<.021)discard;
        red*=1.-.45*bell((pit-.019)*109.);
        gl_FragColor=vec4(red,1.);
      }`,
    }),
  );
  leaf.name = 'travelling-maple';
  return leaf;
}

const breeze = `
 uniform float time;
 vec3 sway(vec3 p){
    float k=p.x*.834+p.z*1.51;
    return vec3(.021*sin(k+time*1.38),.023*sin(k+.81*time)+.017*cos(1.76*k+time*2.04),.0);
 }`;

export function redMaple(scene: T.Scene, time: T.IUniform<number>, dusk: T.IUniform<number>) {
  const { stem, leaves } = crown();
  const bark = new T.Mesh(
    stem,
    new T.ShaderMaterial({
      uniforms: { time, dusk },
      side: T.DoubleSide,
      vertexColors: true,
      vertexShader:
        breeze +
        `
      varying vec3 tint;
      void main(){
         tint=color;
         gl_Position=projectionMatrix*modelViewMatrix*vec4(position+sway(position),1.);
      }`,
      fragmentShader: `uniform float dusk;varying vec3 tint;
       void main(){gl_FragColor=vec4(tint*mix(vec3(1.),vec3(.27,.361,.742),dusk),1.);}`,
    }),
  );
  const foliage = new T.Group();
  foliage.add(bark);
  scene.add(foliage);
  const paper = new T.ShaderMaterial({
    uniforms: { time, dusk },
    side: T.DoubleSide,
    vertexShader:
      breeze +
      `
    varying vec2 q;
    varying vec3 tint,P;
    varying float facing;
    void main(){
      tint=instanceColor;
      vec3 root=instanceMatrix[3].xyz;
      vec3 p=position;
      float wave=sin(4.133*root.x+7.21*root.y+time*2.54+instanceColor.x*6.);
      p.z+=.131*(p.y*p.y+p.x*p.x)*wave+.141*p.x*p.x;
      p.y+=.026*cos(3.*time+root.y)*p.x;
      vec4 local=instanceMatrix*vec4(p,1.);
      if(root.y>4.)local.xyz+=sway(root);
      P=(modelMatrix*local).xyz;
      q=uv;
      facing=normalize(instanceMatrix[2].xyz).z;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`,
    fragmentShader:
      gl +
      `
     uniform float dusk;varying vec2 q;varying vec3 tint,P;varying float facing;
     void main(){
       float a=atan(q.x,q.y);
       float r=length(q);
       float ray=mod(a+.347,.694)-.347;
       float grainy=evNoise2(q*74.);
       float rib=abs(sin(ray))*r;
       float vein=1.-smoothstep(.004,.012+fwidth(rib)*.53,rib);
       float lobes=sin((r-rib*.827)*64.+grainy*.32);
       vec3 n=normalize(cross(dFdx(P),dFdy(P)));
       float backlight=abs(dot(n,normalize(vec3(-.513,.48,-1.))));
       float shade=.706+.226*backlight+.146*facing+.062*(grainy-.45);
       vec3 c=tint*shade*(.791+.337*smoothstep(.04,.77,r));
       c+=vec3(.175,.118,.043)*vein+.028*lobes*(1.-smoothstep(.03,.18,rib));
       if(q.y<-1.)c=tint*.588;
       c=mix(c,c*vec3(.316,.382,.641)+vec3(.059,.045,.071),dusk*.846);
       gl_FragColor=vec4(c+.022*grain(),1.);
     }`,
  });
  // Take one real leaf off the lowest twig. Keep the other leaves
  // instanced and retrace the fall from walk, independently of the wind.
  const tip = new T.Vector3(-1.692, 5.661, 2.697);
  const falling = leaves.reduce((a, b) =>
    a.position.distanceToSquared(tip) < b.position.distanceToSquared(tip) ? a : b,
  );
  const hero = autumnLeaf();
  const attached = new T.Quaternion();
  const released = new T.Quaternion();
  const eddy = new T.Vector3();
  scene.add(hero);
  const geometry = blade();
  const branches = new T.InstancedMesh(geometry, paper, leaves.length);
  const r = random(57823);
  const layout = new T.Object3D();
  const hot = new T.Color(0.908, 0.266, 0.067),
    shade = new T.Color(0.343, 0.059, 0.066),
    honey = new T.Color(1, 0.622, 0.158);
  const pigment = (k: number) =>
    shade
      .clone()
      .lerp(hot, smooth(0.02, 0.78, k))
      .lerp(honey, smooth(0.717, 1.021, k));
  for (let i = 0; i < leaves.length; i++) {
    const { position, hue, radius } = leaves[i];
    layout.position.copy(position);
    layout.scale.setScalar(radius);
    layout.rotation.set((r() - 0.5) * 2.942, (r() - 0.5) * 2.664, Math.PI + (r() - 0.5) * 4.18, 'ZXY');
    const color = pigment(hue).multiplyScalar(0.663 + r() * 0.446);
    if (leaves[i] === falling) {
      attached.copy(layout.quaternion);
      layout.scale.setScalar(0.0001);
    }
    layout.updateMatrix();
    branches.setMatrixAt(i, layout.matrix);
    branches.setColorAt(i, color);
  }
  // Both are on the cliff behind the visible inlet. Only drifting
  // leaves can travel past the camera into the reflected hemisphere.
  bark.layers.set(1);
  branches.layers.set(1);
  foliage.add(branches);
  const drifting = Array.from({ length: 12 }, () => ({
    size: 0.028 + 0.044 * r(),
    offset: r(),
    lane: r(),
    near: r(),
    speed: 0.042 + 0.043 * r(),
  }));
  const breezeLeaves = new T.InstancedMesh(blade(7), paper, drifting.length);
  breezeLeaves.frustumCulled = false;
  breezeLeaves.instanceMatrix.setUsage(T.DynamicDrawUsage);
  drifting.forEach((_, i) => breezeLeaves.setColorAt(i, pigment(0.413 + 0.691 * r())));
  scene.add(breezeLeaves);
  return (walk: number, spread: number, tall: number, sec: number, waterline: number) => {
    const bank = T.MathUtils.lerp(1.059, 0.133, spread) - 0.106 * tall;
    foliage.position.x = bank + smooth(0.364, 0.79, walk) * 1.44;
    foliage.position.y = smooth(0.361, 0.79, walk) * 0.76 + 0.05 + 0.259 * tall * smooth(0.046, 0.297, walk);
    foliage.visible = walk < 0.905 && waterline < 0.126;
    for (const [i, d] of drifting.entries()) {
      const phase = (d.offset + sec * d.speed + walk * 0.23) % 1;
      const curl = sec * 1.4 + d.lane * 31.4;
      layout.position.set(
        0.87 + d.lane * 3.88 - 6.41 * phase + 0.531 * Math.sin(curl),
        6.399 - phase * 5.176 + 0.389 * Math.cos(curl * 1.36),
        4.041 - d.near * 3.276 - 3.011 * phase,
      );
      layout.scale.setScalar(
        d.size * (1 - smooth(0.6, 1, walk)) * smooth(0, 0.114, phase) * (1 - smooth(0.744, 1, phase)),
      );
      layout.rotation.set(curl * 1.02, Math.cos(curl * 2.08) * 1.104, curl * 0.673 + d.lane * 4, 'XYZ');
      layout.updateMatrix();
      breezeLeaves.setMatrixAt(i, layout.matrix);
    }
    breezeLeaves.visible = walk < 1 && waterline < 0.1;
    breezeLeaves.instanceMatrix.needsUpdate = true;
    // A gust rolls the leaf off the real twig. It is carried towards
    // the viewer, stalls briefly in an eddy, then falls out over the bay.
    // There is no scale animation while the leaf is in view.
    const release = smooth(0.077, 0.283, walk);
    const inbound = T.MathUtils.smootherstep(walk, 0.072, 0.465);
    const away = T.MathUtils.smootherstep(walk, 0.478, 0.831);
    const angle = walk * 18.46 + 0.197 * Math.sin(sec * 0.937);
    const air = Math.sin(Math.PI * inbound);
    const wind = smooth(0.143, 0.427, walk) * (1 - smooth(0.518, 0.713, walk));
    const k = falling.position.x * 0.834 + falling.position.z * 1.51;
    hero.position.copy(falling.position).add(foliage.position);
    hero.position.x += 0.021 * Math.sin(k + sec * 1.38);
    hero.position.y += 0.023 * Math.sin(k + 0.81 * sec) + 0.017 * Math.cos(1.76 * k + sec * 2.04);
    const glide = walk - 0.447;
    eddy.set(
      -1.879 + 0.071 * spread - 3.149 * glide + 0.096 * tall + 0.054 * Math.sin(angle),
      4.553 - 0.491 * glide + 0.049 * Math.cos(angle * 0.81),
      6.193 - 0.531 * spread - 1.455 * glide - 0.211 * tall + 0.032 * Math.cos(angle),
    );
    hero.position.lerp(eddy, inbound);
    hero.position.x += 0.411 * air * Math.cos(angle - 0.9) - 1.98 * away;
    hero.position.y += 0.146 * air * Math.sin(angle + 0.16) - 4.957 * away;
    hero.position.z -= 4.624 * away;
    layout.rotation.set(
      0.231 + 0.883 * Math.cos(angle * 1.333) - 0.528 * wind,
      0.047 + 0.634 * Math.sin(angle + 0.926),
      2.934 - 6.597 * inbound + 4.496 * away + 0.654 * Math.sin(angle),
      'ZXY',
    );
    released.setFromEuler(layout.rotation);
    hero.quaternion.slerpQuaternions(attached, released, release);
    hero.scale.setScalar(0.144 * (1 - smooth(0.751, 0.867, walk)));
    hero.visible = walk < 0.867 && waterline < 0.1;
    return hero.position;
  };
}
