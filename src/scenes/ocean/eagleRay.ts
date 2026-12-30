// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { reefPassEnd } from '../gesture';

// The same guide above the reef and down in the canyon. The diamond disc,
// head and trailing whip share a single space and swimming phase.
function disc() {
  const vertices: number[] = [],
    facets: number[] = [],
    skin: number[] = [];
  const easeTip = (u: number) => T.MathUtils.smoothstep(u, 0.831, 1);
  type Vec = [number, number, number];
  function patch(across: number, around: number, part: number, point: (u: number, v: number) => Vec) {
    for (let i = 0; i <= across; i++)
      for (let j = 0; j <= around; j++) {
        const u = i / across,
          v = j / around;
        const n = vertices.length / 3;
        vertices.push(...point(u, v));
        skin.push(u, v, part);
        if (i && j) facets.push(n - around - 2, n - 1, n, n, n - around - 1, n - around - 2);
      }
  }
  patch(72, 24, 0, (u, v) => {
    const x = 2 * u - 1,
      k = Math.abs(x);
    const outer = Math.pow(k, 1.337);
    const lead = -0.647 + 0.959 * outer - 0.051 * Math.sin(3.1 * k);
    const edge =
      lead +
      (0.702 + 0.146 * k - 0.422 * k * k + 0.079 * Math.sin(7.1 * k) - 0.132 * Math.sin(Math.PI * k) - lead) *
        Math.pow(1 - easeTip(k), 0.66);
    const phase = v * Math.PI * 2;
    const span = 0.5 - 0.5 * Math.cos(phase);
    const depth = 0.124 * Math.exp(-k * k * 12) + 0.042 * Math.pow(1 - k, 0.836);
    return [
      x * 1.367,
      0.041 -
        0.041 * k -
        0.094 * k * k +
        0.064 * Math.sin(span * 3.7) * (1 - easeTip(k)) +
        depth * Math.sin(phase) * (1.267 - 0.779 * span),
      T.MathUtils.lerp(lead, edge, span),
    ];
  });
  // The short projecting rostrum is wider than the paired eyes.
  patch(17, 20, 1, (u, v) => {
    const q = v * Math.PI * 2;
    const k = Math.pow(Math.max(0.00001, Math.sin(Math.PI * u)), 0.439);
    const nose = 0.91 + 0.21 * Math.cos(2 * Math.PI * u) - 0.264 * u;
    return [
      Math.cos(q) * k * (0.193 + 0.047 * u) * nose,
      0.043 + 0.044 * Math.sin(Math.PI * u) + Math.sin(q) * k * (0.047 + 0.113 * u),
      -0.897 + 0.568 * u,
    ];
  });
  for (const sign of [-1, 1]) {
    patch(6, 9, 2, (u, v) => {
      const q = 2 * Math.PI * v,
        k = Math.sin(Math.PI * u);
      return [sign * (0.186 + 0.023 * k * Math.cos(q)), 0.124 + 0.024 * k * Math.sin(q), -0.67 + 0.09 * u];
    });
    patch(9, 8, 3, (u, v) => {
      const q = 2 * Math.PI * v,
        k = Math.sin(Math.PI * u);
      return [sign * (0.11 + 0.148 * u + 0.081 * k * Math.cos(q)), 0.033 + 0.021 * k * Math.sin(q), 0.431 + 0.429 * u];
    });
  }
  patch(40, 7, 4, (u, v) => {
    const r = 0.054 * Math.exp(-8.5 * u) + 0.012 - 0.008 * u,
      q = Math.PI * 2 * v;
    return [r * Math.cos(q), 0.075 + 0.031 * Math.cos(u * 4) + 0.112 * u * u + r * Math.sin(q), 0.507 + 2.345 * u];
  });
  patch(10, 8, 5, (u, v) => {
    const s = Math.sin(Math.PI * u);
    return [s * 0.027 * Math.cos(v * 6.283), 0.062 + 0.185 * s + 0.061 * s * Math.sin(v * 6.283), 0.359 + 0.31 * u];
  });
  const body = new T.BufferGeometry();
  body.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  body.setAttribute('layer', new T.Float32BufferAttribute(skin, 3));
  body.setIndex(facets);
  body.computeVertexNormals();
  return body;
}

