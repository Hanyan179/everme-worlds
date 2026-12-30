// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { channelWidth, passBend, passHeight } from './eagleRay';
import { silverFish } from './shoals';

const { smoothstep: ease } = T.MathUtils;
const tau = Math.PI * 2;
type Bed = (run: number, bank: number) => [number, number, number, number];
const rows = 216,
  columns = 94;

// Every section of the pass is in the same coordinates as the last
// jellyfish. Store the centre line separately from the width of the rock:
// on a portrait lens the bends tighten but the wings still need clearance.
const bed: Bed = (run, bank) => {
  const side = Math.abs(bank);
  const wall = ease(side, 0.32, 0.98);
  const lip = ease(side, 0.86, 1);
  const shelf = Math.sin(run * 0.68 + 0.81 * bank) + 0.43 * Math.sin(run * 1.45 - 2.1 * bank);
  const mouth = ease(run, 24, 38);
  const width = 4.92 + 0.66 * shelf + 1.56 * (1 - ease(run, 0, 7)) + 4.16 * mouth;
  const tower = 5.17 + 2.43 * Math.sin(run * 0.53 + bank * 7.3) + 2.35 * Math.cos(run * 0.275 - bank * 2.7);
  const rise = (tower + 4.28) * (1 - 0.72 * mouth) * (wall - 0.32 * lip);
  const strata = Math.sin(rise * 3.12 + 0.55 * run) + 0.55 * Math.sin(7.4 * rise + run);
  const x = width * Math.sin(1.85 * bank) + wall * (0.16 * strata + 0.33 * shelf) + bank * 2.17 * lip;
  const scour = Math.sin(10 * bank - 0.58 * run) + 0.66 * Math.sin(23 * bank + 1.064 * run);
  const y = -2.95 + 2.35 * side * side + 0.41 * shelf + rise + 0.23 * wall * strata + 0.26 * scour;
  return [x, -22.45 + passHeight(run) + y, -21.97 - run, passBend(run) - 1.12];
};

function limestone(rand: () => number) {
  const points: number[] = [],
    centres: number[] = [],
    faces: number[] = [],
    sand: number[] = [];
  function patch(steps: number, cols: number, sample: Bed, floor: boolean) {
    const start = centres.length;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= cols; j++) {
        const [x, y, z, centre] = sample(i / steps, j / cols);
        const bank = floor ? Math.abs((2 * j) / cols - 1) : 1;
        const rock = ease(bank, 0.19, 0.47);
        const grain = (0.023 + 0.214 * rock) * (0.59 + 0.41 * Math.sin(1.38 * z + y));
        points.push(x + grain * (rand() - 0.5), y + grain * (rand() - 0.5), z + grain * (rand() - 0.5));
        centres.push(centre);
        sand.push(1 - rock);
        if (!i || !j) continue;
        const k = start + i * (cols + 1) + j;
        // Rejoin the first ring vertex to avoid an open seam along a boulder.
        const end = !floor && j === cols ? k - cols : k;
        faces.push(k - cols - 2, end - cols - 1, end, k - cols - 2, end, k - 1);
      }
    }
  }
  patch(rows, columns, (u, v) => bed(u * 47 - 2, 2 * v - 1), true);
  // The span has a real underside and a broken crown. Its feet sink
  // into the two shoulders of the channel at different distances.
  patch(
    92,
    44,
    (u, v) => {
      const a = Math.PI * (1.21 * u - 0.105),
        b = v * tau;
      const ledge = 0.122 * Math.sin(a * 13 + 2.23 * Math.sin(b)) + 0.073 * Math.sin(a * 33 - b * 5);
      const r = 1.38 + 0.31 * Math.sin(a * 4.7) + 0.344 * Math.cos(a * 2.1) + ledge + 0.148 * Math.sin(7 * b + 3 * a);
      const run = 14.16 + 1.52 * Math.cos(a) + 1.33 * r * Math.sin(b);
      return [
        (4.94 + r * Math.cos(b)) * Math.cos(a) - 0.71 * Math.sin(2.26 * a),
        -23.1 + passHeight(run) + (5.32 + r * Math.cos(b)) * Math.sin(a) + 0.17 * Math.cos(a * 9.3),
        -21.97 - run,
        passBend(run) - 1.12,
      ];
    },
    false,
  );
  // Low shelves and broken scree at the foot of the walls.
  for (let i = 0; i < 83; i++) {
    const r = 1 + rand() * 36;
    const bank = (i % 2 ? 1 : -1) * (0.186 + 0.266 * rand());
    const [x, y, z, centre] = bed(r, bank);
    const size = 0.14 + 1.12 * rand() ** 2;
    const height = size * (0.54 + rand() * 0.571);
    patch(
      6,
      12,
      (u, v) => {
        const angle = v * tau;
        const radius = size * Math.sin(Math.PI * u) * (0.94 + 0.14 * Math.sin(angle * 4 + 6 * u + r));
        const dz = radius * 1.43 * Math.cos(angle);
        return [x + Math.sin(angle) * radius, y - 0.12 - 0.4 * dz - Math.cos(Math.PI * u) * height, z + dz, centre];
      },
      false,
    );
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setAttribute('centre', new T.Float32BufferAttribute(centres, 1));
  geo.setAttribute('sand', new T.Float32BufferAttribute(sand, 1));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return geo;
}

