import * as T from 'three';

// Only typed vertex data crosses the worker boundary. Materials, cameras, renderers and
// all user content stay with their owner. Keep the exact mesh coordinates for ray picking.
export function grid(
  width: number,
  near: number,
  far: number,
  cols: number,
  rows: number,
  sample: (x: number, z: number) => number,
  shift = 0,
) {
  const geometry = new T.PlaneGeometry(width, near - far, cols, rows);
  geometry.rotateX(-Math.PI / 2).translate(shift, 0, (near + far) * 0.5);
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) vertices.setY(i, sample(vertices.getX(i), vertices.getZ(i)));
  geometry.computeVertexNormals();
  const { position, uv, normal } = geometry.attributes;
  const index = geometry.getIndex();
  if (!index) throw Error('Missing terrain index');
  return {
    parameters: geometry.parameters,
    position: position.array,
    uv: uv.array,
    normal: normal.array,
    index: index.array,
  };
}
export type Grid = ReturnType<typeof grid>;

export function terrainGeometry(data: Grid) {
  const g = new T.PlaneGeometry(1, 1, 1, 1);
  Object.assign(g.parameters, data.parameters);
  g.setAttribute('position', new T.BufferAttribute(data.position, 3));
  g.setAttribute('normal', new T.BufferAttribute(data.normal, 3));
  g.setAttribute('uv', new T.BufferAttribute(data.uv, 2));
  g.setIndex(new T.BufferAttribute(data.index, 1));
  return g;
}
export function addTerrain(scene: T.Scene, material: T.Material, data: Grid) {
  const mesh = new T.Mesh(terrainGeometry(data), material);
  scene.add(mesh);
  return mesh;
}