export const apparentDepth = 0.72;
export interface SurfaceLight {
  sunPool: T.IUniform<T.Vector3>;
  seek: T.IUniform<number>;
}

function rayMesh(scene: T.Scene, time: T.IUniform<number>, noise: string, view: 'refracted' | SurfaceLight) {
  const sweep = { value: 0 },
    clarity = { value: 1 },
    response = { value: 0 },
    twilight = { value: 0 };
  const material = new T.ShaderMaterial({
    defines: view === 'refracted' ? { REFRACTED: 1 } : {},
    uniforms: { time, sweep, clarity, response, twilight, ...(view === 'refracted' ? {} : view) },
    side: T.DoubleSide,
    transparent: true,
    depthWrite: true,
    vertexShader: `
      attribute vec3 layer;
      uniform float sweep,time;
      varying vec3 skin,site,N;
      varying float part;
      void main(){
        vec3 p=position;
        vec3 n=normal;
        skin=p; part=layer.z;
        if(part<.5){
          // A muscular wave moves out to the flexible tips and aft.
          float v=abs(p.x)/1.367;
          float phase=sweep-1.37*v-.934*p.z;
          float bend=.548*sin(phase)+.106*sin(phase*2.+.47);
          float h=pow(v,1.726);
          p.y+=h*bend;
          p.x*=1.-v*.065*(1.-cos(2.*phase));
          p.z+=.063*h*(.5+.5*cos(phase+.673));
          n.x-=sign(p.x)*n.y*(1.265*pow(v,.726)*bend-.48*h*cos(phase));
          n.z+=n.y*.526*h*cos(phase);
        }else if(abs(part-4.)<.4){
          float t=layer.x;
          p.x+=.183*t*sin(sweep*.536-4.611*t);
          p.y+=.072*t*sin(sweep-3.176*t);
        }
        vec4 loc=modelMatrix*vec4(p,1.);
        site=loc.xyz;N=mat3(modelMatrix)*n;
        #ifdef REFRACTED
          // Project the same beating fins through the moving surface.
          // Put the image at the waterline so the gunwale still occludes it.
          vec3 water=loc.xyz;
          water.xz+=.028*vec2(sin(7.1*site.z+4.*site.x+time*1.37),cos(site.x*7.6-time*2.1+site.z));
          water.y*=${apparentDepth};
          float q=(cameraPosition.y-.086)/max(.27,cameraPosition.y-water.y);
          loc.xyz=mix(cameraPosition,water,clamp(q,.0,1.));
        #endif
        gl_Position=projectionMatrix*viewMatrix*loc;
      }
    `,
    fragmentShader:
      noise +
      `
      varying vec3 skin,site,N;
      varying float part;
      uniform float clarity,response,twilight;
      #ifndef REFRACTED
        uniform vec3 sunPool;
        uniform float seek;
      #endif
      float flecks(vec2 uv,float k){
        vec2 cell=floor(uv);
        vec2 off=vec2(hash(cell),hash(cell.yx+1.44))-.5;
        vec2 q=fract(uv)-.5+.48*off;
        float radius=.066+.136*hash(cell+4.45);
        float width=max(.025,fwidth(uv.x)+fwidth(uv.y))*.51;
        return (1.-smoothstep(radius-width,radius+width,length(q)))*step(k,hash(cell-.55));
      }
      float pearl(vec2 p,vec2 centre,float radius){
        float d=length(p-centre);
        float width=max(.0015,.62*fwidth(d));
        return (1.-smoothstep(radius-width,radius+width,d))*min(1.,radius/width);
      }
      void main(){
        vec3 n=normalize(N), eye=normalize(cameraPosition-site);
        if(dot(n,eye)<0.)n=-n;
        vec3 light=normalize(vec3(-.13,.851,-.42));
        #ifndef REFRACTED
          light=mix(light,normalize(sunPool-site),seek);
        #endif
        float sun=max(0.,dot(n,light));
        float rim=pow(max(.0,1.-abs(dot(n,eye))),3.);
        float back=smoothstep(-.14,.317,n.y);
        vec2 uv=skin.xz+vec2(.123*skin.z*skin.z,.054*skin.x);
        float cells=flecks(uv*7.4,.26)+.478*flecks(uv*15.+1.37,.674);
        float root=1.-smoothstep(.87,1.367,abs(skin.x));
        cells*=root*smoothstep(-.792,-.447,skin.z)*(1.-smoothstep(.426,.788,skin.z));
        float glint=noise2(site.xz*2.6+vec2(.24,.19)*time);
        float filaments=bell((noise2(site.xz*4.67+glint*.714+.06*time)-.469)*16.4);
        // The same three large flecks travel with the left shoulder,
        // across the waterline, in the cave and during a close swim.
        float signature=pearl(skin.xz,vec2(-.432,-.296),.042)
          +pearl(skin.xz,vec2(-.537,-.169),.038)
          +pearl(skin.xz,vec2(-.358,-.143),.034);
        float k=abs(skin.x)/1.367;
        float leading=-.647+.959*pow(k,1.337)-.051*sin(3.1*k);
        float lip=1.-smoothstep(.004,.039+fwidth(skin.z),abs(skin.z-leading));
        vec3 dark=mix(vec3(.012,.044,.071),vec3(.034,.113,.164),root);
        vec3 c=mix(vec3(.572,.718,.682),dark,back);
        if(part<1.5)c+=max(cells,1.26*signature)*vec3(.849,1.027,.939)*back;
        if(part<.5)c+=vec3(.164,.451,.479)*lip*(.27+.73*back);
        if(part<.5)c+=vec3(.149,.366,.368)*response*cells*back;
        c*=.561+.33*sun+.155*glint;
        c+=vec3(.089,.199,.172)*filaments*sun*(.236+.764*glint);
        c+=vec3(.12,.374,.418)*rim*(.43+.54*sun);
        if(abs(part-2.)<.5)c=vec3(.013,.027,.03)+.86*pow(max(.0,dot(reflect(-eye,n),light)),12.);
        if(part>2.5)c=dark+.073*rim;
        float fog=smoothstep(3.,15.,distance(cameraPosition,site));
        c=mix(c,vec3(.013,.235,.293),.616*fog);
        #ifdef REFRACTED
          // Refracted caustics and the reflected sky share the water.
          c=mix(c,vec3(.019,.362,.39),.117+.083*glint);
          c+=vec3(.119,.31,.258)*filaments*.5;
          float body=clamp(.826+.153*glint-.191*filaments,.0,1.);
          gl_FragColor=vec4(c,clarity*body);
        #else
          // At depth the moving surface light gives way to reflected
          // plankton. Keep the shoulder marks legible between strokes.
          vec3 indigo=mix(vec3(.128,.353,.381),vec3(.019,.083,.161),back);
          float edge=pow(max(0.,1.-abs(dot(n,eye))),1.82);
          float shine=clamp(.52+.21*n.y+.151*glint+.146*sin(time*.887-skin.z*3.4),.0,1.);
          indigo+=vec3(.042,.177,.323)*edge+vec3(.039,.074,.138)*filaments;
          if(part<1.5)indigo+=vec3(.568,.915,1.)*max(cells*(.236+.844*shine),signature*1.32)*back;
          if(part<.5)indigo+=vec3(.174,.612,.735)*lip*(.56+.44*shine);
          if(part>2.5)indigo=vec3(.058,.183,.239)+.11*rim;
          c=mix(c,indigo,twilight);
          // When the ray eclipses the opening, light grazes the fins
          // and leaves the pale underside in blue shadow.
          float eclipse=seek*smoothstep(.23,.94,-dot(eye,light));
          c*=mix(vec3(1.),vec3(.24,.42,.57),eclipse*(1.-.58*back));
          c+=vec3(.067,.214,.246)*eclipse*(rim+.23*filaments);
          gl_FragColor=vec4(c,clarity);
        #endif
      }
    `,
  });
  material.forceSinglePass = true;
  const ray = new T.Mesh(disc(), material);
  ray.name = 'spotted-eagle-ray';
  ray.frustumCulled = false;
  ray.renderOrder = -7;
  scene.add(ray);
  return { ray, sweep, clarity, response, twilight };
}