const vertex = `
  attribute float centre;
  uniform vec2 channel;
  vec3 inPass(vec3 p) { return vec3(centre*channel.x+p.x*channel.y,p.yz); }
`;

// A ray through a sun shaft lights the water only up to the first
// surface it meets. Use the same columns for the rock and the blue gap
// behind it so the rays slide across the opening as the viewer turns.
export const passSun = `
  float shaft(vec3 sight, float range, vec2 centre, vec2 lean, float width) {
    vec2 p=cameraPosition.xz+lean*cameraPosition.y-centre;
    vec2 dir=sight.xz+lean*sight.y;
    float t=clamp(-dot(p,dir)/max(.001,dot(dir,dir)),0.,range);
    vec2 r=(p+t*dir)/width;
    float fade=smoothstep(.0,2.4,t)*(1.-smoothstep(12.,23.,t))*smoothstep(.0,2.,range-t);
    float stripe=.5+.5*cos(13.*r.x+4.*r.y+.56*time+sin(r.x*21.-.32*time));
    return exp(-dot(r,r))*fade*(.61+.39*stripe);
  }
  vec3 passSun(vec3 sight, float range){
    float beam=shaft(sight,range,vec2(-2.9,-35.4),vec2(.413,.19),1.26);
    beam+=.62*shaft(sight,range,vec2(-1.42,-36.),vec2(.421,.184),.47);
    beam+=1.29*shaft(sight,range,vec2(-4.39,-43.4),vec2(.33,.166),1.19);
    beam+=.67*shaft(sight,range,vec2(-2.9,-43.8),vec2(.35,.17),.42);
    return vec3(.113,.317,.298)*beam;
  }
`;
const haze = `
  uniform float exposure;
  float depthLight(vec3 p){return smoothstep(-24.,-8.,p.y);}
  vec3 seaMist(vec3 p, float d) {
    float blue=depthLight(p);
    vec3 deep=mix(vec3(.009,.059,.154),vec3(.029,.47,.622),blue);
    vec3 shaft=vec3(.097,.412,.492)*smoothstep(-23.,-7.,p.y)*(.31+.617*blue);
    return mix(deep,deep+shaft,smoothstep(5.,23.,d));
  }
`;

interface ChannelUniforms extends Record<string, T.IUniform<unknown>> {
  time: T.IUniform<number>;
  channel: T.IUniform<T.Vector2>;
  guide: T.IUniform<T.Vector4>;
  exposure: T.IUniform<number>;
}

