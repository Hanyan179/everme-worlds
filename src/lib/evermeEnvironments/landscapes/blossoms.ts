import * as T from 'three';
import { random, gl } from './common';

export function canopy(soil: (x: number, z: number) => number) {
  const r = random(192);
  const wood: number[] = [],
    col: number[] = [],
    leaves: number[] = [],
    leafColor: number[] = [],
    petals: number[] = [];
  // Sweep a tapering trunk through a forked tree, then scatter sprays of leaves along the last forks.
  function limb(p: T.Vector3, dir: T.Vector3, len: number, w: number, n: number, kind: number) {
    const side = new T.Vector3(0, 0, 1).cross(dir).normalize(),
      up = side.clone().cross(dir).normalize();
    const end = p.clone().addScaledVector(dir, len);
    const off = (a: number) =>
      side
        .clone()
        .multiplyScalar(Math.cos(a) * w)
        .addScaledVector(up, Math.sin(a) * w);
    const sides = n > 1 ? 6 : 3;
    for (let j = 0; j < sides; j++) {
      const a = off((j * Math.PI * 2) / sides),
        b = off(((j + 1) * Math.PI * 2) / sides);
      const v = p.clone().add(a),
        u = p.clone().add(b),
        v1 = end.clone().addScaledVector(a, 0.67),
        u1 = end.clone().addScaledVector(b, 0.67);
      for (const pt of [u, v, v1, u, v1, u1]) {
        wood.push(pt.x, pt.y, pt.z);
        const t = 0.66 + (0.34 * a.x) / w + r() * 0.16;
        col.push(0.232 * t, 0.188 * t, 0.138 * t);
      }
    }
    if (n > 0) {
      const forks = n === 1 ? 4 : 3;
      for (let j = 0; j < forks; j++) {
        const delta = new T.Vector3((r() - 0.5) * 1.48, (r() - 0.43) * 1.34, (r() - 0.5) * 1.54);
        const next = dir.clone().multiplyScalar(0.87).add(delta).normalize();
        next.y = Math.max(n > 2 ? 0.083 : -0.68, next.y);
        limb(end, next.normalize(), len * (0.58 + r() * 0.29), w * 0.61, n - 1, kind);
      }
    } else {
      const bloom = kind === 1;
      for (let j = 0; j < 32; j++) {
        const rad = 0.08 + len * 0.67,
          t = r(),
          u = r(),
          v = r();
        const x = end.x + rad * (t - 0.5) * 2,
          y = end.y + rad * (u - 0.55) * 1.47,
          z = end.z + rad * (v - 0.5) * 2;
        const a = 2 * Math.PI * r(),
          l = 0.038 + 0.074 * r() + Math.max(0, -z - 4) * 0.011;
        const dx = Math.cos(a) * l,
          dz = Math.sin(a) * l,
          dy = l * (r() - 0.27);
        const k = 0.36 + 0.52 * u + r() * 0.24;
        leaves.push(
          x,
          y,
          z,
          x + dx * 0.54 + dz * 0.28,
          y + dy * 0.62 + 0.02,
          z + dz * 0.54 - dx * 0.28,
          x + dx,
          y + dy,
          z + dz,
          x,
          y,
          z,
          x + dx * 0.54 - dz * 0.28,
          y + dy * 0.41 - 0.013,
          z + dz * 0.54 + dx * 0.28,
          x + dx,
          y + dy,
          z + dz,
        );
        const t0 = r();
        const rgb =
          bloom && t0 > 0.63
            ? [1, 0.855 + 0.12 * r(), 0.853 + 0.123 * r()]
            : [0.17 + 0.51 * t0, 0.42 + 0.43 * t0, 0.16 + 0.12 * r()];
        for (let m = 0; m < 6; m++) leafColor.push(...rgb.map((c) => c * k * (m < 3 ? 1.07 : 0.87)));
        if (bloom && j % 3 === 1) petals.push(x, y, z);
      }
    }
  }
  for (let i = 0; i < 38; i++) {
    const sign = i % 2 ? 1 : -1;
    const x = sign * (3.3 + r() * 10),
      z = -3 - r() * 40;
    limb(
      new T.Vector3(x, soil(x, z) - 0.13, z),
      new T.Vector3(-sign * 0.17, 0.98, 0.06),
      1.4 + 2.8 * r(),
      0.11 + 0.21 * r(),
      3,
      i % 3 ? 0 : 1,
    );
  }
  for (const [x, z, h, side] of [
    [-3.64, -0.57, 1.67, 0.19],
    [3.72, -2.36, 1.93, -0.25],
    [-4.32, -6.38, 1.37, 0.37],
    [3.21, 1.23, 1.42, -0.55],
  ]) {
    limb(
      new T.Vector3(x, soil(x, z) - 0.27, z),
      new T.Vector3(side, 1, 0.1).normalize(),
      h,
      0.168,
      4,
      x > 0 || z < -5 ? 1 : 0,
    );
  }
  // A lower branch keeps the blossom tips in view when the phone crops the banks.
  limb(new T.Vector3(3.19, 3.78, 0.79), new T.Vector3(-1, -0.46, -0.05).normalize(), 1.16, 0.069, 3, 1);
  limb(new T.Vector3(2.62, 2.54, 2.77), new T.Vector3(-1, -0.27, 0.08).normalize(), 0.96, 0.037, 2, 1);
  return {
    wood: new Float32Array(wood),
    col: new Float32Array(col),
    leaves: new Float32Array(leaves),
    leafColor: new Float32Array(leafColor),
    petals: new Float32Array(petals),
    loose: Float32Array.from({ length: 117 }, r),
  };
}
export function blossoms(scene: T.Scene, time: T.IUniform<number>, trees: ReturnType<typeof canopy>) {
  const { wood, col, leaves, leafColor, petals, loose } = trees;
  for (const [xyz, rgb] of [
    [wood, col],
    [leaves, leafColor],
  ]) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(xyz, 3));
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3));
    const mat = new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      uniforms: { time },
      vertexShader: `uniform float time;varying vec3 tint,P;
      void main(){
        P=position; tint=color;
        P.x+=sin(time*.86+position.z+position.y)*.021*min(1.,.33*position.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
      fragmentShader:
        gl +
        `
      varying vec3 tint,P;
      void main(){
        float d=length(P-cameraPosition);
        float patches=evFbm3(P*1.14);
        vec3 col=tint*(.69+.46*smoothstep(.3,.71,patches));
        col+=vec3(.17,.14,.066)*smoothstep(.49,.75,patches);
        col=mix(col,vec3(.859,.928,.837),haze(d,.051));
        gl_FragColor=vec4(col+grain()*.025,1.);
      }`,
    });
    scene.add(new T.Mesh(geo, mat));
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(petals, 3));
  const flowers = new T.ShaderMaterial({
    vertexShader: `varying float d;
    void main(){vec4 p=viewMatrix*vec4(position,1.);d=-p.z;gl_Position=projectionMatrix*p;gl_PointSize=clamp(48./d,1.,17.);}`,
    fragmentShader: `varying float d;
    void main(){
      vec2 q=gl_PointCoord-.5;
      float r=length(q);
      if(r>.41+.076*cos(5.*atan(q.y,q.x)+d*27.))discard;
      gl_FragColor=vec4(mix(vec3(1.,.68,.41),vec3(1.,.936,.922),smoothstep(.02,.175,r))*(1.-.16*smoothstep(3.,31.,d)),1.);
    }`,
  });
  scene.add(new T.Points(geo, flowers));
  const drift = new T.InstancedBufferGeometry();
  const petal = new T.CircleGeometry(1, 24);
  drift.setIndex(petal.index);
  drift.setAttribute('position', petal.getAttribute('position'));
  drift.setAttribute('seed', new T.InstancedBufferAttribute(loose, 3));
  drift.instanceCount = 39;
  const litter = new T.Mesh(
    drift,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { time },
      vertexShader: `
    attribute vec3 seed;uniform float time;varying float light;varying vec2 paper;
    void main(){
      float z=mod(seed.x*10.+time*(.35+seed.z*.15),10.)-4.2;
      float x=(seed.y-.5)*2.3+.25*sin(1.23*z+seed.x*2.);
      float a=seed.x*53.+time*.77;
      float k=.016+.021*seed.z;
      paper=position.xy;
      vec2 leaf=vec2(paper.x,paper.y*(1.+.31*paper.x));
      vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*(leaf*vec2(k,k*.59));
      vec3 pt=vec3(x+q.x,.002+.006*paper.y*paper.y+.003*paper.x*paper.x,z+q.y);
      light=.65*seed.z+.19*sin(a);
      gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);
    }`,
      fragmentShader: `varying float light;varying vec2 paper;
      void main(){
        vec3 color=mix(vec3(.862,.438,.477),vec3(1.,.934,.867),smoothstep(-.96,.67,paper.x));
        color+=.046*light-.128*paper.y*paper.y+.024*sin(19.*paper.y);
        gl_FragColor=vec4(color,1.);
      }`,
    }),
  );
  litter.frustumCulled = false;
  scene.add(litter);
}
