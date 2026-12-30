// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { harborGlass } from './harborGlass';
import { GLSL_NOISE } from './climate';
import { random, smooth } from './landscapes/common';

type XYZ = [number, number, number];
export type BuildPart = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: XYZ,
  kind?: number,
  turn?: number,
) => void;

// Fine seed heads repeat the colour of the grass on the hillside.
// The three planters are aligned with the stonework, well outside the
// path into the house. A single strip mesh serves all three elevations.
export function seaOats(parent: T.Group, clock: T.IUniform<number>, day: T.IUniform<number>) {
  const r = random(17031);
  const roots: number[] = [];
  function sow(x: number, y: number, z: number, width: number, height: number, clumps: number) {
    for (let i = 0; i < clumps; i++) {
      const u = i / clumps;
      const base = x + width * (u - 0.48) + 0.21 * r();
      const bed = z + (r() - 0.5) * 0.63;
      const rise = height * (0.773 + 0.364 * r());
      for (let j = 0; j < 13; j++) {
        roots.push(base + r() * 0.21, y, bed + r() * 0.18, rise * (0.514 + 0.537 * r()), r(), r());
      }
    }
  }
  for (const side of [-1, 1]) {
    sow(8.29 * side, 0.431, 11.566, 4.526, 1.286, 26);
    sow(side * 9.031 - 1.36, 0.139, 14.994, 6.213, 0.871, 29);
    sow(side * 6.823, 6.274, 8.83, 5.221, 1.09, 22);
  }
  const data = new T.InstancedInterleavedBuffer(new Float32Array(roots), 6);
  const strip = new T.PlaneGeometry(1, 1, 1, 9);
  const meadow = new T.InstancedBufferGeometry();
  meadow.setAttribute('position', strip.getAttribute('position'));
  meadow.setAttribute('root', new T.InterleavedBufferAttribute(data, 3, 0));
  meadow.setAttribute('seed', new T.InterleavedBufferAttribute(data, 3, 3));
  meadow.setIndex(strip.index);
  meadow.instanceCount = roots.length / 6;
  const blades = new T.Mesh(
    meadow,
    new T.ShaderMaterial({
      uniforms: { clock, day },
      side: T.DoubleSide,
      vertexShader: `attribute vec3 root,seed;uniform float clock,day;
      centroid varying vec3 hue;
      void main(){
        float h=position.y+.5;
        float feather=step(.652,seed.z)*smoothstep(.634,.776,h)*(1.-smoothstep(.846,1.,h));
        float wind=.14*sin(clock*1.14+root.x*1.07+.71*root.z)+.042*sin(clock*2.179+seed.z*11.);
        vec2 arc=vec2(.182+wind+.69*(seed.y-.5),.56*(seed.z-.5));
        vec3 p=root;
        p.xz+=arc*h*h;
        p.y+=seed.x*h*(1.-.319*dot(arc,arc)*h);
        vec2 toEye=normalize(cameraPosition.xz-p.xz+vec2(.001));
        p.xz+=vec2(toEye.y,-toEye.x)*position.x*(.013+.035*feather);
        float morning=smoothstep(.06,.286,day);
        hue=mix(vec3(.013,.035,.011),vec3(.297,.207,.058),h*seed.y);
        hue=mix(hue,vec3(1.183,.642,.277)*(.253+.58*seed.y+.17*wind),feather);
        hue*=mix(.178,1.,morning)*(.51+.49*h);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `centroid varying vec3 hue;void main(){gl_FragColor=vec4(hue,1.);}`,
    }),
  );
  blades.frustumCulled = false;
  parent.add(blades);
}

// The corner facing the train is the landward side of the house. A short
// run of steps connects the platform, garden, terrace and writing room.
export function terrace(add: BuildPart) {
  const r = random(23712);
  const basalt: XYZ = [0.036, 0.043, 0.059],
    cedar: XYZ = [0.143, 0.068, 0.031],
    glass: XYZ = [0.009, 0.024, 0.057],
    bronze: XYZ = [0.084, 0.075, 0.058],
    dark: XYZ = [0.012, 0.016, 0.019],
    moon: XYZ = [0.097, 0.124, 0.165];
  const light: XYZ = [1.257, 0.573, 0.191],
    shade: XYZ = [0.34, 0.143, 0.062],
    amber: XYZ = [0.716, 0.316, 0.126];
  // Broad natural stone at the waterline. Each tread has a warm return
  // under the lip. The light never covers an entire vertical face.
  add(-1.18, -1.21, 10.24, 28.23, 1.87, 10.37, basalt);
  add(-2.2, -0.572, 13.7, 24.21, 0.362, 3.79, moon);
  add(-1.8, -0.254, 13.487, 24.181, 0.409, 3.734, cedar, 4);
  for (let i = 0; i < 6; i++) {
    const y = -0.119 - i * 0.184,
      z = 15.61 + i * 0.368;
    const x = 1.231 - 0.41 * i;
    const width = 7.09 + 1.64 * i;
    add(x, y - 0.23, z, width, 0.403, 0.643, basalt);
    add(x, y, z, width + 0.178, 0.074, 0.702, moon);
    for (const sign of [-1, 1])
      add(x + sign * (width * 0.5 - 0.374), y - 0.079, z + 0.331, 0.473, 0.021, 0.024, shade, 2);
  }
  for (const sign of [-1, 1]) {
    for (let j = 0; j < 12; j++) {
      const x = sign * (4.616 + 0.614 * j) - 1.01;
      if (sign > 0 && j > 9) continue;
      add(x, -0.109, 15.09, 0.611, 0.128, 1.947, bronze);
    }
    const x = 9.113 * sign - 1.19;
    add(x, 0.034, 14.969, 6.672, 0.172, 1.662, basalt);
    add(x, 0.126, 15.73, 6.87, 0.12, 0.178, moon);
    for (let j = 0; j < 6; j++) {
      add(x - 2.74 + 1.11 * j, 0.176, 15.863, 0.209, 0.129, 0.106, shade, 2);
    }
    // The last bay on the station side opens onto the stair landing.
    const spans = sign < 0 ? 4 : 5;
    for (let j = 0; j <= spans; j++) {
      const post = sign * (6.3 + j * 1.18) - 1.534;
      add(post, 0.591, 13.707, 0.032, 1.308, 0.06, bronze);
      add(post, 1.255, 13.707, 0.057, 0.064, 0.068, light, 2);
    }
    add(sign * (6.3 + spans * 0.59) - 1.534, 1.24, 13.707, spans * 1.18 + 0.068, 0.048, 0.048, bronze);
  }
  add(-12.472, -0.152, 8.37, 3.468, 0.466, 13.31, bronze);
  for (let i = 0; i < 5; i++) {
    add(-13.682 + 0.481 * i, -0.196 + 0.047 * i, 12.441, 0.583, 0.121, 3.078, moon);
    add(-13.969 + 0.481 * i, -0.139 + 0.047 * i, 12.441, 0.031, 0.015, 2.926, light, 2);
  }
  // Shelves are scenery. No invented book titles or personal history.
  add(-7.79, 2.06, -4.181, 4.875, 4.12, 0.851, cedar);
  const bindings: XYZ[] = [
    dark,
    glass,
    cedar,
    bronze,
    [0.28, 0.119, 0.06],
    [0.221, 0.254, 0.267],
    [0.372, 0.278, 0.141],
  ];
  for (let j = 0; j < 6; j++) {
    const y = 0.36 + j * 0.598;
    add(-7.79, y, -3.523, 4.782, 0.064, 0.81, bronze);
    add(-7.79, y + 0.51, -3.406, 4.632, 0.037, 0.046, j % 2 ? amber : shade, 2);
    let x = -10.13;
    while (x < -5.77) {
      const h = 0.232 + r() * 0.237,
        w = 0.075 + r() * 0.099;
      add(x, y + h * 0.5 + 0.032, -3.337, w, h, 0.332, bindings[Math.floor(r() * bindings.length)], 2);
      if (r() > 0.721) add(x, y + 0.079, -3.151, w, 0.018, 0.011, shade, 2);
      x += w + 0.009 + (r() < 0.058 ? 0.262 : 0);
    }
  }
  add(-7.79, 4.373, -3.619, 4.994, 0.134, 1.059, bronze);
  add(-7.79, 4.23, -3.319, 4.838, 0.051, 0.072, amber, 2);
  for (const x of [-10.161, -8.631, -7.091, -5.48]) add(x, 2.085, -3.542, 0.061, 4.136, 0.91, cedar);
}

// A pair of glazed doors run in opposite tracks. Reflection and brass
// mullions stay on the moving leaves rather than sliding across the image.
export function slidingDoors(group: T.Group, clock: T.IUniform<number>, day: T.IUniform<number>) {
  const doors: { mesh: T.Mesh; sign: number }[] = [];
  const panel = new T.PlaneGeometry(6.947, 5.134);
  const glass = harborGlass(clock, day, true);
  for (const sign of [-1, 1]) {
    const mesh = new T.Mesh(panel, glass);
    mesh.renderOrder = 7;
    group.add(mesh);
    doors.push({ mesh, sign });
  }
  return (height: number) => {
    const open = 1 - smooth(0.291, 0.563, height);
    for (const { mesh, sign } of doors) {
      mesh.position.set(sign * (3.474 + open * 6.879), 2.578, 8.179);
      mesh.visible = height > 0.275;
    }
  };
}

export function breakwater(group: T.Group, clock: T.IUniform<number>, day: T.IUniform<number>) {
  const r = random(9011);
  const placements: { x: number; z: number; size: number }[] = [];
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 197; i++) {
      const u = r(),
        breadth = r() - 0.5,
        west = Number(sign < 0);
      const x = sign * (7.43 + 5.87 * Math.sin(u * 1.83) + 1.39 * breadth) - 0.612;
      const z = 8.77 + 7.76 * Math.cos(u * 1.83) + breadth * 2.41 + west * 0.142;
      const size = 0.198 + r() ** 2 * 0.983;
      placements.push({ x, z, size });
    }
    if (sign < 0)
      for (let i = 0; i < 94; i++) {
        const z = 7.9 + r() * 14.76;
        const x = sign * (14.73 + 0.387 * Math.sin(z * 0.63) + 0.384 * (r() - 0.5));
        placements.push({ x, z, size: 0.21 + r() * 0.78 });
      }
  }
  // Weathered return below the eastern glass wall, where the terrace
  // meets the tide. The last ledges extend beyond the concrete footing.
  for (let i = 0; i < 109; i++) {
    const t = r() * 0.5 * Math.PI;
    placements.push({
      x: 10.86 + 2.31 * Math.sin(t) + 0.197 * r(),
      z: 11.962 + 3.591 * Math.cos(t) + 0.627 * r(),
      size: 0.361 + r() * 0.582,
    });
  }
  const basalt = new T.IcosahedronGeometry(1, 1);
  const v = basalt.attributes.position;
  for (let i = 0; i < v.count; i++) {
    const x = v.getX(i),
      y = v.getY(i),
      z = v.getZ(i);
    const k = 0.892 + 0.174 * Math.cos(8.12 * x + 13.63 * z + 2.73 * y);
    v.setXYZ(i, k * x - 0.081 * y + 0.044 * z, Math.tanh(1.64 * y) * 0.788, 0.893 * k * z - 0.175 * y);
  }
  const rocks = new T.InstancedMesh(
    basalt,
    new T.ShaderMaterial({
      uniforms: { clock, day },
      vertexShader: `varying vec3 n,P;varying float shade;
     void main(){
       vec4 w=instanceMatrix*vec4(position,1.);
       P=w.xyz;
       n=normalize(mat3(instanceMatrix)*normal);
       shade=instanceColor.x;
       gl_Position=projectionMatrix*viewMatrix*w;
     }`,
      fragmentShader:
        GLSL_NOISE +
        `varying vec3 n,P;varying float shade;uniform float clock,day;
     void main(){
       vec3 plane=normalize(cross(dFdx(P),dFdy(P)));
       vec3 N=normalize(mix(normalize(n),plane,.401));
       vec3 eye=normalize(cameraPosition-P);
       vec3 light=normalize(vec3(.61,.76,-.37));
       float layer=P.y-.148*P.x+.046*P.z;
       float coarse=evFbm3(P*vec3(1.91,4.27,2.11));
       float grains=evNoise3(P*17.671+.689*coarse);
       float mica=evNoise3(P*87.914+grains);
       float cut=evNoise2(vec2(.737*P.x+.49*P.z,layer)*vec2(5.3,26.31)+coarse);
       float surf=evNoise2(P.xz*vec2(1.01,3.796)+clock*.379);
       float y=P.y+1.23+.076*(surf-.49);
       float wet=1.-smoothstep(.059,.397,y+.18*grains);
       vec3 normal=normalize(N+vec3(.241*(grains-.52),.412*(coarse-.416)+.286*(cut-.49),.29*(mica-.47)));
       float sun=clamp(dot(normal,light)+.12,0.,1.);
       float cap=smoothstep(.087,.871,normal.y);
       float ambient=.413+.331*cap+.628*sun;
       vec3 c=mix(vec3(.042,.052,.069),vec3(.291,.213,.158),.372*shade+.248*coarse+.28*cut);
       c*=ambient*(.374+.421*coarse+.387*grains+.19*mica);
       c+=vec3(.101,.108,.048)*smoothstep(.49,.73,coarse*.89+grains*.198)*cap;
       c*=.27+.837*day;
       c=mix(c,c*vec3(.178,.314,.513)+vec3(.01,.023,.034)*cap,wet);
       float reflected=pow(max(.0,dot(reflect(-light,normal),eye)),22.);
       c+=vec3(.389,.376,.301)*reflected*(.13+.87*wet);
       c+=vec3(.193,.272,.237)*exp(-abs(y-.023)*33.)*(.426+.461*surf);
       c+=vec3(.114,.052,.014)*cap*exp(-abs(P.z-15.11)*1.848);
       gl_FragColor=vec4(c,1.);
     }`,
    }),
    placements.length,
  );
  const pose = new T.Object3D();
  for (const [i, { x, z, size }] of placements.entries()) {
    // Keep the stonework under the platform's paving.
    const track = x < -13.41 && z > 6.2 && z < 19;
    pose.position.set(x, (track ? -1.926 : -1.296) + r() * 0.36, z);
    pose.scale.set(size * 1.08, size * (0.637 + 0.456 * r()), size * (0.823 + 0.481 * r()));
    pose.rotation.set(0.79 * r(), r() * 6.28, r() * 0.181);
    pose.updateMatrix();
    rocks.setMatrixAt(i, pose.matrix);
    rocks.setColorAt(i, new T.Color(r(), 0, 0));
  }
  group.add(rocks);
}
