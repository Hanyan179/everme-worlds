// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import type { MotionFrame, SceneTarget } from './ensemble';
export { createEnsemble, stillLife, readingGroups, groupFraming } from './ensemble';
export type { CollectionCue, MotionFrame, SceneTarget, Performance, CameraGoal } from './ensemble';

/** A circular object in its own horizontal plane can hand the viewer's gaze to another one. */
export interface SceneRing {
  frame: T.Object3D;
  radius: number;
}

// A landscape can point into a collection or open a whole section. Only
// indices cross the renderer boundary. The reader owns the visible rows.
export interface ScenePick {
  kind: 'entry' | 'group';
  index: number;
}
export interface SceneMarker {
  anchor: T.Object3D;
  size: number;
  presence: number;
  pick: ScenePick;
}

/** Each instance belongs to exactly one visit. Leave the render loop and the reading UI to the host. */
export interface SceneView {
  scene: T.Scene;
  camera: T.PerspectiveCamera;
  ring?: SceneRing;
  /** A live view through a physical pane. Only bound during the crossing. */
  windowView?: T.IUniform<T.Texture | null>;
  readonly targets: readonly SceneTarget[];
  readonly markers?: readonly SceneMarker[];
  update: (frame: MotionFrame) => void;
  press?: (pointer: T.Vector2) => void | ScenePick;
  /** Optional close view of a nearby landmark or swimmer. No data is selected. */
  readonly companion?: { subject: 'ray' | 'whale' | 'jelly'; active: boolean; toggle: () => void };
  dispose: () => void;
}
export interface SceneModule {
  default: () => SceneView;
}

export function disposeScene(scene: T.Object3D) {
  const resources = new Set<{ dispose: () => void }>();
  scene.traverse((obj) => {
    if (obj instanceof T.Mesh || obj instanceof T.Points || obj instanceof T.Line) {
      const mesh = obj as T.Mesh | T.Points;
      resources.add(mesh.geometry);
      for (const m of [mesh.material].flat()) resources.add(m);
      if (obj instanceof T.InstancedMesh) resources.add(obj);
    }
  });
  for (const item of resources) item.dispose();
}
