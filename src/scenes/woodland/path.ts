// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { paint, random, type Light } from './canopy';

const trail = (z: number) =>
  0.335 * Math.sin(z * 0.499) + Math.min(0.825, Math.max(0, -z * 0.12)) * 1.47 * Math.sin(0.321 * z);
function bank(x: number, z: number) {
  const dist = Math.max(0, Math.abs(x - trail(z)) - 0.767);
  return (
    Math.min(0.21 * dist, 1.32) *
      (0.83 + 0.284 * Math.cos(0.83 * z + 0.27 * x) + 0.281 * Math.cos(x * 1.59 - z * 0.093)) -
    0.064 +
    0.036 * Math.sin(x * 2.54 - z * 0.743) +
    Math.max(0, -z - 1) * 0.079
  );
}

export function trailSide(scene: T.Scene, light: Light) {
  const r = random(6068);
  const soil = new T.PlaneGeometry(53, 52, 124, 171);
  soil.rotateX(-Math.PI / 2);
  soil.translate(0, 0, -12);
  const coords = soil.getAttribute('position');
  for (let i = 0; i < coords.count; i++) {
    const x = coords.getX(i),
      z = coords.getZ(i);
    coords.setY(i, bank(x, z));
  }
  soil.computeVertexNormals();
  const moss = new T.ShaderMaterial({
    uniforms: { ...light },
    vertexShader: `varying vec3 p;void main(){
      p=position;
      #ifdef USE_INSTANCING
       p=(instanceMatrix*vec4(p,1.)).xyz;
      #endif
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
    fragmentShader:
      paint +
      `varying vec3 p;
    void main(){
     vec3 n=normalize(cross(dFdx(p),dFdy(p)));
     float z=p.z;
     float x=p.x-.335*sin(z*.499)-min(.825,max(0.,-z*.12))*1.47*sin(.321*z);
     float noise=paper(p.xz*1.843+p.y);
     float path=1.-smoothstep(.64,1.24,abs(x)+.38*(noise-.5));
     float top=smoothstep(.12,.963,n.y);
     float glint=gap(p)*(.37+.93*noise)*top;
     float floorLight=exp(-.104*abs(x));
     float dust=paper(p.xz*37.);
     vec3 leaf=mix(vec3(.012,.042,.053),vec3(.118,.279,.067),noise*top);
     vec3 dry=mix(vec3(.12,.106,.089),vec3(.292,.247,.174),dust);
     vec3 hue=mix(leaf,dry,path)*(.722+.26*dust);
     hue=mix(vec3(.026,.047,.061),hue,.344+.656*top);
     vec3 col=hue*(.421+glint*vec3(2.36,2.217,1.044))*floorLight;
     gl_FragColor=vec4(air(p,col),1.);
    }`,
  });
  scene.add(new T.Mesh(soil, moss));
  const stone = new T.InstancedMesh(new T.DodecahedronGeometry(1, 1), moss, 271);
  const o = new T.Object3D();
  for (let j = 0; j < stone.count; j++) {
    const step = j < 25;
    const z = step ? 2.7 - 0.83 * j : 9.241 - r() * 30;
    const x = trail(z) + (step ? (r() - 0.5) * 0.5 : (j % 2 ? -1 : 1) * (1.357 + 11.67 * r()));
    const k = 0.123 + r() ** 2 * 0.723;
    o.position.set(x, bank(x, z) - 0.136, z);
    if (step) o.scale.set(0.713 + 0.231 * r(), 0.164, 0.339 + 0.216 * r());
    else o.scale.set(k * 1.15, k * (0.28 + r() * 0.371), k * 0.933);
    o.rotation.set(
      step ? 0.032 : 0.42 * r(),
      step ? 0.238 * Math.sin(j * 2.717) : r() * 6.283,
      step ? 0.016 : 0.34 * r(),
    );
    o.updateMatrix();
    stone.setMatrixAt(j, o.matrix);
  }
  scene.add(stone);
  const stalks: number[] = [],
    traits: number[] = [];
  for (let i = 0; i < 4249; i++) {
    const z = 10 - r() * 26,
      x = trail(z) + (i % 2 ? -1 : 1) * (0.876 + Math.pow(r(), 1.293) * 9.233),
      y = bank(x, z);
    const scale = (0.104 + r() ** 1.73 * 0.51) * (0.624 + 0.316 * Math.cos(0.941 * x - 0.473 * z));
    const pale = r();
    for (let j = 0; j < 9; j++) {
      const t = j * 0.686 + r() * 0.7;
      stalks.push(x + 0.106 * r(), y - 0.031, z + 0.106 * r());
      traits.push(t, scale * (0.63 + 0.784 * r()), pale + r() * 0.071);
    }
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [0, 0, 0, 0.379, 0.078, 0, 0.74, 0.066, 0, 1, 0, 0, 0.68, -0.081, 0, 0.362, -0.079, 0],
      3,
    ),
  );
  geometry.setIndex([0, 1, 5, 1, 2, 5, 5, 2, 4, 2, 3, 4]);
  geometry.setAttribute('root', new T.InstancedBufferAttribute(new Float32Array(stalks), 3));
  geometry.setAttribute('form', new T.InstancedBufferAttribute(new Float32Array(traits), 3));
  const grass = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...light },
      vertexShader: `uniform float time,wind;attribute vec3 root,form;varying vec3 color;
   void main(){
    float u=position.x,a=form.x;
    float y=1.86*u-1.183*u*u+.193*u*cos(5.12*a);
    float spread=.62+.29*cos(a*4.732);
    vec2 v=mat2(cos(a),-sin(a),sin(a),cos(a))*vec2(spread*u,position.y);
    float wave=sin(time*1.473+root.x*2.173+root.z*.834);
    vec3 p=root+form.y*vec3(v.x+u*u*(.184*wave+.39*wind),y+position.y*.31,v.y);
    float cover=.5+.36*sin(root.x*1.849+sin(root.z*1.332)+root.z*2.214)+.13*cos(a*13.37);
    float edge=pow(.3+.68*u,2.);
    vec3 teal=mix(vec3(.009,.055,.073),vec3(.119,.341,.077),form.z*.428+.572*cover);
    vec3 hue=mix(teal,vec3(.441,.696,.082),edge*smoothstep(.48,.96,cover));
    if(form.z>.957)hue=mix(teal,vec3(.412,.493,.946),smoothstep(.41,.96,u));
    if(form.z>1.018)hue=mix(teal,vec3(1.37,.453,.083),smoothstep(.42,.91,u));
    color=hue*(.34+.718*cover)*(.37+1.07*edge);
    color=mix(color,vec3(.377,.637,.484),smoothstep(4.,34.,length(cameraPosition-p)));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
      fragmentShader: `varying vec3 color;void main(){gl_FragColor=vec4(color,1.);}`,
    }),
  );
  grass.frustumCulled = false;
  scene.add(grass);

  // Oblique planes of sunlight meet the ground at different distances.
  // Turning towards the light uncovers suspended dust inside each plane.
  const rays = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1, 1, 1),
    new T.ShaderMaterial({
      uniforms: { ...light },
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader: `varying vec2 q;varying vec3 p;void main(){
     q=uv;p=(instanceMatrix*vec4(position,1.)).xyz;
     gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
      fragmentShader:
        paint +
        `varying vec2 q;varying vec3 p;
    void main(){
     float band=exp(-27.*(q.x-.5)*(q.x-.5));
     float mote=paper(vec2(q.x*7.38+.069*time,p.z*.394+time*.122));
     float above=smoothstep(.421,4.844,p.y+1.);
     gl_FragColor=vec4(1.,.917,.46,.271*band*mote*above);
    }`,
    }),
    37,
  );
  for (let i = 0; i < rays.count; i++) {
    o.position.set(r() * 23 - 7, 5.734, r() * 18 - 15);
    o.rotation.set(0, 0, -0.671);
    o.scale.set(0.268 + 4.628 * r() ** 2, 19, 1);
    o.updateMatrix();
    rays.setMatrixAt(i, o.matrix);
  }
  scene.add(rays);
  const mote = new T.BufferGeometry();
  mote.setAttribute('position', new T.Float32BufferAttribute(Float32Array.from({ length: 2037 }, r), 3));
  const dust = new T.Points(
    mote,
    new T.ShaderMaterial({
      uniforms: { ...light },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform float time,wind;varying float intensity;
    void main(){
     vec3 r=position;
     float t=r.x*71.39+time*(.728+r.z*.3);
     vec3 p=vec3((r.x-.5)*18.,.26+6.49*r.y*r.y,-13.61+22.1*r.z);
     p.x+=.68*sin(t)+wind*(.393+1.23*r.y);
     p.y+=.21*cos(t*.586)+wind*.54;
     vec4 v=viewMatrix*vec4(p,1.);
     gl_Position=projectionMatrix*v;
     intensity=(.13+.79*pow(.5+.5*sin(2.07*t),3.))*(.736+wind*.326);
     gl_PointSize=clamp((19.+29.*r.z)/max(.4,-v.z),1.11,12.);
    }`,
      fragmentShader: `varying float intensity;void main(){
      vec2 q=gl_PointCoord-.5;
      float d=dot(q,q);
      gl_FragColor=vec4(1.47,1.121,.516,intensity*(exp(-22.*d)+.19*exp(-8.*d)));
   }`,
    }),
  );
  dust.frustumCulled = false;
  scene.add(dust);
}
