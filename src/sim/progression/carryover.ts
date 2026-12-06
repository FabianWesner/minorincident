import type { SimWorld } from '../root/SimWorld';
import { missionStats, type MissionResult } from '../missions/types';
import { levelPackage } from '../level/levelRegistry';
import { autoRewards, carriedRackMax, isForwardCompletion, type CampaignSave } from './Campaign';
import { nextLevelNumber, levelNumber, type LevelId } from '../level/level';
import { heldAction } from './selection';
import { actionTraits } from '../../data/actions/catalog';

/** Record the completed run before any result-screen navigation or level unload. Replays update aftermath without granting rewards again.
 *  The level's `campaign` decides what it records, how its racks are handed over and whether it grants rewards. */
export function completeCampaignLevel(save: CampaignSave, level: LevelId, result: MissionResult, world: SimWorld): void {
  const campaign = levelPackage(level)?.campaign,
    n = levelNumber(level);
  campaign?.recordCompletion?.(save, result, world);
  if (isForwardCompletion(save, level)) {
    if (result.escapedSurvivors !== undefined)
      save.arrivingGroup = { from: level, survivors: structuredClone(result.escapedSurvivors) };
  }
  save.results ??= {};
  const stats: MissionResult = {
    ...missionStats(result),
    optionalObjectives: [...result.optionalObjectives],
  };
  save.results[level] = structuredClone(stats);
  const held = world.entities.get(1)?.weapons;
  if (held) save.selectedAction = heldAction(held);
  if (campaign?.completed?.(save, world)) return;
  const holding = held ? { LEFT: held.LEFT.rack.map(s => s.id), RIGHT: held.RIGHT.rack.map(s => s.id) } : null;
  if (!isForwardCompletion(save, level)) {
    if (holding) carry(save, holding, false);
    campaign?.handedOver?.(save);
    return;
  }
  if (campaign?.directHandover) {
    save.completedLevels = n;
    save.unlockedLevel = save.unlockedLevel > n ? save.unlockedLevel : nextLevelNumber(n);
    if (holding) carry(save, holding, !!campaign.exactRacks);
    campaign.handedOver?.(save);
    return;
  }
  autoRewards(save, level);
  if (holding) carry(save, holding, !!campaign?.exactRacks);
}
/** Rack the carried weapons for the next level (P1 10-20: the shotgun was cut from the racks). The unarmed fists are no carry. */
function carry(save: CampaignSave, holding: CampaignSave['racks'], exact: boolean): void {
  const racks = exact
    ? holding
    : {
        LEFT: [...new Set([...save.racks.LEFT, ...holding.LEFT.filter(id => !actionTraits(id)?.bareHands)])],
        RIGHT: [...new Set([...save.racks.RIGHT, ...holding.RIGHT.filter(id => !actionTraits(id)?.bareHands)])],
      };
  save.racks = { LEFT: racks.LEFT.slice(0, carriedRackMax), RIGHT: racks.RIGHT.slice(0, carriedRackMax) };
  for (const id of [...save.racks.LEFT, ...save.racks.RIGHT]) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
}