// Direction toward the moving animal in camera space at the waterline.
// The dry projection and the swimmer use the same angular offset, wing
// beat and bank. The physical reef takes over below the meniscus.
export const raySight = {
  starboard: (time: number) => 0.074 + 0.061 * Math.sin(time * 0.581 + 0.416),
  below: (time: number) => 0.136 + 0.022 * Math.cos(time * 0.972),
  range: 4.81,
};
const strokePhase = 0.471;
// As the eye comes round behind the tail, the leading edge lifts.
// This keeps the upper disc visible and avoids a flash of the belly.
const bankingPitch = (time: number) => 0.153 + 0.032 * Math.sin(time * 0.731);

// Seen through the sea before going over the side. Layer one is excluded
// from the inlet's planar reflection, so the animal never appears in the sky.
export function rayBelowBow(scene: T.Scene, time: T.IUniform<number>, noise: string) {
  const { ray, sweep, clarity, response } = rayMesh(scene, time, noise, 'refracted');
  ray.layers.set(1);
  ray.renderOrder = 1;
  const ease = T.MathUtils.smootherstep;
  let contact: ReturnType<typeof finContact> | undefined;
  let tapped = -100;
  let withinReach = false;
  function press(pointer: T.Vector2, camera: T.PerspectiveCamera) {
    if (!withinReach || !ray.visible) return;
    contact ??= finContact(ray);
    if (!contact(pointer, camera, sweep.value, time.value)) return false;
    tapped = time.value;
    return true;
  }
  function update(
    boat: T.Group,
    course: number,
    distance: number,
    dive: number,
    slim: number,
    aim: T.Vector3,
    guide: T.Vector3,
    reduced: boolean,
  ) {
    const age = time.value;
    const glide = ease(distance, 0.576, 1);
    const dip = ease(dive, 0, 0.488);
    const look = ease(distance, 0.603, 0.893);
    const pulse = Math.sin(age * 0.593);
    withinReach = !reduced && course > 0.04 && dive === 0;
    const lift = reduced ? 0 : Math.sin(Math.PI * ease(age - tapped, 0, 2.11)) * (1 - ease(dive, 0, 0.322));
    response.value = lift;
    sweep.value = age * 2.198 + strokePhase * glide + 0.773 * lift;
    const cove = ease(course, 0.601, 0.759);
    clarity.value = ease(course, -0.01, 0.087) * (0.894 + 0.106 * cove) * (1 - ease(dive, 0.592, 0.701));
    ray.visible = clarity.value > 0.001;
    const over = 4.17 - 1.793 * glide + (0.327 - 0.234 * dip) * pulse;
    const aside = 4.036 - 1.649 * glide + (0.175 - 0.104 * dip) * Math.cos(age * 0.436);
    ray.position.set(over + 0.791 * Math.sin(Math.PI * dip), -0.789 + 0.087 * pulse - 0.914 * dip, aside - dip * 2.291);
    ray.position.applyQuaternion(boat.quaternion).add(boat.position);
    // Circle on the far side of the silver fish. Leave that current
    // as the swimmer comes within reach of the starboard rail.
    const waiting = 1 - ease(distance, 0.738, 0.919);
    ray.position.x += (0.748 + 0.147 * Math.sin(age * 0.492)) * waiting;
    ray.position.z -= (0.49 + 0.123 * Math.cos(age * 0.372)) * waiting;
    // The ray swims ahead of the oars and banks around the headland
    // just ahead of the boat. Keep its dry position on the near side
    // of the rock until both are looking across the open cove.
    const swing = ease(course, 0.513, 0.701);
    const wave = 12.63 * course + 0.373 * age;
    const side = 2.154 - 0.904 * slim + (0.543 - 0.393 * slim) * Math.sin(wave);
    const ahead = 6.534 + 0.773 * Math.sin(9.72 * course) + 0.28 * Math.cos(age * 0.57);
    ray.position.x = T.MathUtils.lerp(boat.position.x + side + 3.34 * swing, ray.position.x, cove);
    ray.position.z = T.MathUtils.lerp(boat.position.z - ahead + 2.721 * swing, ray.position.z, cove);
    ray.position.y += (0.164 + 0.21 * Math.sin(12.17 * course + 0.143 * age)) * (1 - cove);
    guide.copy(ray.position);
    guide.y *= apparentDepth;
    ray.scale.setScalar(0.857 - 0.336 * slim);
    ray.rotation.set(
      T.MathUtils.lerp(-0.117 + 0.196 * (1 - cove), bankingPitch(age) - 0.067, dip),
      T.MathUtils.lerp(
        -0.252 * Math.cos(wave) - 1.117 * swing,
        boat.rotation.y - 1.331 + 0.429 * glide + 0.881 * dip + 0.21 * pulse,
        cove,
      ),
      0.21 * pulse + 0.194 * lift,
      'YXZ',
    );
    aim.lerp(ray.position, look * (0.756 + 0.229 * slim));
  }
  return { update, press };
}

