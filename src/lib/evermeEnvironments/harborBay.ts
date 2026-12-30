// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { bayOrigin, bayRise, bridgeDeck as deck, bridgePath as path, eastTower } from './baySpan';
import { bridgeCables } from './bridgeCables';
import { bridgeTraffic } from './bridgeTraffic';
import { random, noise } from './landscapes/common';
import { GLSL_NOISE } from './climate';

type Vec = [number, number, number];
type Lamp = (x: number, y: number, z: number, light: number, tone: number) => void;
const quay = (x: number) => -64 - 6.2 * Math.cos(x * 0.107) - 12.6 * noise(5 + x * 0.027, 2.7) - 0.042 * x;

function* hills(group: T.Group, lamp: Lamp, visibility: T.IUniform<number>, daylight: T.IUniform<number>) {
  const seeds = random(5813);
  const p: number[] = [],
    indices: number[] = [],
    data: number[] = [];
  // The same contour controls the island, the far city and the lamps along
  // the promenade. More distant ridges leave notches for the evening light.
  const cols = 318,
    rows = 63;
  const hill = (x: number, t: number) => {
    const rock = noise(1.1 + 0.031 * x, t * 5.3, 5);
    const basin = 0.4 + 0.731 * Math.pow(Math.abs(Math.sin(0.044 * x - 1.084)), 2);
    const rise = Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.816);
    return -1.48 + (5.48 + 21.9 * rock) * rise * basin + 2.38 * noise(-36 + 0.174 * x, 17 + t * 13.55, 3);
  };
  const waterline = Array.from({ length: cols + 1 }, (_, i) => quay(-174 + (344 * i) / cols));
  for (let layer = 0; layer < 3; layer++) {
    const base = p.length / 3;
    for (let j = 0; j <= rows; j++) {
      if (j % 9 === 0) yield;
      const t = j / rows;
      for (let i = 0; i <= cols; i++) {
        const x = -174 + (344 * i) / cols;
        const delta = (noise(x * 0.095, t * 5.3) - 0.46) * 3.7;
        const shift = layer * 42.7;
        let z = waterline[i] - layer * 34.7 - t * 49.9 + delta;
        let y = hill(x + shift, t) * (1 + layer * 0.227) - 2.51 * (1 - t) ** 7;
        if (!layer && j < 10) {
          // Join the quay to the hillside. From above, the buildings
          // and the line of lamps must share a solid strip of land.
          const shore = 1 - T.MathUtils.smoothstep(j, 1, 10);
          z += shore * (6.67 - 0.68 * delta);
          y = j === 0 ? -1.76 : Math.max(y, (0.248 + 0.032 * j + 0.094 * delta) * shore);
        }
        p.push(x, y, z);
        data.push(t, layer, noise(x * 0.26, 47 + t * 6.37, 3));
        if (j && i) {
          const k = base + j * (cols + 1) + i;
          indices.push(k - cols - 2, k - cols - 1, k, k, k - 1, k - cols - 2);
        }
      }
    }
  }
  for (let i = 0; i < 2704; i++) {
    const x = seeds() * 231 - 118,
      t = 0.03 + seeds() ** 2 * 0.307;
    const y = hill(x, t) - 2.51 * (1 - t) ** 7;
    if (y < -0.641 || y > 11.8 || noise(x * 0.12, 11 + t * 12) > 0.612) continue;
    lamp(x, y + 0.28, quay(x) - t * 49.9 + 0.267, 0.54 + 2.33 * seeds(), seeds() ** 2);
  }
  for (let i = 0; i < 647; i++) {
    const x = i * 0.342 - 111;
    const h = 0.413 + 0.462 * noise(1.7 * x, 3.4, 2);
    lamp(x, h, quay(x) + 4.783, 0.762 + seeds() * 1.73, 0.166 * seeds());
  }
  yield;
  const hills = new T.BufferGeometry();
  hills.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  hills.setAttribute('weather', new T.Float32BufferAttribute(data, 3));
  hills.setIndex(indices);
  hills.computeVertexNormals();
  const surface = new T.ShaderMaterial({
    uniforms: { visibility, daylight },
    transparent: true,
    side: T.DoubleSide,
    vertexShader: `attribute vec3 weather;varying vec3 uvw,P,N;
     void main(){
       uvw=weather;N=normal;
       P=(modelMatrix*vec4(position,1.)).xyz;
       gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
     }`,
    fragmentShader:
      GLSL_NOISE +
      `
      uniform float visibility, daylight;
      varying vec3 uvw,P,N;
      void main(){
        vec3 n=normalize(N);
        float light=.27+.51*max(0.,dot(n,normalize(vec3(.54,.43,-.064))));
        float grove=evNoise2(P.xz*.73+P.y*.247);
        vec3 col=mix(vec3(.004,.014,.031),vec3(.019,.066,.119),light*uvw.z+.257*grove);
        float fog=1.-exp(-distance(cameraPosition,P)*.0067);
        vec3 vapor=mix(vec3(.047,.065,.139),vec3(.136,.078,.114),smoothstep(-13.,108.,P.x));
        float rim=smoothstep(.0,7.,P.y);
        col=mix(col,vapor,.457*fog+.174*uvw.y+.077*(1.-rim));
        col+=vec3(.021,.017,.008)*(1.-rim);
        float sunrise=smoothstep(.0,.38,daylight);
        float noon=smoothstep(.24,.865,daylight);
        vec3 hills=mix(vec3(.117,.079,.102),vec3(.086,.178,.192),noon);
        float foothills=evNoise2(P.xz*.351+grove);
        hills*=.631+.643*light+.182*foothills;
        vec3 air=mix(vec3(.603,.294,.189),vec3(.406,.592,.789),noon);
        hills=mix(hills,air,clamp(.317*fog+.118*uvw.y+.131*(1.-rim),.0,.71));
        col=mix(col,hills,sunrise);
        float quay=1.-smoothstep(.0,.07,uvw.x+.25*uvw.y);
        col=mix(col,vec3(.022,.029,.052)*(.43+grove+daylight),.73*quay);
        float walk=exp(-abs(uvw.x-.027)*319.)*quay;
        col+=walk*vec3(.166,.093,.037)*(.357+.75*grove)*(1.-.863*daylight);
        gl_FragColor=vec4(col,visibility);
      }`,
  });
  const shore = new T.Mesh(hills, surface);
  shore.renderOrder = -5;
  group.add(shore);
}

