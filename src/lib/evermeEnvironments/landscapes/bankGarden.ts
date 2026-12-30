// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { youngLeaves } from './springLight';
import { rimeOnTwigs } from './rime';
import { random, terrainHeight, gl } from './common';

// Buds grow from the ends of the twigs, not random points in the air.
// A low spray of primroses keeps the same roots from thaw to midsummer.
export function bankGarden(
  scene: T.Scene,
  terrain: T.PlaneGeometry,
  year: T.IUniform<number>,
  time: T.IUniform<number>,
) {
  const r = random(842510);
  const snow = rimeOnTwigs(scene, year, time);
  const wood: number[] = [],
    shade: number[] = [],
    sites: number[] = [],
    seeds: number[] = [];
  function flower(p: T.Vector3, size: number, kind: number, age: number) {
    sites.push(p.x, p.y, p.z);
    seeds.push(size, kind, age);
  }
  function branch(p: T.Vector3, axis: T.Vector3, length: number, width: number, level: number) {
    const q = p.clone().addScaledVector(axis, length);
    snow.coat(p, q, axis, width, level);
    const a = new T.Vector3().crossVectors(axis, new T.Vector3(0.57, 0.17, 0.637)).normalize();
    const b = new T.Vector3().crossVectors(a, axis);
    const ring = (end: boolean, i: number) => {
      const t = (i * Math.PI) / 3;
      const w = width * (end ? 0.616 : 1.081);
      const point = (end ? q : p)
        .clone()
        .addScaledVector(a, w * Math.cos(t))
        .addScaledVector(b, w * Math.sin(t));
      wood.push(point.x, point.y, point.z);
      shade.push(0.46 + 0.391 * (a.y * Math.cos(t) + b.y * Math.sin(t)));
    };
    for (let i = 0; i < 6; i++) {
      ring(false, i);
      ring(false, i + 1);
      ring(true, i);
      ring(false, i + 1);
      ring(true, i + 1);
      ring(true, i);
    }
    if (level === 0) {
      for (let j = 0; j < 12; j++) {
        const t = r() * 6.283,
          dist = 0.14 * r();
        const end = q
          .clone()
          .addScaledVector(axis, (r() - 0.56) * 0.311)
          .addScaledVector(a, Math.cos(t) * dist)
          .addScaledVector(b, Math.sin(t) * dist);
        flower(end, 0.044 + r() * 0.062, r() < 0.71 ? 0.12 : 0.32, r());
      }
      return;
    }
    for (let i = 0; i < 3; i++) {
      const angle = (i + 0.731 * r()) * 2.094;
      const dir = axis
        .clone()
        .multiplyScalar(0.95 + 0.845 * r())
        .addScaledVector(a, Math.cos(angle))
        .addScaledVector(b, Math.sin(angle));
      dir.y = Math.max(level > 2 ? 0.14 : -0.65, dir.y);
      branch(q, dir.normalize(), length * (0.537 + 0.313 * r()), width * 0.613, level - 1);
    }
  }
  for (const [x, z, h, yaw] of [
    [-5.51, -1.48, 1.98, 0.39],
    [6.204, -3.471, 1.824, -0.357],
    [9.942, -9.59, 1.756, -0.126],
    [-7.821, -13.46, 2.62, 0.04],
    [6.536, 3.16, 1.912, -0.514],
  ]) {
    branch(
      new T.Vector3(x, terrainHeight(terrain, x, z) - 0.116, z),
      new T.Vector3(yaw, 1, 0.044).normalize(),
      h,
      0.116,
      5,
    );
  }
  // These are real twig tips. Some petals detach into the warm air once
  // the ice has gone. Only the flowers growing on the trees shed petals.
  const tips = sites.length / 3;
  const branches = new T.BufferGeometry();
  branches.setAttribute('position', new T.Float32BufferAttribute(wood, 3));
  branches.setAttribute('shade', new T.Float32BufferAttribute(shade, 1));
  scene.add(
    new T.Mesh(
      branches,
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: { year, time },
        vertexShader: `attribute float shade;varying float lum;varying vec3 world;
   void main(){world=position;lum=shade;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:
          gl +
          `uniform float year;varying float lum;varying vec3 world;
   void main(){
     float d=length(world-cameraPosition);
     float pattern=evNoise3(world*vec3(22.,1.82,23.));
     float light=smoothstep(.11,.461,year);
     vec3 base=mix(vec3(.118,.157,.216),vec3(.31,.206,.159),light)*(.192+.49*lum+.42*pattern);
     float ice=smoothstep(.451,.872,lum+.341*pattern-.891*year);
     base=mix(base,vec3(.59,.693,.811),ice*.763);
     base=mix(base,vec3(.684,.819,.799),light*.52*haze(d,.077));
     gl_FragColor=vec4(base,1.);
   }`,
      }),
    ),
  );
  for (let j = 0; j < 3254; j++) {
    const z = 3.7 - 14.71 * r();
    const x = (3.51 + r() ** 1.79 * 8.694) * (r() < 0.796 ? 1 : -1);
    const h = terrainHeight(terrain, x, z);
    if (h < 0.031) continue;
    const near = x > 0 && z > -4;
    flower(new T.Vector3(x, h - 0.009, z), (0.014 + 0.031 * r()) * (near ? 1 : 1.22), r() < 0.49 ? 0.712 : 0.884, r());
  }
  const blooms = wildflowers(sites, seeds, time, year);
  const spring = new T.Group();
  spring.add(blooms);
  youngLeaves(spring, sites, tips, year, time);
  const falling = new T.InstancedBufferGeometry();
  const sheet = new T.PlaneGeometry(1, 1, 5, 4);
  falling.setIndex(sheet.index);
  falling.setAttribute('position', sheet.getAttribute('position'));
  const buds = new Float32Array(104 * 4);
  for (let i = 0; i < buds.length; i += 4) {
    const j = Math.floor(r() * tips) * 3;
    buds.set([sites[j], sites[j + 1], sites[j + 2], r()], i);
  }
  falling.setAttribute('bud', new T.InstancedBufferAttribute(buds, 4));
  const loose = new T.Mesh(
    falling,
    new T.ShaderMaterial({
      uniforms: { time, year },
      side: T.DoubleSide,
      vertexShader: `uniform float time,year;attribute vec4 bud;
      centroid varying vec2 local;
      centroid varying float light;
      void main(){
        float seed=bud.w;
        float age=fract(seed*31.142+time*(.054+.033*seed));
        float down=smoothstep(.034,.934,age);
        float arc=6.28319*(age+seed*.937);
        float flutter=age*34.74+5.633*seed;
        float along=1.-smoothstep(.78,.977,age);
        vec3 p=bud.xyz;
        p.x+=down*(bud.x>0.?-4.568:3.481)+.484*age*sin(2.17*arc);
        p.z+=age*(.976+2.424*seed+.823*cos(arc));
        p.y=mix(bud.y,.014,down)+.192*age*along*cos(1.72*arc);
        float size=(.047+.064*seed)*smoothstep(.731,.974,year)*smoothstep(.007,.118,age);
        size*=smoothstep(.296,1.302,distance(cameraPosition,p))*(1.-smoothstep(.864,1.,age));
        local=position.xy*2.;
        float spin=along*flutter*.547;
        vec3 line=vec3(cos(arc),0.,sin(arc));
        vec3 arm=vec3(-sin(arc)*cos(spin),sin(spin),cos(arc)*cos(spin));
        p+=size*(position.x*line+position.y*arm+.19*local.y*local.y*cross(line,arm));
        light=.516+.396*abs(cos(spin))+.083*sin(flutter);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `centroid varying vec2 local;centroid varying float light;
      void main(){
        float w=local.y*(1.583-.39*local.x);
        if(length(vec2(local.x,w))>1.-.187*exp(-57.*w*w)*step(.7,local.x))discard;
        vec3 tone=mix(vec3(1.,.537,.528),vec3(1.,.951,.851),smoothstep(-1.,.527,local.x));
        gl_FragColor=vec4(tone*light+.171,1.);
      }`,
    }),
  );
  loose.frustumCulled = false;
  spring.add(loose);
  scene.add(spring);
  return { blooms: spring, snow: snow.finish() };
}

