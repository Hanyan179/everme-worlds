// This worker receives just one controlled scene name. Never post content, settings or auth to it.
import { inletTerrain } from '../lib/evermeEnvironments/landscapes/seaArch';
import { reefTerrain } from '../scenes/ocean/reef';
import { springTerrain } from '../lib/evermeEnvironments/landscapes/spring';
import { summerTerrain } from '../lib/evermeEnvironments/landscapes/summer';
import { autumnTerrain } from '../lib/evermeEnvironments/landscapes/autumn';
import { winterTerrain } from '../lib/evermeEnvironments/landscapes/winter';

export type TerrainJob =
  | 'cascade-falls'
  | 'prairie-aurora'
  | 'mirror-bay'
  | 'alpine-peaks'
  | 'look-night-drift'
  | 'tidal-inlet';
function make(id: TerrainJob) {
  switch (id) {
    case 'cascade-falls':
      return { id, land: springTerrain() };
    case 'prairie-aurora':
      return { id, land: summerTerrain() };
    case 'mirror-bay':
      return { id, land: autumnTerrain() };
    case 'tidal-inlet':
      return { id, land: inletTerrain() };
    case 'look-night-drift':
      return { id, land: reefTerrain() };
    case 'alpine-peaks':
      return { id, land: winterTerrain() };
  }
}
export type PreparedTerrain = ReturnType<typeof make>;
function buffers(value: unknown, out = new Set<ArrayBuffer>()) {
  if (ArrayBuffer.isView(value)) {
    if (value.buffer instanceof ArrayBuffer) out.add(value.buffer);
  } else if (value && typeof value === 'object') {
    for (const nested of Object.values(value)) buffers(nested, out);
  }
  return out;
}
self.onmessage = (e: MessageEvent<TerrainJob>) => {
  const result = make(e.data);
  self.postMessage(result, { transfer: [...buffers(result)] });
};
