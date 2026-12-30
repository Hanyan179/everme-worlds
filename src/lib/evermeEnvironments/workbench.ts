// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { deskAlbum } from './deskAlbum';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomFurniture } from './roomGeometry';
import { contactShade, displayGlass } from './roomSurfaces';

export function createWorkbench(screen: T.Texture) {
  const rig = new RoomFurniture();
  const body = new RoomFurniture();
  const lid = new RoomFurniture();
  const shade = contactShade(rig);
  const metal = body.finish(0x858e97, 0.34, 0.71);
  const enamel = body.finish(0x282932, 0.32, 0.47);
  const keys = body.finish(0x12151c, 0.51, 0.19);
  const graphite = lid.finish(0x4b5261, 0.3, 0.65);
  const black = lid.finish(0x090d17, 0.19, 0.48);
  body.group.position.set(-0.886, 0.812, -0.319);
  body.group.rotation.y = 0.041;
  // Independent keyboard and floating display sit on a stitched felt mat.
  const felt = body.finish(0x344346, 0.972);
  const ceramic = body.finish(0xd2c7af, 0.62);
  body.box([0.129, 0.009, 0.182], [2.218, 0.016, 1.193], felt, 0.007);
  body.box([0, 0.036, -0.129], [1.594, 0.037, 0.678], metal, 0.018);
  body.box([0, 0.049, -0.129], [1.571, 0.015, 0.667], enamel, 0.007);
  const mouse = body.mesh(new T.SphereGeometry(1, 31, 16), ceramic, [0.983, 0.071, 0.105]);
  mouse.scale.set(0.114, 0.085, 0.183);
  mouse.rotation.x = 0.056;
  body.box([0.985, 0.152, 0.064], [0.021, 0.017, 0.049], enamel, 0.006);
  for (const side of [-1, 1]) {
    body.box([side * 0.941, 0.028, -1.112], [0.294, 0.042, 0.298], graphite, 0.012);
    body.box([side * 0.941, 0.277, -1.112], [0.249, 0.499, 0.237], felt, 0.061);
    body.rod([side * 0.941, 0.219, -1.007], [side * 0.941, 0.219, -0.977], 0.082, keys);
    body.rod([side * 0.941, 0.219, -0.96], [side * 0.941, 0.219, -0.954], 0.044, graphite);
    body.rod([side * 0.941, 0.411, -1.002], [side * 0.941, 0.411, -0.987], 0.044, enamel);
  }
  body.box([0, 0.028, -1.026], [0.719, 0.038, 0.488], metal, 0.017);
  body.box([0, 0.301, -1.037], [0.259, 0.567, 0.117], metal, 0.041).rotation.x = -0.12;
  // One die for the ordinary keys. Keep the wide space bar separate so
  // the corners have the same radius instead of stretching its edges.
  const keycap = body.own(new RoundedBoxGeometry(0.088, 0.023, 0.086, 2, 0.006));
  const keyboard = body.own(new T.InstancedMesh(keycap, keys, 6 * 15 - 5));
  const seat = new T.Matrix4();
  let key = 0;
  keyboard.receiveShadow = true;
  keyboard.castShadow = true;
  body.group.add(keyboard);
  for (let row = 0; row < 6; row++) {
    for (let c = 0; c < 15; c++) {
      const space = row === 5 && c === 5;
      if (row === 5 && c > 5 && c <= 9) continue;
      const x = (c - 7 + (space ? 2 : 0)) * 0.101;
      const z = -0.387 + row * 0.103;
      if (space) body.box([x, 0.066, z], [0.492, 0.023, 0.086], keys, 0.006);
      else keyboard.setMatrixAt(key++, seat.makeTranslation(x, 0.066, z));
    }
  }
  shade(-0.886, 0.812, -0.319, 1.981, 1.316, 0.041);
  body.batch();
  lid.group.position.set(0, 0.262, -0.983);
  lid.group.scale.set(1.235, 1.103, 1.1);
  lid.box([0, 0.545, 0], [1.778, 1.098, 0.047], graphite, 0.021);
  lid.box([0, 0.545, 0.024], [1.749, 1.069, 0.012], black, 0.005);
  const pane = displayGlass(lid, screen);
  const coast = pane.uniforms.u_coast.value as T.Vector2;
  const sheet = lid.mesh(new T.PlaneGeometry(1.682, 0.991), pane, [0, 0.564, 0.031]);
  sheet.castShadow = false;
  lid.box([0, 1.053, 0.034], [0.146, 0.021, 0.009], black, 0.004);
  lid.batch();
  body.group.add(lid.group);
  rig.batch();
  const sketch = deskAlbum(rig);
  rig.group.add(body.group);
  return {
    group: rig.group,
    cover: sketch.print,
    sketch,
    monitor: sheet,
    update(progress: number, hour: number, seconds: number) {
      coast.set(hour, seconds);
      const use =
        T.MathUtils.smootherstep(progress, 0.018, 0.134) * (1 - T.MathUtils.smootherstep(progress, 0.244, 0.397));
      lid.group.rotation.x = -0.081 - 0.081 * use;
      pane.uniforms.u_emission.value = 0.417 + 0.533 * use;
    },
    dispose() {
      rig.dispose();
      body.dispose();
      lid.dispose();
    },
  };
}
