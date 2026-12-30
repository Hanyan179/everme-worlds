// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';

// The renderer receives only motion cues. Text, source identifiers and access tokens stay outside this module.
export interface CollectionCue {
  start: number;
  count: number;
  total: number;
  focus: number;
  hover: number;
  chapter: number;
  chapters: number;
  /** Non-identifying destination motifs for the visible members, no source IDs or text. */
  motifs?: readonly number[];
  /** Optional section being explored. Off-page carriers stay inside it. */
  section?: { start: number; end: number };
  /** Keep a group carrier in view while choosing or reading one of its entries. */
  groupFocus?: number;
}
export const stillLife: CollectionCue = { start: 0, count: 0, total: 0, focus: -1, hover: -1, chapter: 0, chapters: 0 };
export interface MotionFrame {
  time: number;
  dt: number;
  walk: number;
  tilt: number;
  pan: number;
  enter: number;
  /** CSS pixels, independent of the rendering resolution. */
  viewportHeight?: number;
  reduced?: boolean;
  crossing?:
    | 'dive'
    | 'ring'
    | 'rise'
    | 'surface'
    | 'window'
    | 'orbit'
    | 'clock'
    | 'meadow'
    | 'dawn'
    | 'descent'
    | 'return'
    | 'starlight'
    | 'thaw'
    | 'page'
    | 'panel'
    | 'rail'
    | 'boarding'
    | 'jetty'
    | 'shelf'
    | 'grove'
    | 'stargaze'
    | 'cluster'
    | 'needle';
  /** Full return stroke from the bells. The waterline still uses enter. */
  reefStroke?: number;
  /** The weather seen from a train approaching its selected stop. */
  season?: 'spring' | 'summer' | 'autumn' | 'winter';
  /** The last train leaves the cape after sunset, already carrying its lights. */
  homebound?: boolean;
  cue?: CollectionCue;
}

export interface SceneTarget {
  anchor: T.Object3D;
  beacon?: T.Object3D;
  /** Pick radius in world units. */
  size: number;
  presence: number;
  slot: number;
}

export interface Performance {
  /** The slot is local to the current group. An ordinal is relative to the complete collection. */
  slot: number;
  ordinal: number;
  count: number;
  presence: number;
  hover: number;
  focus: number;
  arriving: boolean;
  direction: number;
  position: T.Vector3;
  /** Call once per frame with the resting coordinates, before adding waves or hover. */
  layout: ReturnType<typeof formation>['at'];
}
interface Member<A> extends Performance {
  group: T.Group;
  actor: A;
  formation: ReturnType<typeof formation>;
  age: number;
}

export interface CameraGoal {
  eye: T.Vector3;
  aim: T.Vector3;
  // Screen positions in fractions, measured from the top left corner.
  x: number;
  y: number;
}

export { readingGroups } from './reading';
const ease = (n: number) => {
  const v = Math.max(0, Math.min(1, n));
  return v * v * (3 - 2 * v);
};
const zAxis = new T.Vector3(0, 0, -1);

// Only an item that stays in view needs to make room. Remember the actual
// intermediate layout so resizing again halfway through does not snap it back.
function formation() {
  const previous = new T.Vector4();
  const current = new T.Vector4();
  let phase = 1;
  return {
    begin(keep: boolean) {
      previous.copy(current);
      phase = keep ? 0 : 1;
    },
    advance(dt: number, still: boolean) {
      phase = still ? 1 : Math.min(1, phase + dt / 0.84);
    },
    at: (x: number, y = 0, z = 0, w = 0) => {
      current.set(x, y, z, w);
      if (phase < 1) current.lerp(previous, 1 - ease(phase));
      return current;
    },
  };
}

/** Give the camera the same settling time as the subjects entering its field. */
export function groupFraming(threshold: number) {
  const shape = formation();
  let last: number | undefined;
  return (f: MotionFrame) => {
    const next = Number((f.cue?.count ?? 0) >= threshold);
    if (last !== next) shape.begin(last !== undefined);
    last = next;
    shape.advance(f.dt, !!f.reduced);
    return shape.at(next).x;
  };
}

