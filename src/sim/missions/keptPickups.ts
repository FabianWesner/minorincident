import { rackSlot } from '../combat/Loadout';
import type { Side } from '../../data/actions/schema';
import type { MissionCheckpoint } from './types';

/**
 * A weapon picked up on the ground counts as a checkpoint for the loadout (PO 2026-12-16, L10: "I got the Molotov cocktail, then
 * I died, and then the next checkpoint was not the Molotov cocktail anymore"). The last reached checkpoint snapshot is patched at
 * the pickup: the weapon joins the saved rack (and the campaign arsenal record) on the side it was collected to, and the
 * collected ground entity leaves the snapshot, so a death retry restores the courier with the weapon and no second copy lies on the
 * ground. Applies to every level. Swaps (`replaced`: the old weapon was dropped) and scripted grants (`pickupId` 0, owned by the
 * level's own state) keep the plain checkpoint rule.
 */
export function keepPickupInCheckpoint(
  checkpoint: MissionCheckpoint | undefined,
  pickup: { pickupId: number; side: Side; actionId: string; replaced: string | null },
): boolean {
  if (!checkpoint || pickup.pickupId <= 0 || pickup.replaced !== null) return false;
  const player = checkpoint.entities.find(e => e.id === 1);
  if (!player?.weapons) return false;
  const racks = player.weapons;
  if (!racks.LEFT.rack.some(s => s.id === pickup.actionId) && !racks.RIGHT.rack.some(s => s.id === pickup.actionId)) {
    racks[pickup.side].rack.push(rackSlot(pickup.actionId));
    const arsenal = checkpoint.arsenal;
    if (arsenal) {
      if (!arsenal.racks[pickup.side].includes(pickup.actionId))
        arsenal.racks[pickup.side] = [...arsenal.racks[pickup.side], pickup.actionId];
      if (!arsenal.ownedActions.includes(pickup.actionId)) arsenal.ownedActions = [...arsenal.ownedActions, pickup.actionId];
    }
  }
  const index = checkpoint.entities.findIndex(e => e.id === pickup.pickupId);
  if (index > 0) checkpoint.entities.splice(index, 1);
  return true;
}
