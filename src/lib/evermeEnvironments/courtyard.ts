// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { RoomFurniture, assembleNow, type XYZ } from './roomGeometry';
import { treeLight, coastalSun } from './coastalLight';
import { GLSL_NOISE } from './climate';
import { random } from './landscapes/common';

// The walking and seated views share the pivot used by the ropes.
export const swingPivot = { x: -1.147, y: 4.579, z: -11.418 } as const;

// A cedar terrace behind the sliding window. House, seat, path, water
// and trees are all measured in the writing desk's coordinate system.
export function courtyard() {
  return assembleNow(buildCourtyard());
}
export function* buildCourtyard() {
  const rig = new RoomFurniture(),
    garden = rig.group,
    r = random(374712);
  const time = { value: 0 },
    sun = { value: 1 };
  const seatCenter = { value: new T.Vector3() };
  const sky = { time, sun, seatCenter };
  const shade = (surface: string) =>
    rig.own(
      new T.ShaderMaterial({
        uniforms: sky,
        side: T.DoubleSide,
        vertexShader: `varying vec3 P,N;void main(){
      vec4 w=modelMatrix*vec4(position,1.);P=w.xyz;N=mat3(modelMatrix)*normal;
      gl_Position=projectionMatrix*viewMatrix*w;
   }`,
        fragmentShader:
          GLSL_NOISE +
          treeLight +
          `
    uniform float time,sun;
    uniform vec3 seatCenter;
    varying vec3 P,N;
    void main(){
     vec3 n=normalize(N);
     vec2 x=P.xz;
     vec2 v=x+vec2(4.7,-2.3)*(1.-sun);
     float light=evFbm2(v*.821+.087*sin(.63*time+P.z*.22));
     vec3 direction=gardenSun(sun);
     float grass=evNoise2(x*156.91);
     float crown=crownLight(P,sun,time);
     float wood=evNoise2(x*vec2(1.07,37.1)+.146*evNoise2(x*.754));
     vec3 bark=mix(vec3(.074,.047,.031),vec3(.344,.207,.126),wood+.11*grass);
     vec3 turf=mix(vec3(.039,.113,.036),vec3(.273,.337,.086),light*.592+grass*.38);
     vec3 stone=vec3(.318,.284,.228)*(.67+.34*grass+.27*light);
     vec3 col=${surface};
     float lobe=smoothstep(.23,.89,sun);
     float golden=smoothstep(.062,.534,sun);
     vec3 bounce=mix(vec3(.064,.109,.211),vec3(.496,.521,.648),lobe)*col;
     float incidence=max(0.,dot(n,direction));
     float sunset=smoothstep(.054,.206,sun)*(1.-smoothstep(.348,.724,sun));
     vec3 direct=col*mix(vec3(4.52,1.686,.408),vec3(2.73,1.549,.641),lobe)*golden*(.063+.937*incidence);
     float obscured=.16+.84*(1.-smoothstep(-9.5,-6.8,P.z));
     vec2 seatShade=seatCenter.xz-direction.xz*seatCenter.y/max(.061,direction.y);
     vec2 seatEdge=abs(x-seatShade)-vec2(.965,.31);
     float bench=1.-smoothstep(-.037,.141,max(seatEdge.x,seatEdge.y));
     float penumbra=crown*(1.-.85*bench);
     float shadow=1.-.851*exp(-.811*length(x-vec2(-3.86,-12.39)));
     float seat=exp(-1.871*length((x-seatCenter.xz)*vec2(.798,2.483)));
     vec3 highlight=reflect(normalize(P-cameraPosition),n);
     float sheen=pow(max(.0,dot(direction,highlight)),27.+21.*wood);
     vec3 reflected=vec3(.366,.151,.059)*sheen*sunset*(.21+.63*grass+.43*wood);
     col=(bounce*(.83+.17*crown)+(direct+reflected)*penumbra*obscured)*shadow*(1.-.63*seat);
     col+=vec3(.009,.014,.024)*(1.-golden);
     float lantern=length(x-vec2(4.66,-13.621));
     col+=vec3(.48,.162,.041)*exp(-1.436*lantern)*(1.-sun);
     gl_FragColor=vec4(col,1.);
    }`,
      }),
    );
  const paving = shade('stone'),
    lawn = shade('turf'),
    teak = shade('bark');
  const wood = rig.finish(0x95613f, 0.742),
    black = rig.finish(0x353132, 0.66, 0.61),
    rope = rig.finish(0xcabb97, 0.953);
  const moss = rig.finish(0x475937, 0.91);
  const gravel = rig.finish(0x666458, 0.943);
  const hit = new T.Group();
  // A continuous boardwalk crosses the threshold and gives way to
  // irregular, warm limestone pavers between two beds.
  rig.box([0, -0.743, -12.58], [23.72, 1.026, 15.99], lawn);
  rig.box([0.11, -0.206, -12.81], [22.32, 0.191, 15.114], lawn);
  for (let i = 0; i < 11; i++) {
    rig.box([0.02, -0.076, -4.854 - i * 0.294], [21.472, 0.14, 0.285], teak);
  }
  for (let i = 0; i < 9; i++) {
    const x = 1.417 - 0.157 * i + 0.112 * Math.sin(i * 1.463);
    const z = -8.387 - i * 0.941;
    const paver = rig.box([x, -0.091, z], [1.918 + r() * 0.553, 0.162, 0.886], paving, 0.045);
    paver.rotation.y = (r() - 0.5) * 0.038;
  }
  for (let i = 0; i < 11; i++) rig.box([-0.22, -0.076, -16.769 - i * 0.277], [17.345, 0.137, 0.27], teak);
  const pines: number[][] = [];
  const stems: number[] = [],
    forms: number[] = [];
  function limb(points: XYZ[], w: number, end: number) {
    const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
    const path = curve.getPoints(12);
    const g = new T.TubeGeometry(curve, 12, w, 8, false);
    const pos = g.getAttribute('position'),
      q = new T.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const j = Math.floor(i / 9);
      const t = j / 12;
      q.fromBufferAttribute(pos, i)
        .sub(path[j])
        .multiplyScalar(1 - (1 - end / w) * t)
        .add(path[j]);
      pos.setXYZ(i, q.x, q.y, q.z);
    }
    g.computeVertexNormals();
    rig.mesh(g, wood, [0, 0, 0]);
  }
  function bough(p: T.Vector3, d: T.Vector3, len: number, w: number, n: number) {
    const a = p.clone().addScaledVector(d, len * 0.53);
    a.y += 0.14 * r() * len;
    const q = p.clone().addScaledVector(d, len);
    if (n > 0) {
      limb([p.toArray(), a.toArray(), q.toArray()], w, w * 0.503);
      for (let j = 0; j < 3; j++) {
        const theta = j * 2.09 + q.z + 0.72 * r();
        bough(
          q,
          new T.Vector3(
            0.639 * d.x + Math.cos(theta),
            0.19 + 0.751 * r() - 0.136 * n,
            0.61 * d.z + Math.sin(theta),
          ).normalize(),
          len * (0.486 + 0.269 * r()),
          w * 0.431,
          n - 1,
        );
      }
    } else pines.push([q.x, q.y, q.z, 0.491 + 0.597 * r()]);
  }
  limb(
    [
      [-4.87, -0.31, -11.987],
      [-4.51, 1.42, -11.71],
      [-4.68, 2.097, -11.514],
      [-4.16, 3.328, -11.262],
      [-2.66, 4.316, -11.37],
      [-0.168, 4.769, -11.473],
      [1.416, 5.356, -11.666],
    ],
    0.341,
    0.094,
  );
  limb(
    [
      [-4.31, 2.914, -11.31],
      [-4.6, 4.21, -11.15],
      [-4.189, 5.719, -11.41],
      [-4.717, 7.2, -11.917],
    ],
    0.217,
    0.097,
  );
  for (const [x, y, z, dx, dy, dz, h] of [
    [-4.53, 1.91, -11.461, -1, 0.24, 0.19, 2.04],
    [-3.86, 3.52, -11.26, 0.37, 0.537, -1, 2.041],
    [-4.51, 4.812, -11.28, -0.51, 0.342, 1, 2.2],
    [-4.25, 5.497, -11.45, -1, 0.011, -0.531, 2.184],
    [-4.68, 6.97, -11.86, 0.14, 1, 0.18, 1.82],
    [-2.28, 4.31, -11.461, -0.08, 1, 0.38, 1.927],
    [-0.23, 4.77, -11.473, 0.806, 0.17, 1, 1.791],
    [1.26, 5.262, -11.641, 1, 0.416, -0.12, 1.676],
    [7.612, 0.02, -15.534, -0.283, 1, -0.21, 2.831],
    [6.92, 1.934, -15.961, -0.58, 0.18, 0.5, 1.569],
    [-9.438, -0.14, -17.414, 0.256, 1, 0.186, 3.056],
  ]) {
    yield;
    bough(new T.Vector3(x, y, z), new T.Vector3(dx, dy, dz).normalize(), h, y < 1 ? 0.203 : 0.103, 3);
  }
  // A mass of ellipsoidal foliage, articulated leaves at the lit edge.
  let cluster = 0;
  for (const [x, y, z, size] of pines) {
    if (++cluster % 31 === 0) yield;
    for (let j = 0; j < 119; j++) {
      const a = r() * 6.283,
        k = Math.cbrt(r()),
        v = r() * 2 - 1;
      const h = k * Math.sqrt(1 - v * v) * size;
      stems.push(x + h * Math.cos(a), y + v * k * 0.354 * size, z + h * Math.sin(a));
      forms.push(0.118 + 0.19 * r(), r(), 0.21 + 0.72 * r());
    }
  }
  yield;
  for (let i = 0; i < 533; i++) {
    const z = -7.91 - r() * 9.81;
    const sign = r() < 0.57 ? -1 : 1;
    const x = sign * (2.49 + 6.44 * r()) + 0.453;
    if (x > -3.17 && x < 1.95 && z < -9.06 && z > -13.1) continue;
    const height = (0.162 + 0.631 * r() ** 2) * (0.371 + 0.629 * Math.min(1, Math.abs(x) / 5));
    if (i % 3 === 0) {
      const g = rig.mesh(new T.DodecahedronGeometry(height * 0.633, 0), r() < 0.7 ? gravel : moss, [x, -0.067, z]);
      g.rotation.set(0.246 * r(), r() * 6.281, r() * 0.443);
      g.scale.x = 1.361;
    }
    for (let j = 0; j < 47; j++) {
      stems.push(x + (r() - 0.5) * 1.146, height * r() - 0.061, z + (r() - 0.5) * 0.851);
      forms.push(0.094 + 0.192 * r(), r(), r() < 0.034 ? 1.216 : r() * 0.89);
    }
  }
  const leaves = new T.InstancedBufferGeometry();
  leaves.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      [0, 0, 0, 0.303, 0.103, 0.131, 0.673, 0.097, 0.159, 1, 0.041, 0, 0.658, -0.123, 0.093, 0.318, -0.131, 0.096],
      3,
    ),
  );
  leaves.setIndex([0, 1, 5, 5, 1, 2, 2, 4, 5, 2, 3, 4]);
  leaves.setAttribute('root', new T.InstancedBufferAttribute(new Float32Array(stems), 3));
  leaves.setAttribute('form', new T.InstancedBufferAttribute(new Float32Array(forms), 3));
  // At a grazing angle an MSAA sample can cover a sliver of a leaf
  // without covering the pixel centre. Sample inside the leaf and keep
  // the brightest petal within its authored range before bloom.
  const green = new T.Mesh(
    leaves,
    rig.own(
      new T.ShaderMaterial({
        uniforms: sky,
        side: T.DoubleSide,
        vertexShader:
          coastalSun +
          `uniform float time,sun;attribute vec3 root,form;centroid varying vec3 tone;
    void main(){
      vec3 p=position*form.x;
      float a=6.283*form.y;
      float sway=sin(.821*time+root.x*1.841+root.z*.744)*.42+.58*sin(.717*time+.89*root.z+root.x*.081);
      float edge=sin(root.x*.491+root.z*1.899+sin(root.y*2.1))*.323+.569;
      float lean=form.z*.945-.684+.167*sway;
      p.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xz;
      p.y+=lean*position.x*form.x;
      p+=root;
      p.x+=sway*.144*smoothstep(1.,6.,root.y);
      vec3 base=mix(vec3(.014,.049,.023),vec3(.266,.377,.077),form.z*.73+.197*position.x);
      float glint=pow(clamp(.326+.728*form.y+.14*position.x,0.,1.),5.)*edge;
      float day=smoothstep(.042,.744,sun);
      vec3 lamp=mix(vec3(.09,.126,.21),vec3(.646,.729,.884),day);
      tone=(base*lamp+vec3(.517,.321,.05)*glint*day)*(.427+.531*edge);
      // A thin leaf transmits the last light towards the veranda.
      vec3 ray=normalize(p-cameraPosition);
      float amber=smoothstep(.096,.243,sun)*(1.-smoothstep(.431,.745,sun));
      float through=pow(max(.0,dot(ray,gardenSun(sun))),8.);
      tone+=vec3(.49,.164,.017)*through*amber*(.19+.81*form.y)*smoothstep(.31,.83,edge);
      tone*=.754+.246*smoothstep(-.103,.032,position.y);
      if(form.z>1.)tone=mix(vec3(.029,.026,.028),mix(vec3(.526,.638,1.134),vec3(1.061,.827,.621),form.y),.141+.79*day);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
   }`,
        fragmentShader: `centroid varying vec3 tone;void main(){gl_FragColor=vec4(clamp(tone,0.,1.18),1.);}`,
      }),
    ),
  );
  yield* rig.batchSteps();
  yield;
  rig.own(leaves);
  green.frustumCulled = false;
  // The ropes run through a shared pivot. A touch gives the wooden seat
  // a small damped impulse without moving the observer.
  hit.position.set(swingPivot.x, swingPivot.y, swingPivot.z);
  for (const side of [-1, 1]) {
    const x = side * 0.922,
      h = side * 0.166;
    rig.rod([x, h, 0], [x, -3.523, 0], 0.019, rope, hit, 11);
    rig.rod([x, h - 0.24, 0], [x, h + 0.119, 0], 0.032, black, hit, 12);
    for (const tip of [-1, 1]) {
      rig.rod([x, -3.523, 0], [x, -4.009, tip * 0.259], 0.018, rope, hit, 10);
      rig.rod([x, -4.021, tip * 0.259], [x, -3.924, tip * 0.259], 0.026, black, hit, 10);
    }
  }
  rig.box([0, -4.047, 0], [2.017, 0.106, 0.716], wood, 0.04, hit);
  rig.box([0, -3.959, 0], [1.886, 0.095, 0.68], rig.finish(0xc7ae88, 0.957), 0.046, hit);
  const lantern = rig.own(new T.MeshBasicMaterial({ color: 0xffb049 }));
  for (const [x, y, z] of [
    [4.66, 0.36, -13.621],
    [-3.54, 0.261, -10.69],
    [2.976, 0.246, -8.231],
    [-6.01, 0.38, -15.41],
  ]) {
    rig.rod([x, -0.16, z], [x, y, z], 0.083, black);
    rig.rod([x, y, z], [x, y + 0.09, z], 0.082, lantern);
    rig.rod([x, y + 0.09, z], [x, y + 0.13, z], 0.106, black);
  }
  const fireflies = new T.BufferGeometry();
  const lights = Float32Array.from({ length: 222 * 3 }, r);
  fireflies.setAttribute('position', new T.BufferAttribute(lights, 3));
  const sparks = new T.Points(
    fireflies,
    rig.own(
      new T.ShaderMaterial({
        uniforms: sky,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        vertexShader: `uniform float time,sun;varying float light;void main(){
      vec3 a=position;float tick=time*(.538+a.z*.3)+a.x*71.;
      vec3 p=vec3(a.x*19.-10.,.173+a.y*a.y*2.841,-7.-11.31*a.z);
      p.x+=.374*sin(tick);p.y+=.327*sin(1.11*tick+2.52*a.y);
      vec4 v=viewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*v;
      light=(1.-smoothstep(.053,.693,sun))*(.5+.5*cos(4.331*tick))*(1.-smoothstep(10.,22.,-v.z));
      gl_PointSize=clamp(26./max(.3,-v.z),1.3,17.);
   }`,
        fragmentShader: `varying float light;void main(){
      float d=length(gl_PointCoord-.5);
      gl_FragColor=vec4(1.,.841,.237,light*(.827*exp(-16.*d*d)+1.412*exp(-126.*d*d)));
   }`,
      }),
    ),
  );
  sparks.frustumCulled = false;
  rig.own(fireflies);
  const wing = rig.own(new T.PlaneGeometry(1, 1, 23, 1));
  const flock = new T.InstancedMesh(
    wing,
    rig.own(
      new T.ShaderMaterial({
        uniforms: sky,
        side: T.DoubleSide,
        transparent: true,
        depthWrite: false,
        vertexShader: `uniform float time,sun;varying float rim;
      void main(){
        float i=float(gl_InstanceID);
        float turn=.109*time+.113*i+1.877;
        float x=position.x*2.,u=abs(x);
        float beat=.5+.5*cos(time*1.541+i*3.426);
        float glide=.114*sin(4.7*u)+.184*u+.169*u*beat*sin(6.03*time-1.621*i-1.234*u);
        vec3 d=vec3(x*.768,glide+.097*position.y*(1.-u*u)+.23*x*cos(turn),.184*u+.188*position.y*(1.-u));
        float wing=cos(turn);
        d.xz=mat2(1.,wing*.469,-wing*.469,1.)*d.xz;
        d+=vec3(18.*cos(turn)+1.381*sin(3.211*i),6.26+1.486*sin(turn*1.38+i*.644)+.532*cos(3.*i),-42.666+8.3*sin(turn)+1.86*i);
        rim=uv.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(d,1.);
      }`,
        fragmentShader: `varying float rim;uniform float sun;void main(){
      vec3 c=mix(vec3(.067,.053,.065),vec3(.416,.367,.287),rim*.684);
      gl_FragColor=vec4(c,smoothstep(.033,.372,sun)*.938);
    }`,
      }),
    ),
    4,
  );
  flock.frustumCulled = false;
  garden.add(green, hit, sparks, flock);
  let impulse = -30;
  return {
    group: garden,
    tap(ray: T.Raycaster) {
      if (!garden.visible || !ray.intersectObject(hit, true).length) return false;
      impulse = time.value;
      return true;
    },
    update(seconds: number, daylight: number) {
      time.value = seconds;
      sun.value = daylight;
      const t = seconds - impulse;
      hit.rotation.x = 0.015 * Math.sin(seconds * 1.42) + 0.137 * Math.exp(-t * 0.427) * Math.sin(1.458 * t);
      hit.rotation.z = 0.0034 * Math.sin(0.971 * seconds);
      seatCenter.value.set(0, -4.009, 0).applyQuaternion(hit.quaternion).add(hit.position);
      lantern.color.setRGB(1.847 - daylight * 1.031, 0.879 - 0.369 * daylight, 0.29 - 0.17 * daylight);
    },
    dispose() {
      flock.dispose();
      rig.dispose();
    },
  };
}