// A tap must land on the fin that is actually there, even at the top of
// a stroke. The render geometry stays immutable. Refit only on touch.
function finContact(ray: T.Mesh<T.BufferGeometry>) {
  const probe = new T.Raycaster();
  const inverse = new T.Matrix4();
  const rest = ray.geometry.getAttribute('position');
  const layer = ray.geometry.getAttribute('layer');
  const index = ray.geometry.index;
  const vertices = Array.from({ length: rest.count }, () => new T.Vector3());
  const hit = new T.Vector3();
  return (pointer: T.Vector2, camera: T.PerspectiveCamera, sweep: number, refractedTime?: number) => {
    if (!index) return false;
    probe.setFromCamera(pointer, camera);
    ray.updateWorldMatrix(true, false);
    if (refractedTime === undefined) probe.ray.applyMatrix4(inverse.copy(ray.matrixWorld).invert());
    for (let i = 0; i < vertices.length; i++) {
      const p = vertices[i].fromBufferAttribute(rest, i);
      const part = layer.getZ(i);
      if (part === 0) {
        const span = Math.abs(p.x) / 1.367;
        const phase = sweep - 1.37 * span - 0.934 * p.z;
        const h = span ** 1.726;
        p.y += h * (0.548 * Math.sin(phase) + 0.106 * Math.sin(phase * 2 + 0.47));
        p.x *= 1 - span * 0.065 * (1 - Math.cos(2 * phase));
        p.z += 0.063 * h * (0.5 + 0.5 * Math.cos(phase + 0.673));
      } else if (part === 4) {
        const t = layer.getX(i);
        p.x += 0.183 * t * Math.sin(sweep * 0.536 - 4.611 * t);
        p.y += 0.072 * t * Math.sin(sweep - 3.176 * t);
      }
      if (refractedTime !== undefined) {
        p.applyMatrix4(ray.matrixWorld);
        const x = p.x,
          z = p.z;
        p.x += 0.028 * Math.sin(7.1 * z + 4 * x + refractedTime * 1.37);
        p.z += 0.028 * Math.cos(x * 7.6 - refractedTime * 2.1 + z);
        p.y *= apparentDepth;
      }
    }
    for (let i = 0; i < index.count; i += 3) {
      if (
        probe.ray.intersectTriangle(
          vertices[index.getX(i)],
          vertices[index.getX(i + 1)],
          vertices[index.getX(i + 2)],
          false,
          hit,
        )
      )
        return true;
    }
    return false;
  };
}

