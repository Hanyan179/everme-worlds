import * as THREE from 'three';
import { expect, it, vi } from 'vite-plus/test';
import { winter } from './landscapes/winter';

it('plants every alpine tree on the rendered terrain triangles', () => {
  // Only the branch mask needs a 2D canvas. Geometry, matrices and intersections remain real.
  const noop = () => undefined;
  const ctx = { beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, fill: noop, ellipse: noop };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
  try {
    const scene = winter();
    try {
      const ground = scene.scene.getObjectByName('snowfield') as THREE.Mesh;
      const trees = scene.scene.children.find((object) => object instanceof THREE.InstancedMesh) as THREE.InstancedMesh;
      scene.scene.updateMatrixWorld(true);
      const matrix = new THREE.Matrix4();
      const root = new THREE.Vector3();
      const ray = new THREE.Raycaster();
      expect(trees.count).toBeGreaterThan(0);
      for (let i = 0; i < trees.count; i++) {
        trees.getMatrixAt(i, matrix);
        root.setFromMatrixPosition(matrix);
        ray.set(new THREE.Vector3(root.x, 100, root.z), new THREE.Vector3(0, -1, 0));
        const surface = ray.intersectObject(ground, false)[0];
        expect(surface).toBeDefined();
        expect(root.y).toBeCloseTo(surface.point.y - 0.04, 4);
      }
    } finally {
      scene.dispose();
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
