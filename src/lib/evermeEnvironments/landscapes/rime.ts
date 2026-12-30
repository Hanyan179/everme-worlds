// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { gl, random, terrainHeight } from './common';

// The branches, frozen margin and first grass share a ground mesh. Even
// the smallest overhangs cast their own moving image in the lake.
export function snowDrifts(
  scene: T.Scene,
  ground: T.PlaneGeometry,
  year: T.IUniform<number>,
  time: T.IUniform<number>,
) {
  const r = random(251638),
    vv: number[] = [],
    att: number[] = [],
    ii: number[] = [];
  const depth = (x: number, z: number) => terrainHeight(ground, x, z);
  function add(x: number, y: number, z: number, h: number, u: number, v: number) {
    vv.push(x, y, z);
    att.push(h, u, v);
  }
  function mound(x: number, y: number, z: number, width: number, h: number, d: number, seed: number) {
    const start = vv.length / 3;
    const slope = (r() - 0.5) * 0.36;
    const count = 11;
    for (let j = 0; j < 6; j++) {
      const a = (Math.PI * 0.5 * j) / 5,
        top = Math.sin(a);
      for (let i = 0; i < count; i++) {
        const t = (i / count) * Math.PI * 2;
        const radius = Math.pow(Math.cos(a), 0.681) * (0.95 + 0.087 * Math.cos(3 * t + seed * 6) + 0.057 * r());
        const thick = 0.827 + 0.109 * Math.sin(t * 3 - seed * 4) + 0.079 * r();
        const dx = Math.sin(t) * radius,
          dz = Math.cos(t) * radius;
        add(x + dx * width, y + h * (thick * top - 0.154 + dz * slope), z + dz * d, h, top, seed);
        if (j) {
          const now = start + j * count + i,
            next = start + j * count + ((i + 1) % count);
          ii.push(now - count, next - count, now, now, next - count, next);
        }
      }
    }
  }
  function tuft(x: number, y: number, z: number, shade: number) {
    const size = (0.13 + r() * 0.293) * shade;
    for (let j = 0; j < 13; j++) {
      const angle = j * 2.4 + r() * 0.421,
        h = size * (0.43 + r() * 0.574);
      const spread = r() * 0.15,
        arc = (r() - 0.43) * h;
      const c = Math.cos(angle),
        s = Math.sin(angle);
      const idx = vv.length / 3;
      const plume = r() > 0.674;
      for (let i = 0; i <= 6; i++) {
        const t = i / 6,
          lean = arc * t * t + spread;
        const width = 0.00296 + 0.0035 * (1 - t) + (plume && t > 0.71 ? 0.009 : 0);
        for (const sign of [-1, 1]) {
          add(
            x + s * lean + width * sign + 0.041 * t * t,
            y - 0.043 + h * t,
            z + c * lean + width * sign * s,
            -t,
            plume ? 1 : 0.25,
            sign,
          );
        }
        if (i > 0) {
          const v = idx + i * 2;
          ii.push(v - 2, v - 1, v, v, v - 1, v + 1);
        }
      }
    }
  }
  // A drift can jut out over deep water. Restrict it to winter, so a
  // thaw opens the old patch of primroses on the right.
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 128; i++) {
      const z = 3.65 - r() * 26.2;
      let edge = 0.91;
      while (edge < 14 && depth(edge * sign, z) < 0.036) edge += 0.17;
      if (edge >= 14) continue;
      const bend = 0.21 + 0.64 * Math.pow(0.5 + 0.5 * Math.sin(0.96 * z + 0.6 * sign), 2);
      const x = sign * (edge + 0.26 * r() - 0.46 * bend),
        y = Math.max(0, depth(x, z));
      const w = 0.176 + r() * 0.583 * bend;
      mound(x, y, z, w, w * (0.216 + 0.458 * r()), w * (0.731 + 1.43 * r()), r());
      if (i % 3 === 0) tuft(x + sign * w * 0.4, y + w * 0.173, z, 0.751 + 0.572 * r());
    }
  }
  for (const [x, z, w] of [
    [-2.933, 2.668, 1.55],
    [-3.62, 1.63, 1.396],
    [3.83, 1.474, 1.17],
    [-3.76, -3.94, 1.28],
    [3.801, -7.63, 1.49],
  ]) {
    for (let j = 0; j < 19; j++) {
      const dx = (r() - 0.5) * w * 1.39,
        dz = (r() - 0.5) * w * 0.917;
      const height = (0.244 + r() * 0.181) * w;
      const size = w * (0.141 + 0.51 * r());
      const y = depth(x + dx, z + dz);
      mound(
        x + dx,
        Math.max(-0.011, y - 0.032),
        z + dz,
        size,
        height * (1 - (0.76 * Math.abs(dx)) / w),
        0.634 * size,
        r(),
      );
      if (j % 3 === 0) tuft(x + dx, Math.max(0.051, y) + height * 0.341, z + dz, 1.261);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(vv, 3));
  geo.setAttribute('trace', new T.Float32BufferAttribute(att, 3));
  geo.setIndex(ii);
  geo.computeVertexNormals();
  const drifts = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      uniforms: { time, year },
      side: T.DoubleSide,
      vertexShader: `
      uniform float time,year;
      attribute vec3 trace;varying vec3 P,info,N;
      void main(){
        P=position;N=normal;info=trace;
        if(trace.x<=0.)P.x+=.028*sin(P.x*.7+time*.96+P.z*3.1)*trace.x*trace.x;
        P.y-=1.65*smoothstep(.073,.611,year+.029*sin(P.z*2.+P.x*.6));
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
      fragmentShader:
        gl +
        `
      varying vec3 P,info,N;uniform float year;
      void main(){
        if(P.y<-.002)discard;
        float mist=evNoise3(P*13.);
        float frost=evNoise2(P.xz*129.);
        float sun=bell((year-.329)*7.51);
        float shade=smoothstep(.173,.88,.313+.426*normalize(N).y+.225*mist-.269*N.x);
        vec3 base=mix(vec3(.088,.186,.338),vec3(.668,.843,.981),shade);
        base+=.026*(frost-.5)+.076*max(0.,info.y)*(.27+frost);
        float foot=smoothstep(.0,.098,P.y)*.371+smoothstep(.06,.58,info.y)*.63;
        base*=.492+.481*foot;
        if(info.x<=.0){
          float blade=info.y*smoothstep(.53,.86,-info.x);
          base=mix(vec3(.172,.183,.251),vec3(.687,.77,.942),blade);
          base+=.233*step(.781,mist)+.073*info.z;
        }
        base+=sun*vec3(.537,.264,.09)*(.49+.32*shade);
        gl_FragColor=vec4(mix(base,vec3(.135,.212,.387),haze(distance(P,cameraPosition),.039))+.018*grain(),1.);
      }`,
    }),
  );
  scene.add(drifts);
  return drifts;
}

// Rime builds on the upper surfaces and tips of existing branches. Snow
// releases before the buds open; the shape of the tree never changes.
export function rimeOnTwigs(scene: T.Scene, year: T.IUniform<number>, time: T.IUniform<number>) {
  const r = random(11481),
    xyz: number[] = [],
    detail: number[] = [];
  const viewport = { value: new T.Vector4() };
  const mat = new T.ShaderMaterial({
    uniforms: { year, time, viewport },
    depthWrite: true,
    vertexShader: `
      uniform float time,year;uniform vec4 viewport;
      attribute vec3 trait;varying float fleck,shade,sun;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        fleck=trait.z;
        float frost=1.-smoothstep(.109,.519,year+.149*(trait.z-.437));
        sun=exp(-pow(abs((year-.297)*6.4),2.));
        shade=trait.y;
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(frost*trait.x*viewport.w*projectionMatrix[1][1]/max(.021,-p.z),.001,27.);
        if(frost<.069)gl_Position=vec4(5.,5.,5.,1.);
      }`,
    fragmentShader: `
      varying float shade,fleck,sun;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        if(dot(d,d)>.65+.133*cos(d.x*9.+fleck*21.))discard;
        float lum=.224+.626*shade+.214*fleck-.281*d.y;
        vec3 color=mix(vec3(.132,.257,.417),vec3(.78,.906,1.),lum*.719);
        color+=vec3(.671,.264,.149)*sun*lum;
        gl_FragColor=vec4(color,1.);
      }`,
  });
  const geo = new T.BufferGeometry();
  const points = new T.Points(geo, mat);
  points.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport.value);
  };
  scene.add(points);
  return {
    coat(p: T.Vector3, q: T.Vector3, axis: T.Vector3, width: number, level: number) {
      if (level > 3 && axis.y > 0.61) return;
      const size = level > 1 ? 0.041 : 0.031;
      const count = level < 1 ? 12 : 17;
      const snow = 0.172 + r() * 0.721;
      const side = new T.Vector3(axis.z, 0, -axis.x).normalize();
      for (let i = 0; i < count; i++) {
        const t = (i + r()) / count;
        const f = p.clone().lerp(q, t);
        const end = level === 0 && t > 0.671;
        const thickness = width * (1 - 0.49 * t) + size * (0.41 + r() * 0.91);
        f.y += thickness * (end ? 1.41 : 0.81);
        f.addScaledVector(side, (r() - 0.5) * thickness * 1.49);
        xyz.push(f.x, f.y, f.z);
        detail.push(size * (0.38 + 0.76 * r()) * (end ? 1.633 : 1.0), snow, r());
      }
    },
    finish() {
      geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
      geo.setAttribute('trait', new T.Float32BufferAttribute(detail, 3));
      return points;
    },
  };
}