function shoreMist(group: T.Group, clock: T.IUniform<number>, day: T.IUniform<number>, visibility: T.IUniform<number>) {
  // Place the sea fog between the quay and the traffic. Dissolve it
  // into the water as well as into the air, in either camera.
  const geometry = new T.PlaneGeometry(342, 14.81);
  geometry.translate(0, 6.895, -53.2);
  const fog = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms: { clock, day, visibility },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `varying vec3 P; void main(){
      P=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
    }`,
      fragmentShader:
        GLSL_NOISE +
        `
      varying vec3 P; uniform float clock,day,visibility;
      void main(){
        vec2 q=vec2(P.x-.34*clock+.194*P.z,P.y);
        float eddy=evNoise2(q*vec2(.284,.376)+P.z);
        float curl=evNoise2(q*vec2(.624,.897)+eddy+.086*clock);
        float cloud=evNoise2(q*vec2(.071,.159)+.196*eddy);
        float height=.51+1.659*cloud+1.24*eddy+.726*curl;
        float low=exp(-pow(max(.0,(P.y-.024)/height),2.274));
        low*=smoothstep(-1.272,.331+.921*cloud,P.y);
        float sun=pow(max(0.,dot(normalize(P-cameraPosition),normalize(vec3(-.49,.032,-1.)))),5.);
        float dawn=smoothstep(.024,.188,day)*(1.-smoothstep(.341,.774,day));
        vec3 air=mix(vec3(.061,.074,.13),vec3(.498,.601,.71),smoothstep(.04,.54,day));
        air+=vec3(.538,.275,.153)*dawn*(.362+.65*sun);
        float density=(.106+.83*dawn+.207*day)*(.31+.61*eddy+.391*curl);
        float top=1.-smoothstep(4.,7.6,P.y);
        gl_FragColor=vec4(air,visibility*min(.883,density*top*low));
      }`,
    }),
  );
  fog.renderOrder = -4.5;
  group.add(fog);
}