// Positions in the reef coordinate system, spaced every four percent
// from the last coral bank to the open water below the boat. The camera
// trails the bends of this path. No point depends on a projected whale,
// a particular record, or the frame in which the visitor started moving.
const course = new T.CatmullRomCurve3(
  [
    [0.14, -4.98, 14.13],
    [-0.21, -5.29, 11.62],
    [-0.55, -5.65, 9.35],
    [-0.38, -5.96, 7.06],
    [0.47, -6.46, 4.36],
    [1.49, -7.19, 1.53],
    [1.72, -8.38, -1.21],
    [0.76, -9.56, -3.74],
    [-0.59, -10.38, -5.64],
    [-1.53, -11.17, -7.21],
    [-1.11, -12.48, -8.74],
    [0.19, -14.37, -10.87],
    [1.43, -16.59, -12.92],
    [1.72, -18.69, -14.64],
    [1.4, -20.24, -15.97],
    [0.68, -21.25, -17.19],
    [-0.51, -21.88, -18.2],
    [-1.62, -22.04, -19.33],
    [-2.04, -22.27, -20.58],
    [-1.67, -22.74, -21.97],
  ].map(([x, y, z]) => new T.Vector3(x, y, z)),
  false,
  'catmullrom',
  0.48,
);

// A narrower channel keeps both fins in the portrait field of view.
export function channelWidth(aspect: number) {
  return (0.313 + 0.687 * T.MathUtils.smootherstep(aspect, 0.523, 1.428)) * Math.min(1, aspect / 0.461);
}

