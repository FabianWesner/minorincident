import { l2 } from '../../../../../src/levels/L2/data';
import { GLASS_EAST_X, GLASS_SOUTH_Z, HAND_MARGIN_M, ROLE_CLIPS } from '../../../../../src/levels/L2/glass';

/** L2-authored trapped-civilian poses and glass limits for the Scene Lab browser audit. */
export function trappedGlassData() {
  return { atGlass: l2.rescue.atGlass, glassEastX: GLASS_EAST_X, glassSouthZ: GLASS_SOUTH_Z, handMarginM: HAND_MARGIN_M, roleClips: ROLE_CLIPS };
}