function coastalBridge(group: T.Group, lamp: Lamp, visibility: T.IUniform<number>, day: T.IUniform<number>) {
  const vertices: number[] = [],
    colors: number[] = [],
    triangles: number[] = [];
  const steel: Vec = [0.041, 0.036, 0.051],
    oxide: Vec = [0.145, 0.035, 0.017],
    edge: Vec = [0.326, 0.08, 0.027],
    pier: Vec = [0.071, 0.068, 0.083];
  // Both decks meet the shoreline. The bend beyond the last pylon only
  // becomes visible when looking down on the bay from high above it.
  const point = (x: number, h: number, side: number): Vec => [x, h, path(x) + side];
  function rod(from: Vec, to: Vec, size: number, col: Vec) {
    const start = new T.Vector3(...from),
      end = new T.Vector3(...to),
      axis = end.clone().sub(start).normalize();
    const reference = Math.abs(axis.z) > 0.98 ? new T.Vector3(0, 1, 0) : new T.Vector3(0, 0, 1);
    const fine = new T.Vector3().crossVectors(axis, reference).normalize();
    const cross = fine.clone().cross(axis).normalize();
    const base = vertices.length / 3;
    for (let i = 0; i <= 5; i++) {
      const angle = (Math.PI * 2 * i) / 5;
      const bend = fine
        .clone()
        .multiplyScalar(Math.sin(angle) * size)
        .addScaledVector(cross, Math.cos(angle) * size);
      const weight = 0.76 + 0.24 * Math.cos(angle);
      for (const p of [start, end]) {
        vertices.push(p.x + bend.x, p.y + bend.y, p.z + bend.z);
        colors.push(col[0] * weight, col[1] * weight, col[2] * weight);
      }
      if (i > 0) {
        const k = base + 2 * i;
        triangles.push(k - 2, k - 1, k, k, k - 1, k + 1);
      }
    }
  }
  for (let x = -54; x < 122; x += 2) {
    const road = vertices.length / 3;
    for (const at of [x, x + 2]) {
      for (const side of [-0.96, 0.96]) {
        vertices.push(...point(at, deck(at) + 0.066, side));
        colors.push(0.068, 0.077, 0.123);
      }
    }
    triangles.push(road, road + 1, road + 2, road + 2, road + 1, road + 3);
    rod(point(x, deck(x) + 0.092, 0), point(x + 0.931, deck(x + 0.931) + 0.092, 0), 0.017, [0.521, 0.364, 0.156]);
    for (const s of [-1, 1]) {
      const ledge = (at: number, h: number) => point(at, deck(at) + h, s * 0.96);
      rod(ledge(x, -0.082), ledge(x + 2, -0.082), 0.165, steel);
      rod(ledge(x, 0.09), ledge(x + 2, 0.09), 0.053, oxide);
      rod(ledge(x, 0.224), ledge(x + 2, 0.224), 0.024, edge);
      rod(ledge(x, 0.058), ledge(x, 0.239), 0.033, steel);
      if (x >= -30 && x < 70) {
        rod(ledge(x, -0.529), ledge(x + 2, -0.529), 0.057, oxide);
        for (const n of [0, 1]) {
          rod(ledge(x + n, -0.179), ledge(x + n + 0.5, -0.523), 0.039, steel);
          rod(ledge(x + n + 0.5, -0.523), ledge(x + n + 1, -0.179), 0.039, oxide);
        }
        if (x % 6 === 0) {
          rod(ledge(x, 0.162), ledge(x, 1.094), 0.029, steel);
          const tip = point(x, deck(x) + 1.161, s * 0.773);
          rod(ledge(x, 1.094), tip, 0.034, edge);
          lamp(...tip, 2.7, 0.211);
        }
      }
      lamp(...ledge(x, 0.25), 1.178, 0.035);
      if ((x + 54) % 10 === 0 && (x < -28 || x > 68)) {
        rod(point(x, -2, s * 0.72), ledge(x, 0.011), 0.205, pier);
      }
    }
  }
  // A pair of stepped portal towers. The road hangs from the cables
  // between the piers, clear of the channel used by the boats.
  for (const x of [1, eastTower]) {
    const h = deck(x) + 11.42;
    for (const side of [-1, 1]) {
      const toe = side * 1.221;
      const crown = side * 0.94;
      rod(point(x, -1.56, toe), point(x, 0.73, toe), 0.691, pier);
      rod(point(x, 0.57, toe), point(x, deck(x) - 0.22, toe), 0.438, oxide);
      rod(point(x, 0.57, toe), point(x, h, crown), 0.324, oxide);
      for (const shift of [-0.216, -0.094, 0.039, 0.173]) {
        const trim = shift > 0.1 ? edge : shift < -0.19 ? steel : oxide;
        const z = 0.343 - 2.55 * shift * shift;
        rod(point(x + shift, 0.69, toe + z), point(x + shift, h, crown + z), 0.042, trim);
      }
      for (const at of [deck(x) - 0.413, h - 5.1, h - 2.62, h - 0.405]) {
        const z = T.MathUtils.lerp(toe, crown, (at - 0.57) / (h - 0.57));
        rod(point(x, at - 0.116, z), point(x, at + 0.116, z), 0.364, steel);
      }
      rod(point(x, h - 0.152, crown), point(x, h + 0.175, crown), 0.17, edge);
      lamp(...point(x, h + 0.233, crown), 3.43, 0.02);
    }
    for (const at of [deck(x) - 0.468, h - 5.1, h - 2.62, h - 0.405]) {
      rod(point(x, at, -1.043), point(x, at, 1.043), 0.319, oxide);
      for (const side of [-1, 1]) {
        rod(point(x, at, 0.572 * side), point(x, at - 0.666, 1.036 * side), 0.134, oxide);
      }
      rod(point(x + 0.15, at + 0.11, -1), point(x + 0.15, at + 0.11, 1), 0.038, edge);
    }
  }
  const span = new T.BufferGeometry();
  span.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  span.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  span.setIndex(triangles);
  const bridge = new T.ShaderMaterial({
    uniforms: { day, visibility },
    vertexColors: true,
    side: T.DoubleSide,
    transparent: true,
    vertexShader: `varying vec3 paint,P;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        paint=color;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }`,
    fragmentShader: `varying vec3 paint,P;uniform float day,visibility;
      void main(){
        float glow=smoothstep(.024,.173,day)*(1.-smoothstep(.36,.713,day));
        float low=1.-smoothstep(-.87,3.25,P.y);
        vec3 air=mix(vec3(.073,.096,.179),vec3(.423,.531,.607),day)+glow*vec3(.452,.211,.141);
        float haze=1.-exp(-distance(cameraPosition,P)*(.0031+.0038*glow*low));
        vec3 c=paint*(.571+.38*day+.197*glow)+vec3(.008,.01,.017);
        c*=.47+.53*smoothstep(-1.241,-.315,P.y);
        gl_FragColor=vec4(mix(c,air,haze),visibility);
      }`,
  });
  const road = new T.Mesh(span, bridge);
  road.renderOrder = -4;
  bridge.forceSinglePass = true;
  group.add(road, bridgeCables(visibility, day));
  return bridgeTraffic(group, day, visibility);
}

