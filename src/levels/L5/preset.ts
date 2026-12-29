/** Level 5's campaign preset (`LevelCampaign.preset`). */
import { armedRunBefore } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: levels 1-4 rewarded with the authored end arsenal of the war (the machine gun,
 *  not the legacy reward launchers). */
export function level5Preset() {
  const save = armedRunBefore('L5');
  save.ownedActions = save.ownedActions.filter(id => id !== 'weapon.rocket-launcher' && id !== 'weapon.pipe-bomb');
  return save;
}
