// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

// Backlit gouache. All the pigment layers use the same moving shaft of
// sunlight, from the little strokes on the path to the most distant trunks.
export const paint = `
 uniform float time,wind;
 float random2(vec2 p){
   vec3 a=fract(p.xyx*vec3(.1334,.1191,.1871)); a+=dot(a,a.zxy+19.737);
   return fract((a.y+a.z)*a.x);
 }
 float fleck(vec2 p){
   vec2 k=floor(p),u=fract(p);u=u*u*(3.-2.*u);
   return mix(mix(random2(k),random2(k+vec2(1.,0.)),u.x),mix(random2(k+vec2(0.,1.)),random2(k+1.),u.x),u.y);
 }
 float paper(vec2 p){
   return .562*fleck(p)+.276*fleck(p*2.15+9.31)+.162*fleck(p*5.87-4.13);
 }
 float gap(vec3 p){
    vec2 q=p.xz+vec2(-1.34,.56)*p.y;
    q+=.093*sin(.517*time+.66*q.y)+wind*.16;
    return .13+.87*smoothstep(.377,.619,paper(q*.673+3.53));
 }
 vec3 air(vec3 p,vec3 hue) {
    vec3 v=p-cameraPosition;
    float d=length(v);
    float fade=1.-exp(-.058*max(0.,d-2.67));
    float sun=exp(-length(normalize(v).xy-vec2(.211,.291))*2.571);
    vec3 mist=mix(vec3(.037,.151,.197),vec3(.347,.646,.574),smoothstep(4.,38.,d));
    mist=mix(mist,vec3(1.433,1.223,.573),sun*.819);
    vec3 rgb=mix(hue,mist,fade*fade*(1.55-.55*fade));
    return rgb*(.94+.092*random2(31.*p.xy+43.*p.z));
 }
`;

