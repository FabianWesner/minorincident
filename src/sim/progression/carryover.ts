import type { SimWorld } from '../world/SimWorld';
import type { MissionResult } from '../missions/types';
import { levelPackage } from '../missions/levelRegistry';
import { autoRewards, carriedRackMax, lastLevel, type CampaignSave, type Level } from './Campaign';
import { heldAction } from './selection';
import type { VehicleTransfer } from '../vehicles/Vehicles';

/** Pre-crash L8 runs and replays replace the pending transport. After the L9 crash,
 * a replay must not combine a new APC with the committed L9→L10 transaction. */
export function recordL8Transport(save: CampaignSave, transport: VehicleTransfer): boolean {
  if (save.completedLevels < 7 || save.crossingHandover) return false;
  save.transport = structuredClone(transport);
  return true;
}

/** Record the completed run before any result-screen navigation or level unload. Replays update aftermath without granting rewards again.
 *  The level's `campaign` decides what it records, how its racks are handed over and whether it grants rewards. */
export function completeCampaignLevel(save: CampaignSave, level: Level, result: MissionResult, world: SimWorld): void {
  const campaign = levelPackage(`L${level}`)?.campaign;
  campaign?.recordCompletion?.(save, result, world);
  save.results ??= {};
  save.results[`L${level}`] = structuredClone(result);
  const held = world.entities.get(1)?.weapons;
  if (held) save.selectedAction = heldAction(held);
  if (campaign?.completed?.(save, world)) return;
  const holding = held ? { LEFT: held.LEFT.rack.map(s => s.id), RIGHT: held.RIGHT.rack.map(s => s.id) } : null;
  if (level !== save.completedLevels + 1) {
    if (holding) carry(save, holding, false);
    campaign?.handedOver?.(save);
    return;
  }
  if (campaign?.directHandover) {
    save.completedLevels = level;
    save.unlockedLevel = Math.max(save.unlockedLevel, Math.min(lastLevel, level + 1)) as Level;
    if (holding) carry(save, holding, !!campaign.exactRacks);
    campaign.handedOver?.(save);
    return;
  }
  autoRewards(save, level);
  if (holding) carry(save, holding, !!campaign?.exactRacks);
}
/** Rack the carried weapons for the next level (P1 10-20: the L5 shotgun was cut from L6's racks). The unarmed fists are no carry. */
function carry(save: CampaignSave, holding: CampaignSave['racks'], exact: boolean): void {
  const racks = exact
    ? holding
    : {
        LEFT: [...new Set([...save.racks.LEFT, ...holding.LEFT.filter(id => id !== 'weapon.fists')])],
        RIGHT: [...new Set([...save.racks.RIGHT, ...holding.RIGHT.filter(id => id !== 'weapon.fists')])],
      };
  save.racks = { LEFT: racks.LEFT.slice(0, carriedRackMax), RIGHT: racks.RIGHT.slice(0, carriedRackMax) };
  for (const id of [...save.racks.LEFT, ...save.racks.RIGHT]) if (!save.ownedActions.includes(id)) save.ownedActions.push(id);
}
