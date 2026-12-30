// SPDX-License-Identifier: AGPL-3.0-only
// The ribbons belong to the same position in the collection, regardless of
// the group size, the current viewpoint, or which actor was reused.
const dyes = [
  [
    [0.909, 0.217, 0.114],
    [1, 0.608, 0.212],
  ],
  [
    [0.044, 0.343, 0.596],
    [0.204, 0.753, 0.87],
  ],
  [
    [0.925, 0.397, 0.277],
    [0.941, 0.169, 0.277],
  ],
  [
    [0.986, 0.622, 0.075],
    [0.866, 0.303, 0.127],
  ],
  [
    [0.195, 0.586, 0.442],
    [0.467, 0.74, 0.163],
  ],
  [
    [0.457, 0.279, 0.687],
    [0.863, 0.394, 0.645],
  ],
] as const;

export function summerRibbons(ordinal: number) {
  return dyes[ordinal % dyes.length];
}