export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
export interface Light {
  time: { value: number };
  wind: { value: number };
}
export function canopy(scene: T.Scene, light: Light) {
  const r = random(5081);
  const sky = new T.Mesh(
    new T.SphereGeometry(102, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { ...light },
      vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);}`,
      fragmentShader:
        paint +
        `varying vec3 ray;void main(){
     vec3 d=normalize(ray);
     float flare=length(d.xy-vec2(.211,.291));
     float cotton=paper(d.xy*vec2(6.,17.)+.013*time);
     vec3 hue=mix(vec3(.113,.324,.439),vec3(.543,.849,.677),smoothstep(-.067,.316,d.y));
     hue=mix(hue,vec3(.22,.542,.647),smoothstep(.211,.732,d.y));
     hue+=vec3(1.02,.838,.359)*(exp(-flare*6.37)*1.483+.361*cotton+3.413*exp(-34.*flare));
     gl_FragColor=vec4(hue,1.);
   }`,
    }),
  );
  sky.renderOrder = -11;
  scene.add(sky);
  const bark: number[] = [],
    texture: number[] = [],
    indices: number[] = [];
  const leaves: number[] = [],
    angles: number[] = [];
  function crown(x: number, y: number, z: number, radius: number, total: number) {
    for (let i = 0; i < total; i++) {
      const theta = r() * 6.283,
        dist = Math.sqrt(r()) * radius;
      const a = x + dist * Math.cos(theta),
        b = z + dist * Math.sin(theta);
      const h = Math.max(3.88, y + 0.681 * radius * (r() - 0.386) - 0.261 * dist);
      leaves.push(a, h, b);
      angles.push(r() * 6.281, (0.064 + 0.122 * r()) * Math.max(0.681, radius), r() * 0.823 + 0.162);
    }
  }
  // Rings around a succession of tapered, twisted axes. The irregular
  // buttresses and forked crowns are part of the same tree mesh.
  function shoot(base: T.Vector3, axis: T.Vector3, w: number, h: number, level: number) {
    const count = level === 2 ? 12 : level === 1 ? 6 : 4,
      sides = level === 2 ? 10 : 5;
    const u = new T.Vector3().crossVectors(axis, new T.Vector3(0, 0, 1)).normalize();
    const v = new T.Vector3().crossVectors(axis, u).normalize();
    const point = new T.Vector3(),
      center = new T.Vector3(),
      seed = r() * 80;
    let lastRing = 0;
    for (let i = 0; i <= count; i++) {
      const ring = bark.length / 3;
      const rise = i / count;
      center.copy(base).addScaledVector(axis, rise * h);
      center.x += 0.058 * h * rise * Math.sin(rise * 5.824 + seed);
      center.z += 0.041 * h * rise * Math.sin(rise * 3.692 + 4 * seed);
      const root = level === 2 ? Math.exp(-rise * 22) : 0;
      for (let j = 0; j <= sides; j++) {
        const a = (j * 2 * Math.PI) / sides;
        const k =
          w *
          (1 -
            0.817 * rise +
            0.058 * Math.sin(a * 3 + seed + rise * 4.2) +
            root * (0.87 + 0.593 * Math.cos(a * 5 + seed)));
        point
          .copy(center)
          .addScaledVector(u, k * Math.cos(a))
          .addScaledVector(v, k * Math.sin(a));
        const n = bark.length / 3;
        bark.push(point.x, point.y, point.z);
        texture.push(w * a, rise * h, seed);
        if (i && j) indices.push(lastRing + j - 1, lastRing + j, n, lastRing + j - 1, n, n - 1);
      }
      lastRing = ring;
      if (level === 2 && i >= 4 && i <= 10 && i % 2 === 0) {
        const a = i * 1.831 + seed;
        const dir = new T.Vector3(Math.cos(a), 0.28 + r() * 0.41, Math.sin(a)).normalize();
        shoot(center, dir, w * (0.157 + 0.146 * r()), h * (0.189 + 0.223 * r()), 1);
      }
      if (level === 1 && i === 4) {
        const dir = new T.Vector3(
          axis.x + 1.42 * (r() - 0.5),
          0.26 + r() * 0.46,
          axis.z + 0.81 * (r() - 0.5),
        ).normalize();
        shoot(center, dir, w * 0.447, h * 0.763, 0);
      }
    }
    if (level < 2) crown(center.x, center.y, center.z, 1.041 + h * 0.163, level === 0 ? 47 : 78);
  }
  for (let k = 0; k < 6; k++) {
    const n = 8 + k * 2;
    for (let i = 0; i < n; i++) {
      const z = 11.4 - ((i + 0.8 * r()) / n) * (35 + 3.27 * k);
      const x = (i % 2 ? -1 : 1) * (3.512 + k * 2.464 + 1.774 * r() + 0.264 * Math.sin(z * 0.614));
      const height = 9.646 + r() * 5.42 + 0.273 * k;
      const w = 0.118 + r() ** 2 * 0.53;
      shoot(
        new T.Vector3(x, -0.672, z),
        new T.Vector3(-0.033 * Math.sign(x) + 0.138 * (r() - 0.5), 1, 0.09 * (r() - 0.5)).normalize(),
        w,
        height,
        2,
      );
    }
  }
  for (let j = 0; j < 33; j++) {
    const x = (r() - 0.5) * 34,
      z = -13.7 - r() * 29;
    shoot(
      new T.Vector3(x, -0.718, z),
      new T.Vector3(0.096 * (r() - 0.5), 1, 0.081 * (r() - 0.5)).normalize(),
      0.246 + r() * 0.442,
      8.23 + r() * 6.57,
      2,
    );
  }
  for (const [x, z, s] of [
    [-3.514, 6.52, 0.583],
    [4.601, 4.832, 0.771],
    [-5.36, 0.17, 0.861],
    [3.83, -2.28, 0.623],
  ]) {
    shoot(new T.Vector3(x, -0.394, z), new T.Vector3(-Math.sign(x) * 0.114, 1, 0.038).normalize(), s, 9.841, 2);
  }
  const wood = new T.BufferGeometry();
  wood.setAttribute('position', new T.Float32BufferAttribute(bark, 3));
  wood.setAttribute('grain', new T.Float32BufferAttribute(texture, 3));
  wood.setIndex(indices);
  wood.computeVertexNormals();
  scene.add(
    new T.Mesh(
      wood,
      new T.ShaderMaterial({
        uniforms: { ...light },
        side: T.DoubleSide,
        vertexShader: `attribute vec3 grain;varying vec3 a,p,n;
  void main(){p=position;n=normal;a=grain;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
        fragmentShader:
          paint +
          `varying vec3 a,p,n;
   void main(){
     float grooves=paper(a.xy*vec2(11.21,.892)+a.z+.31*sin(p.y*1.49+a.x*7.452));
     float rind=smoothstep(.183,.692,grooves);
     float moss=smoothstep(.41,.72,paper(p.xy*2.35+a.z+.8*p.z)+.461*exp(-.711*p.y));
     vec3 trunk=mix(vec3(.009,.018,.035),vec3(.131,.068,.028),rind);
     trunk=mix(trunk,vec3(.057,.137,.071),moss);
     vec3 N=normalize(n);
     float diffuse=max(.0,dot(N,normalize(vec3(.88,.43,-.84))));
     vec3 green=mix(vec3(.247,.139,.054),vec3(.206,.411,.098),moss);
     vec3 c=trunk*(.337+.383*rind)+green*diffuse*gap(p)*(.53+.617*rind);
     gl_FragColor=vec4(air(p,c),1.);
   }`,
      }),
    ),
  );
  const atlas = new T.InstancedBufferGeometry();
  atlas.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [0, 0, 0, 0.31, 0.136, 0.012, 0.673, 0.117, 0.071, 1, 0.035, 0.027, 0.684, -0.121, 0.059, 0.322, -0.146, 0.052],
      3,
    ),
  );
  atlas.setIndex([0, 1, 5, 5, 1, 2, 2, 4, 5, 2, 3, 4]);
  atlas.setAttribute('root', new T.InstancedBufferAttribute(new Float32Array(leaves), 3));
  atlas.setAttribute('form', new T.InstancedBufferAttribute(new Float32Array(angles), 3));
  const bower = new T.Mesh(
    atlas,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...light },
      vertexShader:
        paint +
        `attribute vec3 root,form;varying vec3 color;
     void main(){
       float a=form.x,t=time*.846+root.x*.543+.472*root.z;
       vec2 h=mat2(cos(a),sin(a),-sin(a),cos(a))*vec2(position.x,.4*position.y)*form.y;
       vec3 p=root+vec3(h.x,(position.y+.121*sin(t)*position.x-.29*position.x+.115*position.z)*form.y,h.y);
       p.x+=sin(t)*.187+.37*wind;
       float sun=.5+.5*sin(root.z*2.17+root.x*1.773+sin(root.y*3.35));
       float rim=smoothstep(.491,.887,form.z*.637+.177*position.x+.384*sun);
       color=mix(vec3(.008,.047,.04),vec3(.125,.311,.073),form.z*.341+sun*.452);
       color=mix(color,vec3(.593,.717,.082),rim*rim*.84);
       float d=length(p-cameraPosition);
       color=mix(color,vec3(.579,.736,.463),smoothstep(4.,36.,d)*.884);
       gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
     }`,
      fragmentShader: `varying vec3 color;void main(){gl_FragColor=vec4(color,1.);}`,
    }),
  );
  bower.frustumCulled = false;
  scene.add(bower);
}