export function rayCourse(distance: number, out: T.Vector3) {
  const ease = T.MathUtils.smootherstep;
  course.getPoint(T.MathUtils.clamp((distance - 0.24) / 0.76, 0, 1), out);
  out.y -=
    0.34 * ease(distance, 0.34, 0.45) * (1 - ease(distance, 0.51, 0.62)) +
    1.12 * ease(distance, 0.62, 0.741) * (1 - ease(distance, 0.771, 0.895));
  return out;
}

// Integrate a smooth change of speed, so pausing, scrubbing back or
// missing a frame all put the swimmer at the same point in the channel.
function ramp(x: number, a: number, b: number) {
  if (x <= a) return 0;
  if (x >= b) return x - (a + b) / 2;
  const u = (x - a) / (b - a);
  return (b - a) * u ** 3 * (1 - 0.5 * u);
}

export function swimRun(stroke: number) {
  const t = stroke / reefPassEnd;
  return 31 * (0.55 * t + 0.45 * ramp(t, 0, 0.1) - ramp(t, 0.918, 1.316));
}

// Distances are measured forward from the last bend among the bells.
// The eye, the animal and the reef all sample this same winding slope.
export function passBend(run: number) {
  const s = T.MathUtils.smootherstep;
  return 4.63 * (s(run, 0, 12.8) - s(run, 13, 25.4)) - 1.17 * (s(run, 20, 26.5) - s(run, 26.5, 32));
}
export function passHeight(run: number) {
  return 0.64 * (ramp(run, 0, 7) - ramp(run, 21, 32));
}

// The bright opening is the end of a single underwater course. The
// swimmer reaches it first, the eye follows a stroke behind.
const toDaylight = new T.CubicBezierCurve3(
  new T.Vector3(-2.72, -9.3, -46.45),
  new T.Vector3(-3.94, -6.95, -54.15),
  new T.Vector3(0.85, -5.62, -57.43),
  new T.Vector3(1.16, 0, -59.4),
);

export function lightCourse(t: number, width: number, out: T.Vector3) {
  toDaylight.getPoint(t, out);
  out.x *= width;
  return out;
}

export function trailingStroke(stroke: number, width: number, eye: T.Vector3) {
  const s = T.MathUtils.smootherstep;
  const u = (stroke - 0.317) / 0.283;
  const t = u - ramp(u, 0.864, 1.136);
  lightCourse(t, width, eye);
  eye.x += 1.29 * width * (1 - s(t, 0, 0.83));
  eye.y += 0.77 * (1 - s(t, 0, 0.72)) - 0.21 * s(t, 0, 1);
  return eye;
}

export function guidingStroke(stroke: number, width: number, out: T.Vector3) {
  const t = (stroke - 0.26) / 0.233;
  // Flatten just beneath the surface, then take the outside of the
  // light pool to leave the swimmer a clear way up beside the boat.
  lightCourse(t - ramp(t, 0.78, 1.06), width, out);
  const s = T.MathUtils.smootherstep;
  const lift = s(stroke, 0.264, 0.359) * (1 - s(stroke, 0.346, 0.448));
  const crest = s(stroke, 0.337, 0.45);
  const bank = s(stroke, 0.438, 0.622);
  out.x += 9.8 * bank * (0.28 + 0.72 * width) - 0.51 * crest * width;
  out.y += 0.67 * lift + 0.24 * crest - 0.35 * bank;
  out.z += 0.84 * crest - 1.37 * bank;
  return out;
}

interface RayFrame {
  distance: number;
  depth: number;
  camera: T.PerspectiveCamera;
  lead: T.Vector3;
  garden: number;
  fromAir: number;
  exit: number;
  swim: number;
  stroke: number;
  ascentOffset: T.Vector3;
}

