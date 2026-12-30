// @vitest-environment jsdom
import * as THREE from 'three';
import { expect, it, vi } from 'vite-plus/test';
import type { HomeJourney } from '@/lib/homeJourney';
import { createMemoryBook } from './memoryBook';

it('curls one physical leaf, retraces it on reverse scroll, and only invalidates a resting shadow once', () => {
  const drawing = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const book = createMemoryBook();
  try {
    const view: HomeJourney = {
      progress: 0.54,
      personal: true,
      author: 'Demo',
      desk: { locale: 'en', aboutLabel: 'About', chronicleLabel: 'Chronicle', currentTitle: '', currentBody: '' },
      stop: { at: 0, progress: 0.54, name: 'memories', entry: 0 },
      entries: [
        { year: '2024', title: 'A', subtitle: '', body: 'First' },
        { year: '2026', title: 'B', subtitle: '', body: 'Second' },
      ],
    };
    const leaves: THREE.Mesh<THREE.BufferGeometry>[] = [];
    book.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mesh = o as THREE.Mesh<THREE.BufferGeometry>;
      const positions = mesh.geometry.getAttribute('position');
      if (positions instanceof THREE.BufferAttribute && positions.usage === THREE.DynamicDrawUsage) leaves.push(mesh);
    });
    expect(leaves).toHaveLength(2);
    const geometry = leaves[0].geometry;
    expect(geometry).toBe(leaves[1].geometry);
    expect(book.update(view, 0.54)).toBe(true);
    expect(book.update(view, 0.54)).toBe(false);
    expect(book.update(view, 0.613)).toBe(true);
    expect(leaves[0].parent?.visible).toBe(true);
    const vertices = geometry.getAttribute('position');
    const before = Float32Array.from(vertices.array);
    const middle = new THREE.Vector3().fromBufferAttribute(vertices, 16);
    const chord = new THREE.Vector3()
      .fromBufferAttribute(vertices, 0)
      .lerp(new THREE.Vector3().fromBufferAttribute(vertices, 32), 0.5);
    expect(middle.distanceTo(chord)).toBeGreaterThan(0.12);
    expect(book.update(view, 0.7)).toBe(true);
    expect(leaves[0].parent?.visible).toBe(false);
    expect(book.update(view, 0.613)).toBe(true);
    expect(Float32Array.from(vertices.array)).toEqual(before);
  } finally {
    book.dispose();
    drawing.mockRestore();
  }
});
