// SPDX-License-Identifier: AGPL-3.0-only
// Local bridge units are compressed vertically in the older harbor model.
// Keep the mound cut, vehicle paths, lamp and the camera in agreement.
export const bayOrigin = [-34.1, -1.016, -39.01] as const;
export const bayRise = 0.532;
export const bridgePath = (x: number) => -45.9 + 0.14 * x - 0.0205 * Math.max(x - 62, 0) ** 2;
export const bridgeDeck = (x: number) => Math.max(1.16, 3.427 + 0.043 * (x + 27) - 0.00104 * (x - 2) ** 2);
export const eastTower = 39;
export const towerLight = [
  bayOrigin[0] + eastTower,
  bayOrigin[1] + bayRise * (bridgeDeck(eastTower) + 11.42 + 0.233),
  bayOrigin[2] + bridgePath(eastTower) + 0.94,
] as const;
