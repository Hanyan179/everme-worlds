import type { PreparedTerrain, TerrainJob } from '@/workers/landscapeTerrain';
import type { EvermeSceneId } from '@/lib/evermeWorld';

/** A single in-flight landscape. A fast change of direction cancels work for the old destination.
 * The synchronous factory remains available for browsers that cannot start a module worker. */
export function terrainLoader() {
  let worker: Worker | undefined, cancel: (() => void) | undefined;
  function stop() {
    worker?.terminate();
    worker = undefined;
    cancel?.();
    cancel = undefined;
  }
  function load(id: TerrainJob): Promise<PreparedTerrain | undefined> {
    if (cancel) stop();
    if (typeof Worker === 'undefined') return Promise.resolve(undefined);
    return new Promise((resolve) => {
      try {
        worker ??= new Worker(new URL('../../../workers/landscapeTerrain.ts', import.meta.url), { type: 'module' });
        const current = worker;
        const timer = window.setTimeout(stop, 6000);
        function release(value?: PreparedTerrain) {
          window.clearTimeout(timer);
          current.onmessage = null;
          current.onerror = null;
          current.onmessageerror = null;
          cancel = undefined;
          resolve(value);
        }
        cancel = () => release();
        current.onerror = (e) => {
          e.preventDefault();
          stop();
        };
        current.onmessageerror = stop;
        current.onmessage = (e: MessageEvent<PreparedTerrain>) => release(e.data.id === id ? e.data : undefined);
        current.postMessage(id);
      } catch {
        stop();
        resolve(undefined);
      }
    });
  }
  return {
    stop,
    cancel() {
      if (cancel) stop();
    },
    load,
  };
}
export function terrainJob(id: EvermeSceneId): id is TerrainJob {
  return (
    id === 'look-night-drift' ||
    id === 'tidal-inlet' ||
    id === 'cascade-falls' ||
    id === 'prairie-aurora' ||
    id === 'mirror-bay' ||
    id === 'alpine-peaks'
  );
}