/** A bounded cast. Leaving actors keep moving while their replacements enter.
 * Actors and buffers are reused even if the collection has hundreds of references.
 * All geometry is owned by the host scene, which disposes it once. */
export function createEnsemble<A extends { anchor: T.Object3D; beacon?: T.Object3D }>(
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  capacity: number,
  create: (parent: T.Group, variant: number) => A,
  emptyProp = true,
) {
  const members: Member<A>[] = [];
  const visible: SceneTarget[] = [];
  const eye = new T.Vector3(),
    aim = new T.Vector3(),
    view = new T.Vector3(),
    axis = new T.Vector3();
  const startQuat = new T.Quaternion(),
    endQuat = new T.Quaternion(),
    offAxis = new T.Quaternion();
  const goal: CameraGoal = { eye: new T.Vector3(), aim: new T.Vector3(), x: 0.68, y: 0.46 };
  // Keep the optical focus on the same moving point as the camera. Do
  // not jump to a new actor while it is still entering from offscreen.
  const framing = { subject: aim, weight: 0 };
  let tracking = -1,
    catchUp = 1;
  let first = true,
    from = 0,
    lastCount = 0,
    focusMix = 0,
    focusSpeed = 0;
  const sync = (cue: CollectionCue, instant: boolean) => {
    const count = Math.min(capacity, Math.max(emptyProp ? 1 : 0, cue.count));
    if (count === lastCount && from === cue.start) {
      first = false;
      return;
    }
    const direction = cue.start < from ? -1 : 1;
    from = cue.start;
    lastCount = count;
    for (const member of members) {
      const returning = member.ordinal >= from && member.ordinal < from + count;
      if (returning !== member.arriving) {
        // Reversal partway through a departure follows the same path back.
        member.direction = member.presence > 0 && member.presence < 1 ? -member.direction : direction;
        member.arriving = returning;
      }
    }
    for (let i = 0; i < count; i++) {
      const ordinal = from + i;
      let member = members.find((m) => m.ordinal === ordinal);
      if (!member) {
        member = members.find((m) => !m.arriving && m.presence === 0);
        if (!member && members.length >= capacity * 2) {
          for (const old of members) if (!old.arriving && (!member || old.presence < member.presence)) member = old;
        }
        if (!member) {
          const group = new T.Group();
          const actor = create(group, members.length % capacity);
          scene.add(group);
          const pose = formation();
          member = {
            formation: pose,
            layout: pose.at,
            group,
            actor,
            slot: i,
            ordinal,
            count,
            age: 0,
            arriving: true,
            position: new T.Vector3(),
            presence: 0,
            hover: 0,
            focus: 0,
            direction,
          };
          members.push(member);
        }
      }
      if (member.ordinal !== ordinal || member.presence === 0) {
        member.age = -0.054 * (direction > 0 ? i : count - 1 - i);
        member.presence = instant || first ? 1 : 0;
        member.focus = 0;
        member.hover = 0;
        member.direction = direction;
        member.ordinal = ordinal;
        member.formation.begin(false);
      } else if (member.slot !== i || member.count !== count) {
        member.formation.begin(!instant && member.presence > 0);
      }
      member.slot = i;
      member.count = count;
      member.arriving = true;
    }
    visible.length = 0;
    for (const member of members)
      if (member.arriving)
        visible[member.slot] = {
          anchor: member.actor.anchor,
          beacon: member.actor.beacon,
          size: 0,
          presence: 0,
          slot: member.slot,
        };
    first = false;
  };
  function frame(
    f: MotionFrame,
    move: (actor: A, m: Performance, cue: CollectionCue) => number,
    closeUp: (dest: CameraGoal, position: T.Vector3, actor: A, m: Performance) => void,
  ) {
    const cue = f.cue ?? stillLife,
      instant = !!f.reduced;
    sync(cue, instant);
    const blend = instant ? 1 : 1 - Math.exp(-f.dt * 8.2);
    let picked: Member<A> | undefined;
    for (const m of members) {
      m.formation.advance(f.dt, instant);
      m.age += f.dt;
      if (m.arriving) {
        if (instant) m.presence = 1;
        else if (m.age >= 0) m.presence = Math.min(1, m.presence + f.dt * 1.63);
      } else m.presence = instant ? 0 : Math.max(0, m.presence - f.dt * 2.3);
      const intended = m.arriving && m.slot === cue.focus;
      m.hover += ((m.arriving && cue.hover === m.slot ? 1 : 0) - m.hover) * blend;
      m.focus += (Number(intended) - m.focus) * blend;
      m.group.visible = m.presence > 0;
      if (intended) picked = m;
      const size = move(m.actor, m, cue);
      if (m.arriving) {
        const pin = visible[m.slot];
        pin.size = size;
        pin.presence = cue.count ? ease(m.presence) : 0;
      }
    }
    if (picked) {
      picked.actor.anchor.getWorldPosition(view);
      const portrait = camera.aspect < 0.93;
      goal.x = portrait ? 0.5 : 0.677;
      goal.y = portrait ? 0.322 : 0.469;
      closeUp(goal, view, picked.actor, picked);
      if (f.enter > 0) goal.eye.lerp(view, 0.279 * f.enter);
      if (focusMix < 0.001 || instant) {
        eye.copy(goal.eye);
        aim.copy(goal.aim);
        catchUp = 1;
      } else {
        if (tracking !== picked.ordinal) catchUp = 0;
        catchUp = Math.min(1, catchUp + f.dt / 0.49);
        const pace = ease(catchUp) * ease((picked.presence - 0.27) / 0.68);
        const follow = pace === 1 ? blend : 1 - Math.exp(-f.dt * 8.2 * pace);
        eye.lerp(goal.eye, follow);
        aim.lerp(goal.aim, follow);
      }
      tracking = picked.ordinal;
    }
    const goalWeight = picked ? ease((picked.presence - 0.08) * 1.26) : 0;
    // A critically damped lens keeps its velocity when a reader changes
    // direction. Its response is the same at 30, 60 and 120 Hz.
    if (instant) {
      focusMix = goalWeight;
      focusSpeed = 0;
    } else if (focusMix || goalWeight || focusSpeed) {
      const rate = 5.16;
      const offset = focusMix - goalWeight;
      const travel = (focusSpeed + rate * offset) * f.dt;
      const falloff = Math.exp(-rate * f.dt);
      focusMix = goalWeight + (offset + travel) * falloff;
      focusSpeed = (focusSpeed - rate * travel) * falloff;
    }
    if (!picked && focusMix < 0.0006) {
      focusMix = focusSpeed = 0;
      return;
    }
    const weight = ease(focusMix) * (f.crossing === 'ring' ? 1 - ease(f.enter * 1.92) : 1);
    startQuat.copy(camera.quaternion);
    view.copy(camera.position);
    camera.position.copy(eye);
    camera.lookAt(aim);
    const h = Math.tan((camera.fov * Math.PI) / 360);
    axis.set((2 * goal.x - 1) * camera.aspect * h, (1 - 2 * goal.y) * h, -1).normalize();
    camera.quaternion.multiply(offAxis.setFromUnitVectors(axis, zAxis));
    endQuat.copy(camera.quaternion);
    camera.quaternion.slerpQuaternions(startQuat, endQuat, weight);
    // Interpolate apparent scale. Linear metres send the train window
    // hurtling past the eye during the first few frames after a close.
    const range = view.distanceTo(aim);
    const ratio = range > 0.001 ? T.MathUtils.clamp(eye.distanceTo(aim) / range, 0.17, 5) : 1;
    const travel = Math.abs(ratio - 1) < 0.001 ? weight : (ratio ** weight - 1) / (ratio - 1);
    camera.position.lerpVectors(view, eye, travel);
    framing.weight = weight;
    return framing;
  }
  return { targets: visible, frame };
}
