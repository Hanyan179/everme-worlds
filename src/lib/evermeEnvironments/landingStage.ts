// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { GLSL_NOISE } from './climate';
import { RoomFurniture, type XYZ } from './roomGeometry';
import { launchLights } from './launchLights';

const start = new T.Vector3(4.32, -0.637, 16.924);
const corner = new T.Vector3(6.649, -0.674, 22.798);
const head = new T.Vector3(8.598, -0.674, 22.314);
const heading = Math.atan2(corner.x - start.x, corner.z - start.z);
const plankCount = 35;

// A narrow cedar finger pier connects the third step to the stern. Its
// bright cap lights and the small floats between them are visible both
// on the outward approach and, from the other side, on the last stroke.
export function landingStage(root: T.Group, boat: T.Group, day: T.IUniform<number>) {
  launchLights(boat);
  const frame = new RoomFurniture();
  const wood = frame.finish(0x725442, 0.823);
  const cleat = frame.finish(0x857f70, 0.428, 0.58);
  const band = frame.finish(0x313239, 0.542, 0.396);
  const rope = frame.finish(0xbaa584, 0.831);
  const floats = frame.finish(0xb7ccc3, 0.661);
  const lit = frame.own(new T.MeshBasicMaterial({ color: new T.Color(1.49, 0.686, 0.183) }));
  const at = (ratio: number, side: number): XYZ => [
    T.MathUtils.lerp(start.x, corner.x, ratio) + Math.cos(heading) * side,
    T.MathUtils.lerp(start.y, corner.y, ratio),
    T.MathUtils.lerp(start.z, corner.z, ratio) - Math.sin(heading) * side,
  ];
  const planks = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.ShaderMaterial({
      uniforms: { day },
      vertexShader: `varying vec3 local,normalW,at;varying float board;
    void main(){
      vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
      at=w.xyz; board=float(gl_InstanceID);
      normalW=normalize(mat3(instanceMatrix)*normal);
      local=position;
      gl_Position=projectionMatrix*viewMatrix*w;
    }`,
      fragmentShader:
        GLSL_NOISE +
        `
    varying vec3 local,normalW,at;varying float board;
    uniform float day;
    void main(){
      float seed=evHash21(vec2(board,18.921));
      vec2 p=vec2(local.x*3.96,local.z*16.42+seed*34.);
      float broad=evNoise2(p+2.*evNoise2(p*.482));
      float grain=evNoise2(p*vec2(.52,5.6)+broad*2.23);
      vec3 c=mix(vec3(.096,.041,.023),vec3(.408,.221,.114),.26*seed+.34*grain+.314*broad);
      float screw=length(vec2((abs(local.x)-.421)*9.,abs(local.z)-.227));
      float worn=smoothstep(.409,.493,abs(local.z));
      float side=min(1.,.48+.54*normalW.y);
      c*=side*(.892+.166*worn);
      c=mix(c,vec3(.121,.132,.139),1.-smoothstep(.028,.063,screw));
      float oblique=pow(1.-max(.0,dot(normalW,normalize(cameraPosition-at))),3.);
      c+=vec3(.091,.105,.136)*oblique*normalW.y*(.383+grain);
      float glow=exp(-4.7*abs(abs(local.x)-.451))*pow(.5+.5*cos(board*.594),13.);
      gl_FragColor=vec4(c*(.254+.804*day)+vec3(.163,.071,.018)*glow,1.);
    }`,
    }),
    plankCount + 10,
  );
  const pose = new T.Object3D();
  for (let j = 0; j < plankCount + 10; j++) {
    const across = j >= plankCount;
    const t = across ? (j - plankCount + 0.5) / 10 : (j + 0.5) / plankCount;
    if (across) pose.position.lerpVectors(corner, head, t);
    else pose.position.lerpVectors(start, corner, t);
    pose.rotation.y = across ? Math.PI * 0.5 + 0.243 : heading;
    pose.scale.set(across ? 1.553 : 1.57, 0.094, across ? 0.191 : 0.173);
    pose.updateMatrix();
    planks.setMatrixAt(j, pose.matrix);
  }
  root.add(planks);
  frame.box([corner.x, corner.y - 0.126, corner.z], [1.693, 0.159, 1.643], wood).rotation.y = heading;
  const beam = (a: T.Vector3, b: T.Vector3, turn: number, width: number, offset: number) => {
    frame.box(
      [
        (a.x + b.x) * 0.5 + Math.cos(turn) * offset,
        (a.y + b.y) * 0.5 - 0.157,
        (a.z + b.z) * 0.5 - Math.sin(turn) * offset,
      ],
      [0.141, 0.237, a.distanceTo(b) + 0.051],
      wood,
    ).rotation.y = turn;
    frame.box(
      [
        (a.x + b.x) * 0.5 + Math.cos(turn) * offset,
        (a.y + b.y) * 0.5 - 0.292,
        (a.z + b.z) * 0.5 - Math.sin(turn) * offset,
      ],
      [0.157, 0.053, a.distanceTo(b) + 0.036],
      band,
    ).rotation.y = turn;
    for (const f of [0.16, 0.5, 0.84]) {
      const x = T.MathUtils.lerp(a.x, b.x, f) + Math.cos(turn) * offset;
      const z = T.MathUtils.lerp(a.z, b.z, f) - Math.sin(turn) * offset;
      frame.rod([x, -1.367, z], [x, -0.752, z], 0.093, wood);
    }
    if (width > 0)
      frame.box(
        [(a.x + b.x) * 0.5, -0.962, (a.z + b.z) * 0.5],
        [width, 0.368, a.distanceTo(b) - 0.123],
        band,
      ).rotation.y = turn;
  };
  const pile = (x: number, y: number, z: number, illuminated: boolean) => {
    frame.rod([x, -1.98, z], [x, y + 0.456, z], 0.071, wood);
    for (const level of [-0.21, 0.263, 0.33]) frame.rod([x, y + level, z], [x, y + level + 0.034, z], 0.076, band);
    frame.rod([x, y + 0.376, z], [x, y + 0.48, z], 0.075, illuminated ? lit : cleat);
    frame.rod([x, y + 0.482, z], [x, y + 0.506, z], 0.084, band);
  };
  for (const side of [-1, 1]) {
    beam(start, corner, heading, side < 0 ? 1.12 : 0, side * 0.668);
    beam(corner, head, Math.PI * 0.5 + 0.243, 0, side * 0.691);
    for (let i = 0; i <= 3; i++) {
      const a = at(i / 3, 0.744 * side);
      pile(...a, i % 2 === 1);
      if (i === 3) continue;
      const b = at((i + 1) / 3, 0.744 * side);
      frame.wire(
        [
          [a[0], a[1] + 0.337, a[2]],
          [(a[0] + b[0]) / 2, a[1] + 0.144, (a[2] + b[2]) / 2],
          [b[0], b[1] + 0.337, b[2]],
        ],
        0.014,
        rope,
        frame.group,
        12,
      );
    }
    const x = head.x - 0.224 + side * 0.165,
      z = head.z + 0.042 + side * 0.671;
    pile(x, head.y, z, true);
    frame.rod([x + 0.14, -1.247, z], [x + 0.14, -0.746, z], 0.079, floats);
    frame.rod([x + 0.14, -0.804, z], [x + 0.14, -0.767, z], 0.081, band);
    frame.rod([x - 0.176, -0.64, z - side * 0.138], [x - 0.176, -0.523, z - side * 0.138], 0.026, cleat);
    frame.rod([x - 0.266, -0.524, z - side * 0.138], [x - 0.086, -0.524, z - side * 0.138], 0.021, cleat);
  }
  frame.batch();
  root.add(frame.group);

  // The painter slackens and slips back to the bollard before cast-off.
  // Sample a catenary in the moving boat's actual coordinate frame.
  const n = 16;
  const line = new T.InstancedMesh(new T.CylinderGeometry(0.016, 0.016, 1, 7), rope, n);
  line.name = 'launch-painter';
  line.instanceMatrix.setUsage(T.DynamicDrawUsage);
  line.frustumCulled = false;
  root.add(line);
  const post = new T.Vector3(head.x - 0.076, head.y + 0.324, head.z + 0.713);
  const stern = new T.Vector3(),
    last = new T.Vector3(),
    point = new T.Vector3(),
    normal = new T.Vector3(),
    up = new T.Vector3(0, 1, 0);
  return (depart: number, arrive?: number) => {
    const tied =
      arrive === undefined
        ? 1 - T.MathUtils.smootherstep(depart, 0.132, 0.249)
        : T.MathUtils.smootherstep(arrive, 0.912, 0.992);
    line.visible = tied > 0.002;
    if (!line.visible) return;
    stern.set(-2.27, 0.499, 0.512);
    boat.localToWorld(stern);
    last.copy(post);
    for (let i = 0; i < n; i++) {
      const u = (tied * (i + 1)) / n;
      point.lerpVectors(post, stern, u);
      point.y -= 0.183 * Math.sin(Math.PI * u) * tied + 0.19 * Math.sin(Math.PI * tied) * u;
      pose.position.lerpVectors(last, point, 0.5);
      normal.subVectors(point, last);
      pose.scale.set(1, normal.length() + 0.004, 1);
      pose.quaternion.setFromUnitVectors(up, normal.normalize());
      pose.updateMatrix();
      line.setMatrixAt(i, pose.matrix);
      last.copy(point);
    }
    line.instanceMatrix.needsUpdate = true;
  };
}
