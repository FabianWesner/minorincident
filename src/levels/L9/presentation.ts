/** Level 9 presentation: the crash shot and the crossing view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';

export const levelNinePresentation: LevelPresentation = {
  view: { missionShaderWarmUp: true },
  cameraPose: world => world.missions?.l9?.cameraPose() ?? null,
};
