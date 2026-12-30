// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

// Three ridges continue below the sandy ledge. The near piers pass the
// diver first. Leave a channel for both swimmers, even on a narrow phone.
export function dropoff(
  scene: T.Scene,
  time: T.IUniform<number>,
  depth: T.IUniform<number>,
  ascent: T.IUniform<number>,
  waterMath: string,
) {
  const coords: number[] = [],
    faces: number[] = [],
    growth: number[] = [];
  let seed = 6304382;
  const r = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const tau = 2 * Math.PI;
  function crag(x: number, z: number, radius: number, crown: number, base: number, lean: number) {
    const ring = 52,
      steps = 52;
    const off = coords.length / 3;
    // Lower the crown before sampling so the upper ledges retain
    // their relief and don't fold over the plants growing on them.
    const cut = T.MathUtils.smootherstep(crown, -16, -6) * (2.651 + 0.741 * Math.sin(0.717 * x));
    const phase = r() * tau,
      side = Math.sign(x);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps,
        h = base + (crown - cut - base) * t;
      const cap = Math.pow(Math.max(0, 1 - Math.pow(t, 3.18)), 0.32);
      const bench = 0.053 * Math.sin(h * 3.72 + phase) + 0.069 * Math.cos(1.91 * h + phase);
      // Leave room to swim around a bell, clear of the rooted fans.
      const channel = T.MathUtils.smootherstep(-h, 17.8, 21.37) * (1 - T.MathUtils.smoothstep(-z, 4, 12));
      for (let i = 0; i < ring; i++) {
        const a = (i * tau) / ring;
        const flute = 0.089 * Math.sin(a * 6 + 0.38 * h) + 0.06 * Math.cos(a * 13 + 0.32 * h + phase);
        const width = radius * cap * (1 + bench + flute + 0.098 * (r() - 0.5) + 0.126 * Math.cos(a * 3 + phase));
        const u =
          x + width * Math.cos(a) + lean * (1 - t) + 0.34 * Math.sin(phase + h * 0.6) * cap + side * channel * 1.61;
        const y =
          h +
          cap * (0.46 * Math.sin(3 * a + phase) + 0.322 * Math.cos(5 * a + h * 0.63) + 0.23 * (r() - 0.5)) -
          0.09 * side * (u - x);
        const v = z + width * 0.88 * Math.sin(a) - T.MathUtils.clamp(-h - 4.5, 0, 19);
        // The upper shoulders of the reef open into the sunlit pass.
        // Leave a rim of blue water behind the head and the flukes.
        const opening = T.MathUtils.smootherstep(y, -17.61, -6.37);
        const ledge = u + side * opening * (2.41 + 0.78 * Math.sin(0.231 * z + phase));
        const level = y - 0.276 * opening * Math.sin(0.41 * u + 0.79);
        coords.push(ledge, level, v);
        const here = off + j * ring + i,
          next = off + j * ring + ((i + 1) % ring);
        if (j) faces.push(here - ring, here, next - ring, here, next, next - ring);
        if (level < -10.81 && t < 0.997 && side * Math.cos(a) < -0.27 && r() < 0.175)
          growth.push(ledge, level, v, r(), r(), side);
      }
    }
  }
  // Long blue wall in the distance and stacks at the two bends.
  for (let i = 0; i < 16; i++) {
    const x = (i - 7.5) * 3.73;
    crag(x, -28 - r() * 7, 3.27 + r() * 4.36, -22 + Math.min(10, Math.abs(x)) * 0.978 + r() * 5, -36, 3.571 * r());
  }
  for (const [x, z, radius, top, y, tilt] of [
    [-14.8, -16.14, 4.72, -3.55, -34, 1.79],
    [16.6, -18.7, 6.69, -2.62, -34, -3.49],
    [-9.7, -18, 3.19, -10.25, -32, 3.36],
    [10, -13.1, 3.28, -8.11, -31, -2.73],
    [-8.6, -8.62, 2.68, -9.14, -32, -1.26],
    [9.7, -7.61, 3.16, -5.27, -31, 0.24],
    [-11.579, -3.77, 2.79, -6.3, -32, 2.791],
    [9.361, -2.47, 3.393, -10.4, -31, -2.7],
    [-6.82, -4.03, 2.34, -17.21, -29, 1.35],
    [6.014, -3.41, 2.226, -18.772, -31, -0.36],
    [-4.93, -1.41, 1.97, -21.29, -28, 1.09],
    [4.31, -1.692, 1.762, -21.65, -29, 0.79],
    [-6.15, -11.897, 3.385, -22.13, -28, 1.68],
    [3.11, -12.11, 5.231, -23.92, -28, -0.57],
  ] as const)
    crag(x, z, radius, top, y, tilt);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  const width = { value: 1 };
  const shared = { time, depth, ascent, width };
  const stone = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: shared,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: true,
      vertexShader: `
     uniform float width;
     varying vec3 P,N;
     void main(){
       P=position;P.x*=width;
       N=normal;N.x/=width;
       gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
     }`,
      fragmentShader:
        waterMath +
        `
      uniform float depth,ascent;varying vec3 P,N;
      void main(){
        vec3 n=normalize(N);
        float d=length(cameraPosition-P);
        float dist=smoothstep(6.,34.,d);
        float open=smoothstep(.084,.236,depth)*(1.-smoothstep(.118,.326,ascent));
        float amount=open*(1.-smoothstep(35.,62.,d));
        if(amount<.006)discard;
        vec2 q=vec2(P.x+.755*P.z,P.y-.27*P.x+.173*P.z);
        q+=.49*vec2(noise2(P.xz*1.033),noise2(P.xy*1.721));
        float crag=fbm(q*vec2(1.847,4.356));
        float grit=noise2(q*vec2(21.6,33.9)+crag);
        float cuts=noise2(q*vec2(3.17,9.31)+crag*3.6);
        float shape=clamp(dot(n,normalize(vec3(-P.x*.085,.86,.488)))+.512*(cuts-.593),0.,1.);
        float shadow=smoothstep(-24.,-5.,P.y);
        float rill=bell((noise2(vec2(q.x*.676+.13*time,q.y*.173+.018*time))-.56)*6.);
        float edges=smoothstep(.29,.82,n.y+cuts*.44);
        vec3 col=vec3(.003,.016,.039)+vec3(.012,.142,.163)*(.463+.835*shadow)*shape*(.163+.64*crag+.319*grit);
        col+=vec3(.024,.162,.193)*edges*(.187+.373*cuts+.414*rill)*(.22+.78*shadow);
        col+=vec3(.062,.045,.114)*grit*(1.-shadow)*edges;
        float vein=bell((crag+.315*grit-.941)*73.);
        col+=vec3(.088,.429,.484)*vein*(1.-shadow)*edges;
        float dawn=smoothstep(-22.8,-6.,P.y);
        vec3 fog=mix(vec3(.012,.081,.173),vec3(.01,.282,.421),dawn);
        col=mix(col,fog,dist*(.79+.144*shadow));
        float spill=exp(-abs(.513*P.x+.149*P.y+2.1));
        col+=vec3(.039,.128,.171)*spill*edges*crag*(1.-shadow);
        col+=vec3(.027,.048,.087)*smoothstep(.197,.841,grit)*dist*.457;
        float waterline=smoothstep(.13,.36,depth);
        col*=vec3(.551,.859,1.)*(.917-.267*waterline);
        // Worn terraces catch the overhead light, with a colder and
        // softer edge on the more distant walls across the channel.
        float passage=smoothstep(.169,.328,depth)*(1.-smoothstep(.534,.717,depth));
        float terrace=smoothstep(-22.,-9.,P.y);
        float facing=smoothstep(-.14,.896,dot(n,normalize(vec3(-.24*P.x,1.,.43)))+.427*(cuts-.476));
        float wash=fbm(q*vec2(.719,1.71)+time*vec2(.136,.063));
        float rim=bell(12.29*(wash+.134*rill-.581));
        float stripe=fbm(vec2(P.x+.36*P.y+.13*time,P.z*.716));
        float wet=(.292+.977*crag+.254*grit)*(.491+.559*stripe);
        vec3 shelves=vec3(.012,.164,.194)*shape+.17*vec3(.269,.621,.693)*facing;
        shelves*=wet*(.29+.97*terrace)*(.31+.69*facing)*(.19+.488*cuts+.287*rim);
        shelves+=vec3(.049,.18,.24)*dist*terrace*(.56+.867*stripe);
        vec3 silt=vec3(.018,.111,.172)*dist*dist+.097*vec3(.341,.443,.631);
        float pore=fbm(P.zy*13.7+crag*1.834+vec2(P.x*5.29,P.x*16.873));
        float textureShade=.43+.41*crag+.26*pore+.232*grit;
        vec3 cliff=col*(.47+.183*cuts)+.46*shelves+.541*silt*terrace;
        float lace=bell((pore-.443+grit*.19)*17.69);
        cliff+=vec3(.048,.127,.135)*lace*facing*rim*terrace;
        col=mix(col,cliff*textureShade,passage);
        gl_FragColor=vec4(col+.012*(hash(gl_FragCoord.xy)-.5),amount*(.974-.263*dist));
      }`,
    }),
  );
  stone.name = 'island-dropoff';
  stone.material.forceSinglePass = true;
  stone.renderOrder = -12;
  scene.add(stone);

  // Branching, rooted hydroids. Each stem and its fronds share the
  // same bend. Their tips brighten as the pressure wave reaches them.
  const data: number[] = [],
    id: number[] = [],
    filament: number[] = [];
  function branch(x: number, y: number, z: number, h: number, a: number, d: number, p: number, level: number) {
    const topX = x + h * Math.sin(a),
      topY = y + h * Math.cos(a),
      topZ = z + h * d;
    const thick = 0.038 * h + 0.005;
    const i = data.length / 3;
    for (const end of [0, 1]) {
      const w = thick * (end ? 0.54 : 1);
      for (const sign of [-1, 1]) {
        data.push((end ? topX : x) + sign * Math.cos(a) * w, (end ? topY : y) - sign * Math.sin(a) * w, end ? topZ : z);
        filament.push(p, level - end * 0.43);
      }
    }
    id.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    if (level > 0) {
      branch(topX, topY, topZ, h * (0.63 + 0.31 * r()), a - 0.18 - 0.61 * r(), d + 0.28 * r() - 0.12, p, level - 1);
      branch(topX, topY, topZ, h * (0.49 + 0.32 * r()), a + 0.32 + 0.421 * r(), d - 0.22 * r() + 0.11, p, level - 1);
    }
  }
  for (let i = 0; i < growth.length; i += 6) {
    const [x, y, z, p, s, side] = growth.slice(i, i + 6);
    if (z < -24.14 || y < -24.91 || s < 0.581) continue;
    branch(x, y, z, 0.097 + 0.337 * s ** 6, -side * (0.493 + p * 0.74), p - 0.5, p, s > 0.944 ? 4 : 3);
  }
  const fan = new T.BufferGeometry();
  fan.setAttribute('position', new T.Float32BufferAttribute(data, 3));
  fan.setAttribute('stem', new T.Float32BufferAttribute(filament, 2));
  fan.setIndex(id);
  const living = new T.Mesh(
    fan,
    new T.ShaderMaterial({
      uniforms: shared,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      vertexShader: `
      uniform float time,depth,width,ascent;
      attribute vec2 stem;varying vec3 tint;varying float light;
      void main(){
        vec3 p=position;p.x*=width;
        p.x+=sin(time*.982+p.z+stem.x*7.)*.017*max(0.,3.-stem.y);
        float pulse=.36+.64*pow(.5+.5*sin(p.x*.8+p.y*.722-time*1.28+stem.x*3.),3.);
        float d=distance(p,cameraPosition);
        light=smoothstep(.17,.387,depth)*(1.-smoothstep(.049,.236,ascent))*
              smoothstep(.83,2.7,d)*(1.-smoothstep(8.,24.,d))*(.531+.476*pulse);
        float deep=smoothstep(.519,.734,depth);
        tint=mix(vec3(.126,.477,.528),vec3(.537,.282,.249),smoothstep(.42,.53,stem.x));
        tint=mix(tint,vec3(.422,.313,.58),smoothstep(.786,.821,stem.x));
        tint*=1.-.56*deep;
        tint*=.41+1.19*(1.-smoothstep(.0,1.26,stem.y));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `varying vec3 tint;varying float light;void main(){gl_FragColor=vec4(tint,light);}`,
    }),
  );
  living.name = 'sea-fans';
  living.material.forceSinglePass = true;
  living.renderOrder = -4;
  scene.add(living);
  return (aspect: number) => {
    width.value = 0.483 + 0.517 * T.MathUtils.smoothstep(aspect, 0.38, 1.589);
    stone.visible = depth.value > 0.084 && ascent.value < 0.326;
    living.visible = stone.visible && depth.value > 0.17;
  };
}