export function eagleRay(scene: T.Scene, time: T.IUniform<number>, noise: string, light: SurfaceLight) {
  const { ray, clarity, sweep, response, twilight } = rayMesh(scene, time, noise, light);
  const guide = new T.Vector3(),
    ahead = new T.Vector3(),
    behind = new T.Vector3();
  const shadow = new T.Vector4();
  const submerged = new T.Vector3();
  const ease = T.MathUtils.smootherstep;
  let tapped = -100;
  let contact: ReturnType<typeof finContact> | undefined;
  return {
    shadow,
    position: ray.position,
    press(pointer: T.Vector2, camera: T.PerspectiveCamera) {
      if (!ray.visible || clarity.value < 0.22) return false;
      contact ??= finContact(ray);
      if (!contact(pointer, camera, sweep.value)) return false;
      tapped = time.value;
      return true;
    },
    swim({ distance, depth, camera, lead, garden, fromAir, exit, swim, stroke, ascentOffset }: RayFrame) {
      const aspect = camera.aspect;
      const t = time.value;
      const slip = ease(depth, 0.009, 0.286);
      const clearReef = ease(distance, 0.222, 0.334);
      const deep = ease(depth, 0.174, 0.634);
      twilight.value = deep * (1 - 0.74 * ease(swim, 5, 33)) * (1 - ease(exit, 0.105, 0.37));
      const start = 1 - ease(fromAir, 0.609, 0.757);
      const alongHull = ease(fromAir, 0.013, 0.371);
      const age = t - tapped;
      const lean = Math.sin(Math.PI * ease(age, 0, 2.11));
      response.value = lean * (1 - alongHull);
      clarity.value = start * (1 - ease(exit, 0.365, 0.462));
      ray.visible = clarity.value > 0.002;
      if (!ray.visible) {
        shadow.w = 0;
        return;
      }
      const k = (0.512 + 0.488 * ease(aspect, 0.459, 1.439)) * Math.min(1, aspect / 0.456);
      // Bank over the dunes, fly under the roof and turn across the sun.
      // Both the gliding phase and the bank can be held at any distance.
      const pass = ease(distance, 0.0, 0.414);
      const turn = Math.sin(2 * Math.PI * pass);
      const roll = Math.sin(Math.PI * pass);
      const pose = (sweep.value =
        t * 2.198 +
        strokePhase * alongHull +
        6.52 * pass +
        slip * 3.93 +
        0.773 * lean +
        Math.max(0, distance - 0.32) * 10.6 * clearReef +
        2.9 * ease(exit, 0, 0.36));
      const x =
        0.397 -
        0.643 * Math.sin(3.046 * slip) +
        0.713 * turn +
        1.564 * ease(slip, 0.31, 0.912) +
        0.267 * Math.sin(t * 0.559) +
        0.162 * lean;
      const y =
        -4.617 -
        0.682 * ease(depth, 0, 0.112) -
        3.825 * slip +
        0.126 * Math.sin(pose - 0.627) +
        0.271 * roll -
        0.091 * turn;
      const z =
        11.205 +
        garden -
        11.827 * slip -
        1.031 * Math.sin(Math.PI * slip) -
        1.326 * start +
        (0.513 + 0.639 * k) * roll +
        0.242 * Math.cos(0.536 * t);
      ray.position.set(k * x, y, z);
      // Swim clear of the hull toward the sunlit mouth of the cave.
      if (alongHull > 0) {
        const { range, starboard, below } = raySight;
        submerged.set(range * k * starboard(t), -range * below(t), -range);
        submerged.applyQuaternion(camera.quaternion).add(camera.position);
        ray.position.lerp(submerged, alongHull);
      }
      ray.scale.setScalar(k * (1.074 - 0.217 * alongHull) * (1 + 0.183 * (1 - k) * alongHull));
      ray.rotation.set(
        -0.251 + 0.205 * roll - 0.121 * Math.sin(slip * 3) + 0.048 * Math.sin(pose * 0.937),
        0.301 -
          0.94 * ease(slip, 0.077, 0.754) +
          0.116 * Math.cos(0.559 * t) -
          0.457 * Math.cos(2 * Math.PI * pass) * roll,
        -0.069 +
          0.214 * Math.sin(t * 0.577 + slip * 3.91) -
          0.237 * ease(slip, 0.17, 0.63) +
          0.194 * lean +
          0.281 * turn,
        'YXZ',
      );
      if (clearReef > 0) {
        // The animal banks before the lens swings. Sample either side
        // along the course rather than differentiating the last frame:
        // reverse, pause and a direct deep link all have the same pose.
        guide.copy(lead);
        rayCourse(distance + 0.023, ahead);
        rayCourse(distance - 0.023, behind);
        const delta = ahead.sub(behind);
        const gradient = Math.atan2(delta.y, Math.max(0.01, -delta.z));
        const heading = Math.atan2(-delta.x, Math.max(0.01, -delta.z));
        const drift = Math.sin(t * 0.559 + distance * 3.21);
        const compact = channelWidth(aspect);
        guide.x = guide.x * compact + k * (0.204 * drift + 0.146 * lean);
        guide.y += 0.112 * Math.sin(pose - 0.627) + 0.096 * Math.sin(0.521 * t + distance * 7.16);
        guide.z += 0.124 * Math.cos(0.536 * t + distance * 6.74);
        const wing = 0.117 * Math.sin(t * 0.577 + 1.95) + 0.232 * Math.sin(16.6 * distance + 0.97);
        let pitch = 0.139 * gradient + 0.084 + 0.052 * Math.sin(pose * 0.87);
        let yaw = 0.79 * heading * (0.68 + 0.32 * k) + 0.085 * Math.cos(0.559 * t + 3.71 * distance);
        let bank = wing + 0.16 * lean;
        if (swim > 0) {
          const follow = ease(swim, 0, 4) * (1 - ease(exit, 0.014, 0.153));
          const heading = (passBend(swim + 0.8) - passBend(swim - 0.8)) * compact;
          const climb = passHeight(swim + 0.8) - passHeight(swim - 0.8);
          const turn = passBend(swim + 2.1) + passBend(swim - 2.1) - 2 * passBend(swim);
          yaw = T.MathUtils.lerp(yaw, -Math.atan2(heading, 1.6) + 0.055 * drift, follow);
          pitch += follow * (Math.atan2(climb, 1.6) - 0.074);
          bank -= follow * (0.38 * turn + 0.19 * heading);
        }
        if (stroke > 0.239) {
          const steer = ease(stroke, 0.239, 0.32);
          const course = guidingStroke(stroke, compact, submerged);
          course.x += k * (0.152 * drift + 0.116 * lean);
          course.y += 0.096 * Math.sin(pose - 0.627);
          guide.lerp(course, steer);
          guidingStroke(stroke + 0.02, compact, ahead);
          guidingStroke(stroke - 0.02, compact, behind);
          const path = ahead.sub(behind);
          const bearing = Math.atan2(-path.x, -path.z);
          const incline = Math.atan2(path.y, Math.hypot(path.x, path.z));
          yaw = T.MathUtils.lerp(yaw, bearing + 0.046 * drift, steer);
          pitch = T.MathUtils.lerp(pitch, incline + 0.051 * Math.sin(pose), steer);
          bank = T.MathUtils.lerp(bank, wing - 0.32 * Math.sin(2 * incline) - 0.48 * ease(stroke, 0.45, 0.546), steer);
        } else if (exit > 0) {
          const rise = ease(exit, 0.002, 0.216);
          const peel = ease(exit, 0.219, 0.388);
          const turn = ease(exit, 0.003, 0.207);
          // Level off below the keel before banking away. On a narrow
          // lens the whole hull spans the channel, so swim farther under it.
          const underKeel = (1.25 - 0.25 * compact) * ease(exit, 0.174, 0.351);
          guide.add(ascentOffset);
          guide.x += compact * (1.11 * turn + 7.473 * peel);
          guide.y += rise * 5.872 - peel * 1.423 - 0.762 * underKeel;
          guide.z += 3.514 * rise - 1.842 * peel - 1.281 * underKeel;
          pitch += 1.391 * rise - 1.03 * peel - 0.25 * underKeel;
          yaw -= 0.096 * turn + 1.224 * ease(exit, 0.197, 0.34);
          bank += 0.246 * Math.sin(Math.PI * turn) - 0.588 * peel;
        }
        ray.position.lerp(guide, clearReef);
        ray.rotation.set(
          T.MathUtils.lerp(ray.rotation.x, pitch, clearReef),
          T.MathUtils.lerp(ray.rotation.y, yaw, clearReef),
          T.MathUtils.lerp(ray.rotation.z, bank, clearReef),
          'YXZ',
        );
      }
      if (alongHull > 0) {
        const bank = 0.21 * Math.sin(t * 0.593);
        ray.rotation.x = T.MathUtils.lerp(ray.rotation.x, bankingPitch(t), alongHull);
        ray.rotation.y = T.MathUtils.lerp(ray.rotation.y, 0.174 + bank, alongHull);
        ray.rotation.z = T.MathUtils.lerp(ray.rotation.z, bank, alongHull);
      }
      shadow.set(ray.position.x, ray.position.y, ray.position.z, k * clarity.value);
    },
  };
}
