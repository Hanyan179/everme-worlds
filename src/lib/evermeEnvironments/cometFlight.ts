import * as THREE from 'three';
import { type CometFleet, type PointAtShuttle } from '@/lib/cometFleet';
import { createProjectShuttle, projectSeed, type OpticalUniforms } from './projectWake';

const desktopLanes = [
  [3.15, -1.45, 0.57],
  [5.13, 0.62, -0.83],
  [6.18, -2.58, 0.25],
  [8.28, -0.57, -1.06],
];
const phoneLanes = [
  [1.97, -1.52, 0.44],
  [3.57, 0.02, -0.54],
  [3.28, -3.24, 0.21],
  [5.11, -1.85, -0.76],
];

/** Sample the same flight path a little later for each escort, then bank into its own slipstream. */
export function flyShuttle(group: THREE.Object3D, slot: number, seed: number, time: number, narrow: boolean) {
  const [x, y, z] = (narrow ? phoneLanes : desktopLanes)[slot];
  const phase = seed * Math.PI * 2,
    lag = 0.58 + slot * 0.31;
  const turn = (time - lag) * 0.62 + phase;
  group.position.set(
    x + 0.29 * Math.sin(turn * 0.74),
    y + 0.24 * Math.sin(turn) + 0.16 * (Math.sin((time - lag) * 0.55) - Math.sin(time * 0.55)),
    z + 0.31 * Math.cos(turn * 0.73),
  );
  group.rotation.set(0.23 + 0.19 * Math.sin(turn * 0.76), 0.09 * Math.cos(turn * 0.66), -0.22 + 0.12 * Math.cos(turn));
  group.scale.setScalar((narrow ? 0.76 : 0.93) * (1 + 0.09 * seed - slot * 0.027));
}

type Ship = ReturnType<typeof createProjectShuttle>;
const makeDistantMaterial = (optics: OpticalUniforms) =>
  new THREE.ShaderMaterial({
    uniforms: optics,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `attribute float aSeed;uniform float u_time,u_pixelRatio;varying float light;
    void main(){vec3 p=position;p.y+=.25*sin(u_time*.45+6.28*aSeed);p.x+=.36*sin(u_time*.31+6.28*aSeed);
    vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp((3.6+2.8*aSeed)*u_pixelRatio*22./max(4.,-v.z),2.,12.);light=.55+.36*aSeed;}`,
    fragmentShader: `uniform float u_opacity;varying float light;void main(){vec2 p=gl_PointCoord-vec2(.34,.44);float cross=p.y-.24*p.x;
    float a=exp(-30.*abs(cross))*exp(-4.*abs(p.x)) + .68*exp(-68.*dot(p,p));
    gl_FragColor=vec4(.48,.78,1.,light*u_opacity*a*(1.-smoothstep(.4,.56,length(p))));}`,
  });

