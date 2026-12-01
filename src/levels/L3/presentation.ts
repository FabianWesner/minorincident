/** Level 3 presentation: the army barrier boom and the corridor view switches. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';

export const levelThreePresentation: LevelPresentation = {
  view: {
    fullShaderWarmUp: true,
    groveInstancing: true,
    pacedLoadHigh: true,
    soloPreRender: true,
    // The pulled-back framing of the station attack and the army rescue is gameplay: the marker stays and grows with it.
    markerInStoryShots: true,
  },
  armyBoom: world => {
    const at = world.missions?.state.l3?.barrierClosedAt;
    if (!world.missions?.state.l3) return undefined;
    return at ? Math.max(0, 1 - (world.tick - at) / 42) : 1;
  },
};
