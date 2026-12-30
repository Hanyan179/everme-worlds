// SPDX-License-Identifier: AGPL-3.0-only
import * as T from 'three';
import { returnStrokePhase, boatSeat } from '../voyage';
import { passenger, pitchAtSea } from './landingLife';

// Keep these dimensions in the house coordinate system. The last two
// lights of the return trip land on these same physical fixtures.
export const platformLights = { x: -15.592, y: 1.118, first: -37.29, spacing: 3.74 };
export const readingPendant = [-3.064, 8.017, 3.181] as const;
export const platformLamp = [
  platformLights.x,
  platformLights.y,
  platformLights.first + 14 * platformLights.spacing,
] as const;
export const harborWater = -1.226;
const { smootherstep: s, lerp: mix } = T.MathUtils;
const right = new T.Vector3(),
  ahead = new T.Vector3();
const angle = new T.Vector3(0, 1, 0);
const mastSide = new T.Vector3(),
  inverse = new T.Quaternion();

export function sailPosition(boat: T.Group, time: number, departure: number, homeward?: number) {
  const away = T.MathUtils.smoothstep(departure, 0.237, 0.741);
  const x = 11.44 + 0.18 * Math.cos(time * 0.494),
    z = 21.773 + 0.19 * Math.sin(time * 0.56);
  const y = -1.22 + 0.044 * Math.sin(time * 1.52);
  boat.position.set(x + 15.73 * away, y, z - 3.836 * away);
  pitchAtSea(boat, time);
  if (homeward === undefined) return departure;
  // The boat turns broadside to the low steps after the last stroke.
  const cruise = s(homeward, 0.541, 0.899),
    turn = s(homeward, 0.806, 0.946);
  boat.position.set(x + 3.726 * (1 - cruise) - 0.914 * Math.sin(Math.PI * cruise), y, z + 26.879 * (1 - cruise));
  boat.rotation.y += (1.714 - 0.243) * (1 - turn);
  return returnStrokePhase(homeward);
}

export function boardingCamera(boat: T.Group, time: number, eye: T.Vector3, look: T.Vector3, t: number) {
  passenger(time, boat.position.x, boat.position.y, boat.position.z, right, ahead, t);
  const u = s(t, 0, 0.234),
    step = s(t, 0.157, boatSeat);
  const ratio = Math.max(1.01, eye.z / 14.1);
  // Spend more of the stroke close to the deck on a portrait lens.
  const pier = (1 - ratio ** -u) / (1 - 1 / ratio);
  const arc = Math.sin(Math.PI * step);
  // Keep a point on the real boat in sight as the lens settles onto
  // the dock. A narrow camera starts further out across the bay.
  const sight = s(t, 0.006, 0.142),
    bow = s(t, 0.116, 0.306);
  const x = mix(boat.position.x - 1.917, ahead.x, bow);
  const z = mix(boat.position.z + 0.472, ahead.z, bow);
  const y = mix(boat.position.y + 0.911, ahead.y, step);
  look.x = mix(look.x, x, sight);
  look.y = mix(look.y, y, sight);
  look.z = mix(look.z, z, sight);
  eye.x = mix(mix(eye.x, 6.926, pier), right.x, step);
  eye.y = mix(mix(eye.y, 1.021, pier), right.y, step) + 0.394 * arc;
  eye.z = mix(mix(eye.z, 23.178, pier), right.z, step);
  // Follow the rolling deck between the centre stay and the shroud.
  // In the boat's coordinates this passage is only half a metre wide.
  if (step > 0 && step < 1) {
    mastSide.subVectors(eye, boat.position).applyQuaternion(inverse.copy(boat.quaternion).invert());
    const local = mastSide.x;
    const aboard =
      s(step, 0.063, 0.324) * (1 - s(step, 0.954, 0.998)) * s(local, -3.55, -2.39) * (1 - s(local, -0.379, -0.182));
    mastSide.z = mix(mastSide.z, 0.214, aboard);
    eye.copy(mastSide.applyQuaternion(boat.quaternion)).add(boat.position);
  }
}

// Start on the water side of the real gunwale, climb aboard and glide
// with the bow. Release the eye at the pier to reveal the same entrance.
export function surfacingCamera(
  boat: T.Group,
  time: number,
  eye: T.Vector3,
  look: T.Vector3,
  t: number,
  aspect: number,
) {
  const seat = s(t, 0.459, 0.61);
  const leave = s(t, 0.768, 0.998);
  const arc = Math.sin(Math.PI * seat);
  const swim = 1 - T.MathUtils.smoothstep(aspect, 0.47, 1.187);
  const heading = boat.rotation.y;
  const rail = 4.368 + swim * 1.573;
  // First see the whole 4.879 m boat broadside, not just its midships.
  // At the waterline the returning camera has a 54.7° vertical lens.
  // Move along its existing heading before lifting over the gunwale.
  const broadside = 3.035 / (Math.max(0.32, aspect) * Math.tan(T.MathUtils.degToRad(54.7 / 2)));
  const side = mix(Math.max(rail, broadside), rail, s(t, 0.398, 0.529));
  passenger(time, 0, 0, 0, right, ahead, returnStrokePhase(t));
  right.applyAxisAngle(angle, heading - 0.243 - 0.034 * Math.sin(time * 0.423));
  ahead.applyAxisAngle(angle, heading - 0.243 - 0.034 * Math.sin(time * 0.423));
  // A planted hand raises the view over the rails before the eye moves
  // inboard. At the waterline the real boat and its refracted keel align.
  const lift = s(t, 0.447, 0.553);
  const reach = 0.204 + 1.162 * arc;
  right.x = mix(reach * Math.cos(heading) + side * Math.sin(heading), right.x, seat);
  right.z = mix(-reach * Math.sin(heading) + side * Math.cos(heading), right.z, seat);
  right.y = mix(0.153 + 0.022 * Math.sin(time * 1.41), right.y, lift) + 0.362 * arc;
  ahead.x = mix(0.13 * Math.cos(heading), ahead.x, seat);
  ahead.z = mix(-0.13 * Math.sin(heading), ahead.z, seat);
  ahead.y = mix(0.183 + 0.565 * lift, ahead.y, seat);
  right.add(boat.position);
  ahead.add(boat.position);
  eye.lerp(right, 1 - leave);
  look.lerp(ahead, 1 - leave);
  // Travel along the outside of the mast, not through the backstay.
  // Round the mast before looking back along the boarding path.
  const circle = 1.021 * Math.sin(Math.PI * s(t, 0.752, 0.872));
  eye.x += 4.17 * Math.sin(Math.PI * leave) + circle * Math.cos(heading);
  eye.z -= circle * Math.sin(heading);
  eye.y += 0.737 * Math.sin(Math.PI * leave);
}