function rockPassage(random: () => number, uniforms: ChannelUniforms, waterMath: string) {
  const rock = new T.Mesh(
    limestone(random),
    new T.ShaderMaterial({
      uniforms,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: true,
      vertexShader:
        vertex +
        `
      attribute float sand;
      varying vec3 P,N;
      varying float beach;
      void main() {
        P=inPass(position);
        N=vec3(normal.x/channel.y,normal.yz);
        beach=sand;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(P,1.);
      }`,
      fragmentShader:
        waterMath +
        haze +
        passSun +
        `
      uniform vec4 guide;
      varying vec3 P,N;
      varying float beach;
      void main(){
        vec3 n=normalize(N);
        vec3 eye=cameraPosition-P;
        float d=length(eye);
        if(dot(n,eye)<0.)n=-n;
        float open=depthLight(P);
        float sun=clamp(dot(n,normalize(vec3(-.456,1.,-.27))),0.,1.);
        vec2 uv=vec2(P.x+.631*P.z,P.y-.291*P.z+.13*P.x);
        float grain=fbm(uv*vec2(1.26,2.31));
        float pitted=fbm(uv*vec2(11.,16.)+grain*1.43);
        float layer=noise2(uv*vec2(2.3,9.14)+grain*5.);
        float vein=bell(18.*(pitted+.21*layer-.763));
        float edge=smoothstep(.17,.81,n.y+grain*.51-.141);
        vec3 basalt=mix(vec3(.009,.022,.051),vec3(.054,.214,.226),grain*1.16);
        basalt+=vec3(.074,.154,.13)*edge*layer+vec3(.078,.053,.045)*pitted*vein;
        basalt*=.27+.81*grain+.722*pitted;
        vec3 moss=mix(vec3(.013,.046,.068),vec3(.091,.267,.164),pitted+.271*layer);
        basalt=mix(basalt,moss,.89*edge*smoothstep(.408,.73,grain+.23*layer));
        float strata=.34+.54*layer+.26*pitted;
        float fine=noise2(P.xz*105.);
        float ripples=sin(23.7*P.z+3.71*P.x+4.41*noise2(P.xz*.72)+2.*grain);
        vec3 sand=vec3(.326,.527,.512)*(.76+.24*pitted+.13*ripples+.187*fine);
        float loose=smoothstep(.38,.831,beach+.63*(grain-.53)+.23*(layer-.57));
        vec3 c=mix(basalt*(.51+.81*strata),sand,loose);
        vec2 water=P.xz+P.y*vec2(.456,.27);
        float warp=fbm(water*1.07+time*vec2(.123,-.12));
        float net=bell(24.*(noise2(1.78*water+1.47*warp+time*.129)-.48));
        net+=.57*bell(32.*(noise2(water*3.64-warp*1.377-time*.211)-.53));
        float pool=fbm(water*.48+warp*.27+vec2(.037,-.046)*time);
        float roof=1.-.872*bell((P.z+36.+.57*P.x)*.44);
        float light=roof*(.18+.82*sun)*(.13+.87*open)*(.17+1.117*pool+.691*net);
        vec2 beneath=P.xz-guide.xz-(guide.y-P.y)*vec2(.456,.27);
        float rayShadow=bell(beneath.x*.97)*bell(beneath.y*1.684)*smoothstep(0.,.57,guide.y-P.y);
        c*=vec3(.22,.58,.75)*(.29+.65*open)+vec3(.893,1.42,1.32)*light*(1.-.9*rayShadow);
        c+=vec3(.031,.175,.236)*net*light+vec3(.021,.099,.161)*edge*open*pool;
        c+=vec3(.029,.21,.297)*vein*edge*(1.-open)*(.47+.44*sin(time+uv.x));
        float mist=smoothstep(1.,18.,d)*.86;
        c=mix(c,seaMist(P,d),mist);
        float slit=bell((P.z+41.4+.41*P.x)*.481)+.572*bell((P.z+30.6+.41*P.x)*.532);
        c+=vec3(.064,.296,.288)*slit*(.12+.81*edge)*(.173+light+net*.213);
        c+=passSun(-eye/d,d);
        float fade=(1.-smoothstep(13.,24.,d))*exposure;
        if(fade<.007)discard;
        gl_FragColor=vec4(c+.012*(hash(gl_FragCoord.xy)-.5),fade);
      }`,
    }),
  );
  rock.name = 'homeward-reef';
  rock.renderOrder = -11;
  rock.material.forceSinglePass = true;
  return rock;
}

