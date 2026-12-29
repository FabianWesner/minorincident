/** Level 6's campaign preset (`LevelCampaign.preset`). */
import { armedRunBefore } from '../../sim/progression/Campaign';
import { survivorRoster } from '../../data/survivorRoster';

/** The campaign at the start of this level: the five survivors handed over, and the basement shotgun the ordinary route of the
 *  previous level collects. */
export function level6Preset() {
  const save = armedRunBefore('L6');
  save.survivors = survivorRoster.map(survivor => survivor.key);
  if (!save.ownedActions.includes('weapon.shotgun')) save.ownedActions.push('weapon.shotgun');
  save.racks.RIGHT.push('weapon.shotgun');
  return save;
}
