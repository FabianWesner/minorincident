/** Level 7 presentation: the departure shot and its backdrop haze, and the Northgate view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';

export const levelSevenPresentation: LevelPresentation = {
  view: {
    fullShaderWarmUp: true,
    groveInstancing: true,
    departureLighting: true,
    routeLodCap: 16,
    streamingLod2Cap: true,
    departurePreRender: true,
    groundFocus: true,
  },
  cameraPose: world => world.l7Departure?.cameraPose() ?? null,
  backdropHaze: world => (world.l7Departure?.cinematic ? 1 : 0),
};