function silversides(random: () => number, uniforms: ChannelUniforms) {
  const shoal = silverFish();
  const flock = new T.InstancedBufferAttribute(new Float32Array(4 * 246), 4);
  const course = new T.InstancedBufferAttribute(new Float32Array(4 * 246), 4);
  for (let i = 0; i < flock.count; i++) {
    // Anthias below the first ledge, a silver stream in the opening
    // and a thinner group turning across the last patch of sunlight.
    const run = i < 38 ? 5 + 5 * random() : i < 181 ? 19 + 7 * random() : 29 + 6 * random();
    flock.setXYZW(i, random(), random() + random() - 1, random(), random());
    course.setXYZW(i, passBend(run) - 1.12, -22.45 + passHeight(run), -21.97 - run, i < 38 ? 0 : i < 181 ? 1 : 2);
  }
  shoal.setAttribute('flock', flock);
  shoal.setAttribute('course', course);
  shoal.instanceCount = flock.count;
  const fish = new T.Mesh(
    shoal,
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: true,
      vertexShader: `
      attribute vec4 flock,course;
      uniform vec2 channel;
      uniform float time,exposure;
      uniform vec4 guide;
      varying vec3 colour;
      varying float alpha;
      void main(){
        float small=1.-step(.5,course.w);
        float outer=step(1.5,course.w);
        float way=1.-2.*small-2.*outer;
        float phase=flock.w*6.283;
        float u=fract(flock.x+time*(.081+.012*flock.z-.026*outer));
        float x=(u-.5)*12.8*way;
        float angle=.52*x+time*.796+course.z*.42;
        float body=.218+flock.z*.177;
        float y=.73+1.12*flock.y+.184*x+.58*sin(angle)+outer*.79-small*1.36;
        vec3 p=vec3(course.x*channel.x+x*channel.y,course.y+y,course.z+.57*cos(angle)+.2*x);
        // Open a lane around the advancing disc, including the wing tips.
        vec3 gap=p-guide.xyz;
        float turn=1.-smoothstep(.4,3.4,length(gap*vec3(.72,1.,.74)));
        float split=tanh(5.*(flock.y+.23*sin(angle)));
        p.y+=turn*split*1.56;
        p.z-=turn*.51;
        float beat=time*(9.8+4.17*flock.w)+phase;
        vec3 tail=position;
        tail.z+=.13*sin(beat+5.5*tail.x)*(1.-smoothstep(-.57,.19,tail.x));
        vec3 ahead=normalize(vec3(way,.18+.31*cos(angle)+.5*turn*split,.23-.31*sin(angle)+.13*sin(beat)));
        vec3 right=normalize(cross(ahead,vec3(0.,1.,0.)));
        mat3 basis=mat3(ahead,cross(right,ahead),right);
        vec4 mv=modelViewMatrix*vec4(p+basis*tail*body,1.);
        vec3 n=normalize(basis*normal);
        float shine=pow(max(0.,dot(n,normalize(normalize(cameraPosition-p)+vec3(-.25,.9,.44)))),11.);
        float stripe=1.-smoothstep(.0,.087,abs(position.y+.017));
        colour=mix(vec3(.081,.302,.362),vec3(.064,.148,.227),outer);
        colour+=vec3(.288,.537,.543)*stripe;
        colour=mix(colour,mix(vec3(.792,.158,.108),vec3(.973,.61,.185),flock.z)*(.39+.63*stripe),small);
        colour+=vec3(.78,1.,1.)*(.148*max(0.,n.y)+shine);
        if(length(position.xy-vec2(.31,.021))<.054)colour*=.19;
        alpha=exposure*smoothstep(1.17,3.3,-mv.z)*(1.-smoothstep(7.,18.,-mv.z))*smoothstep(0.,.126,min(u,1.-u));
        gl_Position=projectionMatrix*mv;
      }`,
      fragmentShader: `
      varying vec3 colour;
      varying float alpha;
      void main(){
        if(alpha<.018)discard;
        gl_FragColor=vec4(colour,alpha);
      }`,
    }),
  );
  fish.name = 'channel-silversides';
  fish.renderOrder = -6;
  fish.material.forceSinglePass = true;
  fish.frustumCulled = false;

  return fish;
}

