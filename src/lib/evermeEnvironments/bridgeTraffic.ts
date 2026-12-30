// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bridgeDeck, bridgePath, bayRise } from './baySpan';
import { random } from './landscapes/common';

// A car is only a few pixels long from the bridge camera. Keep the
// windscreen and roof, then render the four lamps as subpixel lights.
export function bridgeTraffic(group: T.Group, day: T.IUniform<number>, visibility: T.IUniform<number>) {
  const glass = new T.BoxGeometry(0.69, 0.197, 0.381);
  const v = glass.attributes.position;
  for (let i = 0; i < v.count; i++) {
    if (v.getY(i) > 0) v.setXYZ(i, v.getX(i) * 0.649, v.getY(i), v.getZ(i) * 0.87);
  }
  glass.computeVertexNormals();
  const pieces = [
    new T.BoxGeometry(0.96, 0.047, 0.437).translate(0, 0.021, 0),
    new T.BoxGeometry(0.962, 0.24, 0.425).translate(0, 0.215, 0),
    glass.translate(-0.046, 0.434, 0),
    new T.BoxGeometry(0.445, 0.053, 0.334).translate(-0.046, 0.558, 0),
    ...[-0.305, 0.305].map((x) =>
      new T.CylinderGeometry(0.087, 0.087, 0.461, 8).rotateX(Math.PI / 2).translate(x, 0.091, 0),
    ),
  ];
  const shells = mergeGeometries(pieces);
  for (const g of pieces) g.dispose();
  const seed = random(328043);
  // Use arc length, including the bend beyond the tower. Moving by X
  // alone would more than double the traffic speed on the return curve.
  const road = new T.CatmullRomCurve3(
    Array.from({ length: 167 }, (_, i) => {
      const x = i - 45;
      return new T.Vector3(x, bridgeDeck(x) * bayRise, bridgePath(x));
    }),
  );
  const length = road.getLength();
  const position = new T.Vector3();
  const lane = 46;
  const speeds = [2.57, 2.09, -2.81, -2.31];
  const total = speeds.length * lane;
  const body = new T.InstancedMesh(
    shells,
    new T.ShaderMaterial({
      uniforms: { day, visibility },
      transparent: true,
      vertexShader: `varying vec3 paint;
      uniform float day;
      void main(){
        vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
        vec3 n=normalize(mat3(modelMatrix*instanceMatrix)*normal);
        float shiny=pow(max(0.,dot(reflect(normalize(w.xyz-cameraPosition),n),normalize(vec3(-.2,.09,-1.)))),12.);
        float pane=step(.3355,position.y)*(1.-step(.534,position.y));
        paint=mix(instanceColor,vec3(.041,.072,.091),pane)*(.298+.23*n.y+.314*day);
        paint+=vec3(.61,.347,.159)*shiny*(.39+.61*pane);
        if(position.y<.085||abs(position.z)>.221)paint=vec3(.011,.014,.019);
        gl_Position=projectionMatrix*viewMatrix*w;
      }`,
      fragmentShader: `uniform float visibility;varying vec3 paint;
      void main(){gl_FragColor=vec4(paint,visibility);}`,
    }),
    total,
  );
  const offset = new Float32Array(total);
  const tint = [0xf4dec2, 0x3c4a55, 0x373e4d, 0xa75136, 0xbcc1c6, 0x8c9698];
  for (let i = 0; i < total; i++) {
    offset[i] = ((i % lane) + seed() * 0.774) / lane;
    body.setColorAt(i, new T.Color(tint[Math.floor(seed() * tint.length)]));
  }
  const lamps = new T.BufferGeometry();
  const points = new T.BufferAttribute(new Float32Array(4 * total * 3), 3).setUsage(T.DynamicDrawUsage);
  lamps.setAttribute('position', points);
  const lights = new T.Points(
    lamps,
    new T.ShaderMaterial({
      uniforms: { day, visibility },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `uniform float day; varying vec3 beam;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        float tail=step(2.,mod(float(gl_VertexID),4.));
        beam=mix(vec3(4.7,3.14,1.72),vec3(3.4,.094,.012),tail);
        beam*=(1.-.79*day)*smoothstep(.09,.76,34./max(1.,-p.z));
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(143./max(1.,-p.z),1.8,10.);
      }`,
      fragmentShader: `uniform float visibility;varying vec3 beam;
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(beam,visibility*(exp(-18.*d)+.071*exp(-6.9*d)));
      }`,
    }),
  );
  body.name = 'bay-traffic';
  body.frustumCulled = lights.frustumCulled = false;
  body.renderOrder = -3;
  lights.renderOrder = -1;
  body.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(body, lights);
  const matrix = new T.Matrix4();
  const size = new T.Vector3(0.428, 0.518, 0.421);
  let previous = -Infinity;
  return (seconds: number) => {
    if (seconds === previous) return;
    previous = seconds;
    for (let i = 0; i < total; i++) {
      // Fixed stagger within each lane prevents overtaking. Both ends
      // of the loop are out of sight, behind their respective hills.
      const route = Math.floor(i / lane);
      const sign = Math.sign(speeds[route]);
      const at = offset[i] + (seconds * speeds[route]) / length;
      road.getPointAt(at - Math.floor(at), position);
      const x = position.x;
      const h = position.y / bayRise + 0.076;
      const z = position.z + sign * (route % 2 ? 0.645 : 0.216);
      const bearing = Math.atan2(bridgePath(x + 0.5) - bridgePath(x - 0.5), 1);
      const dx = Math.cos(bearing) * sign,
        dz = Math.sin(bearing) * sign;
      matrix
        .makeRotationY(sign > 0 ? -bearing : Math.PI - bearing)
        .scale(size)
        .setPosition(x, h, z);
      body.setMatrixAt(i, matrix);
      for (let j = 0; j < 4; j++) {
        const end = j < 2 ? 0.217 : -0.217;
        const side = j % 2 ? 0.062 : -0.062;
        points.setXYZ(i * 4 + j, x + dx * end - dz * side, h + 0.136, z + dz * end + dx * side);
      }
    }
    body.instanceMatrix.needsUpdate = true;
    points.needsUpdate = true;
  };
}
