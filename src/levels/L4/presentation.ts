/** Level 4 presentation: the courier seated in the convoy, the cellar grade and the Fairhaven view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';

export const levelFourPresentation: LevelPresentation = {
  view: { fullShaderWarmUp: true, groveInstancing: true, cellarGrade: true, revealPrewarm: true, sharedCrowdRegistry: true },
  ridesAsPassenger: world => !!world.missions?.state.l4?.seated,
  cellar: world => world.scenario === 'L4' && !!world.missions?.state.l4?.descendAt,
};
