import { levelNumber, previousLevelNumber } from '../../sim/level/level';
/** Level 8's campaign preset (`LevelCampaign.preset`). */
import { armedRunBefore, keepArrivingGroup, type CampaignSave } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: the shotgun and the exit rocket added; `previous` keeps the arriving group. */
export function level8Preset(previous?: CampaignSave | null) {
  const save = armedRunBefore('L8');
  save.completedLevels = previousLevelNumber(levelNumber('L8'));
  save.unlockedLevel = levelNumber('L8');
  for (const id of ['weapon.shotgun', 'weapon.rocket-launcher']) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
  save.racks = {
    LEFT: ['weapon.bat', 'weapon.fire-axe'],
    RIGHT: ['weapon.rocket-launcher', 'weapon.army-mg', 'weapon.shotgun', 'weapon.handgun'],
  };
  keepArrivingGroup(save, previous);
  if (previous?.l7Companion) save.l7Companion = structuredClone(previous.l7Companion);
  return save;
}