// Both sides of the stream use the same six-petal flowers and wind phase.
export function wildflowers(
  sites: ArrayLike<number>,
  seeds: ArrayLike<number>,
  time: T.IUniform<number>,
  year: T.IUniform<number> = { value: 1 },
) {
  const flowers = new T.InstancedBufferGeometry();
  // Six lobes and a narrow stalk share a root. Open the corolla last.
  const v: number[] = [];
  for (let j = 0; j < 6; j++) {
    const a = (j * Math.PI) / 3;
    const p = (u: number, t: number) =>
      v.push(Math.sin(a) * u + Math.cos(a) * t, Math.cos(a) * u - Math.sin(a) * t, u * 0.351);
    p(0, 0);
    p(0.592, -0.282);
    p(0.977, -0.126);
    p(0, 0);
    p(0.977, -0.126);
    p(0.992, 0.146);
    p(0, 0);
    p(0.992, 0.146);
    p(0.598, 0.278);
  }
  v.push(-0.062, 0, -1, 0.062, 0, -1, -0.034, 0, -2, 0.062, 0, -1, 0.034, 0, -2, -0.034, 0, -2);
  flowers.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  flowers.setAttribute(
    'root',
    new T.InstancedBufferAttribute(sites instanceof Float32Array ? sites : new Float32Array(sites), 3),
  );
  flowers.setAttribute(
    'trait',
    new T.InstancedBufferAttribute(seeds instanceof Float32Array ? seeds : new Float32Array(seeds), 3),
  );
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { year, time },
    vertexShader: `uniform float year,time;attribute vec3 root,trait;varying vec3 color0;varying vec2 petal;
    void main(){
      float shrub=step(trait.y,.48);
      petal=position.z<-.5?vec2(2.):position.xy;
      float bud=smoothstep(.567,.956,year+.136*(trait.z-.46)+.034*root.y);
      float sprout=smoothstep(.481,.822,year+.146*trait.z);
      float stalk=step(position.z,-.41);
      float length0=mix(.14+.273*trait.z,.0,shrub)*sprout;
      float top=stalk>.5?2.+position.z:1.;
      vec3 p=root;
      float twist=sin(time*1.72+root.x*3.87+root.z*.86);
      p.y+=length0*top;
      p.x+=.168*twist*top*length0+.029*sin(time+root.z)*shrub;
      float yaw=6.2831*trait.z+.187*twist;
      vec3 normal=normalize(vec3(.85*cos(yaw),.572+.172*shrub,.91*sin(yaw)));
      vec3 right=normalize(cross(normal,vec3(.0,1.,.0)));
      vec3 up=cross(right,normal);
      if(stalk>.5)p.xz+=normalize((cameraPosition-p).zx*vec2(1.,-1.))*trait.x*position.x*sprout*(1.-shrub)*1.463;
      else p+=trait.x*bud*(position.x*right+position.y*up+position.z*normal);
      vec3 tree=mix(vec3(.893,.487,.495),vec3(1.,.971,.908),.61*trait.z+.39*sin(root.y*3.76));
      tree=mix(tree,vec3(.518,.682,.269),step(.251,trait.y));
      vec3 daisy=mix(vec3(1.,.769,.217),vec3(1.,.981,.798),step(.745,trait.y));
      color0=stalk>.5?vec3(.197,.394,.116):mix(daisy,tree,shrub)*(.632+.213*normal.y+.31*trait.z);
      color0=mix(color0,vec3(.722,.869,.808),smoothstep(7.,35.,distance(p,cameraPosition)));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader: `varying vec3 color0;varying vec2 petal;void main(){float r=length(petal);vec3 color=color0;if(r<1.4){color*=.856+.263*r;color=mix(vec3(1.,.537,.054),color,smoothstep(.123,.368,r));}gl_FragColor=vec4(color,1.);}`,
  });
  const blooms = new T.Mesh(flowers, mat);
  blooms.frustumCulled = false;
  return blooms;
}
