import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type XYZ = [number, number, number];

// The same geometry can be assembled in a single pass for a direct
// opening, or in small steps while a different camera keeps moving.
export function assembleNow<T>(steps: Generator<void, T>) {
  let part = steps.next();
  while (!part.done) part = steps.next();
  return part.value;
}

export function roundedOutline(w: number, h: number, r: number) {
  const shape = new THREE.Shape();
  const x = w / 2,
    y = h / 2;
  shape.moveTo(-x + r, -y);
  shape.lineTo(x - r, -y);
  shape.quadraticCurveTo(x, -y, x, -y + r);
  shape.lineTo(x, y - r);
  shape.quadraticCurveTo(x, y, x - r, y);
  shape.lineTo(-x + r, y);
  shape.quadraticCurveTo(-x, y, -x, y - r);
  shape.lineTo(-x, -y + r);
  shape.quadraticCurveTo(-x, -y, -x + r, -y);
  shape.closePath();
  return shape;
}

/** Static furniture and equipment share materials. Collapse their rigid parts once, before the camera enters. */
export class RoomFurniture {
  readonly group = new THREE.Group();
  private readonly solids = new Map<string, THREE.BufferGeometry>();
  private readonly resources = new Set<{ dispose(): void }>();
  own<T extends { dispose(): void }>(resource: T): T {
    this.resources.add(resource);
    return resource;
  }
  finish(color: THREE.ColorRepresentation, roughness = 0.65, metalness = 0) {
    return this.own(new THREE.MeshStandardMaterial({ color, roughness, metalness }));
  }
  mesh(g: THREE.BufferGeometry, m: THREE.Material, at: XYZ, parent: THREE.Object3D = this.group) {
    const mesh = new THREE.Mesh(this.own(g), m);
    mesh.position.set(...at);
    mesh.castShadow = !m.transparent;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  box(at: XYZ, size: XYZ, m: THREE.Material, radius = 0, parent: THREE.Object3D = this.group) {
    // Repeated boards and fittings are rigid. Their local vertex data
    // stays shared until the batch is transformed to room coordinates.
    const key = size.join('/') + '/' + radius;
    let g = this.solids.get(key);
    if (!g) {
      g = radius ? new RoundedBoxGeometry(...size, 2, radius) : new THREE.BoxGeometry(...size);
      this.solids.set(key, g);
    }
    return this.mesh(g, m, at, parent);
  }
  rod(a: XYZ, b: XYZ, r: number, m: THREE.Material, parent: THREE.Object3D = this.group, edges = 16) {
    const axis = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const rod = this.mesh(
      new THREE.CylinderGeometry(r, r, axis.length(), edges),
      m,
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      parent,
    );
    rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    return rod;
  }
  wire(points: XYZ[], r: number, m: THREE.Material, parent: THREE.Object3D = this.group, segments = 32) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    return this.mesh(new THREE.TubeGeometry(curve, segments, r, 6, false), m, [0, 0, 0], parent);
  }
  turned(
    profile: readonly [number, number][],
    m: THREE.Material,
    at: XYZ,
    parent: THREE.Object3D = this.group,
    edges = 48,
  ) {
    return this.mesh(
      new THREE.LatheGeometry(
        profile.map((p) => new THREE.Vector2(...p)),
        edges,
      ),
      m,
      at,
      parent,
    );
  }
  /** Vertex transforms are made local to this set. Animated paper and instance batches live outside this pass. */
  batch() {
    assembleNow(this.batchSteps());
  }
  *batchSteps() {
    this.solids.clear();
    this.group.updateMatrixWorld(true);
    const inverse = new THREE.Matrix4().copy(this.group.matrixWorld).invert();
    const buckets = new Map<THREE.Material, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>();
    this.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh || Array.isArray(obj.material)) return;
      const mesh = obj as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      if (
        mesh.material.transparent ||
        mesh.material instanceof THREE.ShaderMaterial ||
        !mesh.castShadow ||
        !mesh.receiveShadow
      )
        return;
      const names = Object.keys(mesh.geometry.attributes);
      if (names.length !== 3 || !names.includes('normal') || !names.includes('uv')) return;
      const bucket = buckets.get(mesh.material) ?? [];
      bucket.push(mesh);
      buckets.set(mesh.material, bucket);
    });
    for (const [material, meshes] of buckets) {
      if (meshes.length < 2) continue;
      const copies: THREE.BufferGeometry[] = [];
      let vertices = 0;
      for (const mesh of meshes) {
        // Cloning a RoundedBoxGeometry re-runs its procedural constructor.
        // Rigid batches only need copies of the finished buffers.
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : new THREE.BufferGeometry().copy(mesh.geometry);
        copies.push(g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld)));
        vertices += g.attributes.position.count;
        if (vertices > 11000) {
          vertices = 0;
          yield;
        }
      }
      const merged = mergeGeometries(copies, false);
      copies.forEach((g) => g.dispose());
      for (const mesh of meshes) mesh.removeFromParent();
      this.mesh(merged, material, [0, 0, 0]);
      yield;
    }
    const retained = new Set<{ dispose(): void }>();
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) retained.add((obj as THREE.Mesh<THREE.BufferGeometry>).geometry);
    });
    for (const res of this.resources)
      if (res instanceof THREE.BufferGeometry && !retained.has(res)) {
        res.dispose();
        this.resources.delete(res);
      }
  }
  dispose() {
    this.solids.clear();
    for (const r of this.resources) r.dispose();
    this.resources.clear();
  }
}