export function* buildBay(parent: T.Group, clock: T.IUniform<number>) {
  const group = new T.Group();
  const r = random(612161);
  const positions: number[] = [],
    traits: number[] = [];
  const lamp: Lamp = (x, y, z, light, tone) => {
    positions.push(x, y, z);
    traits.push(light, tone, r());
  };
  const veil = { value: 1 };
  const land = { value: 1 },
    day = { value: 0 };
  yield* hills(group, lamp, land, day);
  yield;
  const span = { value: 1 };
  const bridge = coastalBridge(group, lamp, span, day);
  // Ground the windows in the waterfront skyline. The roofs clear the
  // marine layer before the lower floors do.
  const town = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.ShaderMaterial({
      uniforms: { day, visibility: land },
      transparent: true,
      vertexShader: `varying float face;varying vec3 P;void main(){
      vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
      P=w.xyz;
      face=.414+.34*normal.x+.236*normal.y+.023*normal.z+.126*sin(instanceMatrix[3].x*14.);
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
      fragmentShader:
        GLSL_NOISE +
        `varying float face; varying vec3 P; uniform float day,visibility;
      void main(){
        float air=1.-exp(-.00547*distance(P,cameraPosition));
        float amber=smoothstep(.032,.194,day)*(1.-smoothstep(.387,.878,day));
        float low=exp(-max(.0,P.y)*.466);
        vec3 haze=mix(vec3(.046,.063,.104),vec3(.379,.45,.578),day)+vec3(.174,.068,.043)*amber;
        vec2 pane=vec2(P.x+P.z,P.y)*vec2(4.4,4.6);
        float matte=evHash21(floor(pane));
        float blind=smoothstep(.3,.59,fract(pane.y))*(1.-smoothstep(.084,.63,fwidth(pane.y)));
        vec3 col=vec3(.068,.052,.062)*face*(.49+day)+vec3(.063,.031,.02)*amber*face;
        col*=.877+.281*matte+.19*blind;
        col+=vec3(.721,.29,.112)*smoothstep(.894,1.,matte)*blind*(1.-day);
        col=mix(col,haze,air);
        col=mix(col,vec3(.172,.084,.053),.317*amber*low);
        gl_FragColor=vec4(col,visibility);
      }`,
    }),
    352,
  );
  const shape = new T.Matrix4();
  for (let i = 0; i < town.count; i++) {
    const x = (r() - 0.5) * 243;
    const z = quay(x) + 2.7 * r();
    const core = Math.exp(-(((x - 4) / 13) ** 2)) + 0.81 * Math.exp(-(((x - 46) / 12) ** 2));
    const height = 1.32 + Math.pow(r(), 2.72) * (4.97 + 8.314 * core);
    const width = 0.253 + 0.933 * (1 - height / 18) * noise(x * 3.37, z * 0.81, 2);
    shape.makeScale(width, height + 1, 0.928).setPosition(x, (height - 1) * 0.5, z - 0.441);
    town.setMatrixAt(i, shape);
    for (let j = 0; j < 48; j++) {
      const y = r() * height;
      if (r() < 0.47) lamp(x + (r() - 0.5) * width, y, z + 0.048, 0.33 + 1.894 * r(), r());
    }
  }
  town.renderOrder = -4.8;
  group.add(town);
  shoreMist(group, clock, day, land);
  const glow = new T.BufferGeometry();
  glow.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  glow.setAttribute('traits', new T.Float32BufferAttribute(traits, 3));
  const lights = new T.Points(
    glow,
    new T.ShaderMaterial({
      uniforms: { clock, visibility: veil },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform float clock;attribute vec3 traits;varying vec3 emission;
     void main(){
       vec4 mv=modelViewMatrix*vec4(position,1.);
       float zoom=93./max(.1,-mv.z);
       float strength=traits.x*(.823+.073*sin(clock*.71+traits.z*87.34));
       emission=mix(vec3(1.,.428,.083),vec3(.317,.648,1.),smoothstep(.33,.841,traits.y));
       float shore=smoothstep(52.,64.,-position.z);
       emission*=strength*smoothstep(.36,1.2,zoom)*mix(1.,.16,shore);
       gl_PointSize=clamp((2.6+1.345*strength)*zoom,1.,mix(13.,6.,shore));
       gl_Position=projectionMatrix*mv;
     }`,
      fragmentShader: `uniform float visibility;varying vec3 emission;void main(){
      float d=length(gl_PointCoord-.5);
      gl_FragColor=vec4(emission,visibility*(exp(-d*26.)+.123*exp(-d*9.)));
    }`,
    }),
  );
  lights.frustumCulled = false;
  lights.renderOrder = -1;
  group.add(lights);
  parent.add(group);
  // The city is across the bay. The nearer headland stays low enough to see the sunset.
  group.position.set(...bayOrigin);
  group.scale.y = bayRise;
  return (visibility: number, daylight: number) => {
    group.visible = visibility > 0.001;
    day.value = daylight;
    land.value = visibility * (1 - 0.074 * daylight);
    veil.value = visibility * (1 - 0.913 * daylight);
    span.value = visibility * (1 - 0.278 * daylight);
    if (group.visible) bridge(clock.value);
  };
}