function fringingReef(random: () => number, uniforms: ChannelUniforms, rock: T.BufferGeometry) {
  // Sample the final displaced mesh, including its small-scale relief.
  const ground = rock.getAttribute('position');
  const centres = rock.getAttribute('centre');
  const root: Bed = (run, bank) => {
    const i = Math.round(((run + 2) * rows) / 47);
    const j = Math.round(((bank + 1) * columns) / 2);
    const at = i * (columns + 1) + j;
    return [ground.getX(at), ground.getY(at) - 0.07, ground.getZ(at), centres.getX(at)];
  };

  // Branching sea fans share a foothold with their rock. Flow bends
  // the fine tips farther than the stalks and never moves the roots.
  const stems: number[] = [],
    fronds: number[] = [],
    edges: number[] = [],
    roots: number[] = [];
  function fan(
    x: number,
    y: number,
    z: number,
    centre: number,
    angle: number,
    length: number,
    level: number,
    hue: number,
    lean: number,
  ) {
    const dx = length * Math.sin(angle);
    const dy = length * Math.cos(angle);
    const dz = lean * dx;
    const offset = roots.length;
    for (let j = 0; j < 3; j++) {
      const t = j / 2;
      const radius = (0.007 + 0.046 * length) * (1 - 0.39 * t);
      const bend = 0.086 * length * Math.sin(angle * 4.1 + z * 3.28) * 4 * t * (1 - t);
      for (const side of [-1, 1]) {
        stems.push(
          x + t * dx + (side * radius + bend) * Math.cos(angle),
          y + t * dy - (side * radius + bend) * Math.sin(angle),
          z + t * dz,
        );
        roots.push(centre);
        fronds.push(hue, (4 - level + t) * 0.19);
      }
      if (j > 0) {
        const a = offset + 2 * j;
        edges.push(a - 2, a - 1, a, a - 1, a + 1, a);
      }
    }
    if (level) {
      for (const side of [-1, 1]) {
        const direction = angle * 0.86 + side * (0.21 + 0.57 * random());
        fan(
          x + dx,
          y + dy,
          z + dz,
          centre,
          direction,
          length * (0.58 + 0.273 * random()),
          level - 1,
          hue,
          lean + 0.37 * (random() - 0.5),
        );
      }
    }
  }
  for (let i = 0; i < 185; i++) {
    const side = i % 2 ? 1 : -1;
    const run = 1 + random() * 34;
    const bank = side * (0.17 + 0.361 * random());
    const h = 0.155 + 0.508 * random() ** 2;
    const colour = random();
    const lean = 0.87 * (random() - 0.5);
    fan(...root(run, bank), -side * (0.14 + 0.77 * random()), h, 4, colour, lean);
  }
  // Clusters of tapering blades on the low shelves, on the same draw
  // as the fans. Each blade flexes progressively towards its free end.
  for (let i = 0; i < 107; i++) {
    const side = i % 2 ? 1 : -1;
    const run = 1 + 34 * random();
    const bank = side * (0.17 + 0.24 * random());
    const [x, y, z, centre] = root(run, bank);
    const length = 0.37 + 0.87 * random();
    for (let j = 0; j < 13; j++) {
      const a = random() * tau;
      const h = length * (0.36 + 0.61 * random());
      const spread = 0.12 + 0.47 * random();
      const width = 0.024 + 0.062 * random();
      const hue = 1.11 + random();
      for (let k = 0; k <= 6; k++) {
        const t = k / 6,
          r = spread * (0.085 + t * t);
        const w = width * (0.3 + Math.sin(t * 3.04)) * (1 - t ** 5);
        const start = roots.length;
        for (const edge of [-1, 1]) {
          stems.push(
            x + Math.sin(a) * r + Math.cos(a) * edge * w - 0.168 * t * t,
            y - 0.125 + h * t,
            z + Math.cos(a) * r - Math.sin(a) * edge * w,
          );
          roots.push(centre);
          fronds.push(hue, t);
        }
        if (k > 0) edges.push(start - 2, start - 1, start, start - 1, start + 1, start);
      }
    }
  }
  const branches = new T.BufferGeometry();
  branches.setAttribute('position', new T.Float32BufferAttribute(stems, 3));
  branches.setAttribute('centre', new T.Float32BufferAttribute(roots, 1));
  branches.setAttribute('life', new T.Float32BufferAttribute(fronds, 2));
  branches.setIndex(edges);
  const fans = new T.Mesh(
    branches,
    new T.ShaderMaterial({
      uniforms,
      side: T.DoubleSide,
      transparent: true,
      depthWrite: true,
      vertexShader:
        vertex +
        haze +
        `
      attribute vec2 life;
      uniform float time;
      varying vec3 tone;
      varying float alpha;
      void main(){
        vec3 p=inPass(position);
        float sway=sin(1.22*time+.52*p.z+.61*p.x);
        p.x+=life.y*life.y*(.043*sway+.037*sin(time*1.56+.83*p.y));
        p.z+=.067*life.y*sway;
        float d=distance(p,cameraPosition);
        vec3 warm=mix(vec3(.916,.266,.117),vec3(.966,.67,.269),smoothstep(.06,.33,life.x));
        vec3 cold=mix(vec3(.089,.674,.713),vec3(.737,.465,.881),smoothstep(.72,.95,life.x));
        vec3 base=life.x<.51?warm:cold;
        float light=.61+.47*depthLight(p)+.12*sway;
        if(life.x>1.)base=mix(vec3(.023,.252,.204),vec3(.321,.674,.283),fract(life.x));
        tone=base*(.17+.86*life.y)*light+vec3(.057,.177,.228)*life.y;
        tone=mix(tone,seaMist(p,d),.906*smoothstep(2.,16.,d));
        alpha=exposure*(1.-smoothstep(12.,18.,d));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      varying vec3 tone;
      varying float alpha;
      void main(){ if(alpha<.008) discard; gl_FragColor=vec4(tone,alpha); }`,
    }),
  );
  fans.name = 'pass-gorgonians';
  fans.renderOrder = -10;
  fans.material.forceSinglePass = true;
  return fans;
}

export function reefPass(scene: T.Scene, time: T.IUniform<number>, waterMath: string, guide: T.Vector4) {
  let seed = 872371;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const uniforms = {
    time,
    channel: { value: new T.Vector2() },
    guide: { value: guide },
    exposure: { value: 0 },
  };
  const rock = rockPassage(random, uniforms, waterMath);
  const fish = silversides(random, uniforms);
  const fans = fringingReef(random, uniforms, rock.geometry);
  scene.add(rock, fans, fish);

  return (swim: number, ascent: number, aspect: number) => {
    const width = channelWidth(aspect);
    uniforms.channel.value.set(width, 0.51 + 0.49 * width);
    uniforms.exposure.value = ease(swim, 0, 4.9) * (1 - ease(ascent, 0.105, 0.237));
    rock.visible = fans.visible = fish.visible = uniforms.exposure.value > 0.001;
  };
}
