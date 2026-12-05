/** Level 8's campaign preset (`LevelCampaign.preset`). */
import { armedRun, keepArrivingGroup, type CampaignSave } from '../../sim/progression/Campaign';

/** The campaign at the start of this level: the shotgun and the exit rocket added; `previous` keeps the arriving group. */
export function level8Preset(previous?: CampaignSave | null) {
  const save = armedRun(5);
  save.completedLevels = 7;
  save.unlockedLevel = 8;
  for (const id of ['weapon.shotgun', 'weapon.rocket-launcher']) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
  save.racks = {
    LEFT: ['weapon.bat', 'weapon.fire-axe'],
    RIGHT: ['weapon.rocket-launcher', 'weapon.army-mg', 'weapon.shotgun', 'weapon.handgun'],
  };
  keepArrivingGroup(save, previous, 'l7EscapedSurvivors');
  if (previous?.l7Companion) save.l7Companion = structuredClone(previous.l7Companion);
  return save;
}