export function createCometFlight(optics: OpticalUniforms) {
  const group = new THREE.Group(),
    ships = new Map<string, Ship>();
  const departing: Ship[] = [];
  const distantMaterial = makeDistantMaterial(optics);
  const far = new THREE.Points(new THREE.BufferGeometry(), distantMaterial);
  far.frustumCulled = false;
  far.visible = false;
  group.add(far);
  let last: CometFleet | undefined;
  let formationKey = '';
  const pos = new THREE.Vector3(),
    min = new THREE.Vector3(),
    max = new THREE.Vector3(),
    focus = new THREE.Vector3();
  function drop(ship: Ship) {
    group.remove(ship.group);
    ship.dispose();
  }
  function populate(fleet: CometFleet) {
    const ids = fleet.formation.map((p) => p.id);
    const key = fleet.offset + '|' + fleet.members.map((p) => p.id).join('|');
    if (key === formationKey) return;
    const published = new Set(fleet.members.map((member) => member.id));
    for (const old of departing) drop(old);
    departing.length = 0;
    for (const [id, ship] of ships) {
      if (ids.includes(id)) continue;
      ships.delete(id);
      if (published.has(id)) departing.push(ship);
      else drop(ship);
    }
    for (const id of ids) {
      if (ships.has(id)) continue;
      const ship = createProjectShuttle(optics, id);
      ship.arrival.value = formationKey ? 0 : 1;
      ships.set(id, ship);
      group.add(ship.group);
    }
    formationKey = key;
    const coords: number[] = [],
      seeds: number[] = [];
    for (const [i, member] of fleet.members.entries()) {
      if (i >= fleet.offset && i < fleet.offset + ids.length) continue;
      const seed = projectSeed(member.id),
        angle = i * 2.399963 + seed;
      const depth = (0.19 + seed) * 12 + (i % 11) * 0.45,
        lane = 1.0 + 0.23 * Math.sqrt(i % 28);
      coords.push(
        4.4 + depth * 0.63 + Math.cos(angle) * lane,
        -0.37 - depth * 0.095 + Math.sin(angle) * lane * 1.4,
        -5 - depth * 0.76,
      );
      seeds.push(seed);
    }
    far.geometry.dispose();
    far.geometry = new THREE.BufferGeometry();
    far.geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
    far.geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    far.visible = seeds.length > 0;
  }
  return {
    group,
    update(fleet: CometFleet, time: number, dt: number, reduced: boolean, narrow: boolean, near = 0) {
      if (fleet !== last) {
        populate(fleet);
        last = fleet;
      }
      const rate = reduced ? 1 : 1 - Math.exp(-4.2 * dt);
      for (const [slot, p] of fleet.formation.entries()) {
        const ship = ships.get(p.id);
        if (!ship) continue;
        const emphasis = p.id === fleet.current.id ? 1.14 : THREE.MathUtils.lerp(0.66, 0.18, near);
        ship.strength.value = THREE.MathUtils.lerp(ship.strength.value, emphasis, rate);
        ship.arrival.value = THREE.MathUtils.lerp(ship.arrival.value, 1, rate);
        flyShuttle(ship.group, slot, ship.seed, time, narrow);
        ship.group.position.x += (1 - ship.arrival.value) * 2.7;
        ship.group.position.z -= (1 - ship.arrival.value) * 3.3;
      }
      for (let i = departing.length - 1; i >= 0; i--) {
        const ship = departing[i];
        ship.arrival.value *= 1 - rate;
        ship.group.position.x += dt * 2.1;
        ship.group.position.z -= dt * 3.1;
        if (ship.arrival.value < 0.025) {
          drop(ship);
          departing.splice(i, 1);
        }
      }
    },
    /** Full frame includes the leader and the entire near formation. Close view follows the selected hull. */
    camera(
      head: THREE.Vector3,
      fleet: CometFleet,
      aspect: number,
      fov: number,
      portrait: boolean,
      near: number,
      eye: THREE.Vector3,
      look: THREE.Vector3,
    ) {
      const current = ships.get(fleet.current.id);
      if (!current) return false;
      min.copy(head).addScalar(-0.62);
      max.copy(head).addScalar(0.62);
      for (const ship of ships.values()) {
        ship.group.getWorldPosition(pos);
        min.x = Math.min(min.x, pos.x - 0.94);
        max.x = Math.max(max.x, pos.x + 1.57);
        min.y = Math.min(min.y, pos.y - 0.52);
        max.y = Math.max(max.y, pos.y + 0.52);
        max.z = Math.max(max.z, pos.z + 0.3);
      }
      const tangent = 2 * Math.tan(THREE.MathUtils.degToRad(fov / 2));
      const wide = Math.max(
        portrait ? 8.9 : 14.6,
        (max.x - min.x) / (tangent * aspect * (portrait ? 0.84 : 0.52)),
        (max.y - min.y) / (tangent * (portrait ? 0.34 : 0.58)),
      );
      look.addVectors(min, max).multiplyScalar(0.5);
      current.group.getWorldPosition(focus);
      if (ships.size === 1) focus.lerp(head, 0.27);
      look.lerp(focus, near);
      const detail = Math.max(
        portrait ? 6.5 : 7.4,
        (ships.size === 1 ? 3.7 : 2.9) / (tangent * aspect * (portrait ? 0.83 : 0.49)),
      );
      const d = THREE.MathUtils.lerp(wide, detail, near);
      look.x -= (portrait ? 0 : 0.208) * tangent * d * aspect;
      look.y -= (portrait ? 0.17 : 0.06) * tangent * d;
      eye.copy(look);
      eye.z = THREE.MathUtils.lerp(max.z, focus.z, near) + d;
      return true;
    },
    project(camera: THREE.PerspectiveCamera, w: number, h: number, point: PointAtShuttle) {
      for (const [id, ship] of ships) {
        ship.group.getWorldPosition(pos).project(camera);
        point(
          id,
          (pos.x * 0.5 + 0.5) * w,
          (0.5 - pos.y * 0.5) * h,
          Math.abs(pos.x) < 1 && Math.abs(pos.y) < 1 && Math.abs(pos.z) < 1,
        );
      }
    },
    dispose() {
      for (const ship of ships.values()) drop(ship);
      for (const ship of departing) drop(ship);
      ships.clear();
      departing.length = 0;
      far.geometry.dispose();
      distantMaterial.dispose();
    },
  };
}
