import { levelNumber, previousLevelNumber } from '../../sim/level/level';
/** Level 10's campaign preset (`LevelCampaign.preset`). */
import { declaredCampaignEntry } from '../../sim/progression/Campaign';
import { catalog } from '../../data/actions/catalog';

/** The campaign at the start of this level: the crossing's hand-over committed. The crash loses every non-ability weapon (the
 *  axe included) like the real hand-over, keeping the upgrade history and outfit tier of the pre-crash arsenal; the level
 *  starts unarmed (fists). */
export function level10Preset() {
  const save = declaredCampaignEntry('finaleStart', 'L8');
  const lostWeapons = save.ownedActions.filter(id => catalog[id].category !== 'ability');
  save.completedLevels = previousLevelNumber(levelNumber('L10'));
  save.unlockedLevel = levelNumber('L10');
  save.crossingHandover = {
    applied: true,
    checkpoint: 'cure-crash',
    anchor: { x: 0, y: 0.7, z: 0, yaw: 0 },
    preCrashDurability: 0,
    lostWeapons,
    shelteredPassengers: [],
  };
  save.ownedActions = ['weapon.fists', ...save.ownedActions.filter(id => catalog[id].category === 'ability')];
  save.racks = { LEFT: ['weapon.fists'], RIGHT: ['weapon.fists'] };
  save.selectedAction = 'weapon.fists';
  return save;
}
