import { levelNumber, previousLevelNumber } from '../../sim/level/level';
/** Level 7's campaign preset (`LevelCampaign.preset`). */
import { armedRunBefore, keepArrivingGroup, type CampaignSave } from '../../sim/progression/Campaign';
import { l7DefaultArsenal } from './data';

/** The campaign at the start of this level: every previous pickup in the default arsenal; `previous` keeps the arriving group. */
export function level7Preset(previous?: CampaignSave | null) {
  const save = armedRunBefore('L7');
  save.completedLevels = previousLevelNumber(levelNumber('L7'));
  save.unlockedLevel = levelNumber('L7');
  save.ownedActions = save.ownedActions.filter(id => id !== 'weapon.rocket-launcher');
  for (const id of [...l7DefaultArsenal.LEFT, ...l7DefaultArsenal.RIGHT]) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
  save.racks = { LEFT: [...l7DefaultArsenal.LEFT], RIGHT: [...l7DefaultArsenal.RIGHT] };
  keepArrivingGroup(save, previous);
  return save;
}
