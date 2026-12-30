// SPDX-License-Identifier: AGPL-3.0-only
import { winter, winterTerrain } from './winter';

// Spring is a later date at the same bank. Constructing the same terrain
// for a direct URL keeps the outline and the camera stable on either side.
export const springTerrain = winterTerrain;
export function spring(land = springTerrain()) {
  return winter(land, true);
}
