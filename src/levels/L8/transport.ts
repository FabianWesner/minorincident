/** The escape transport (APC + occupants) this level hands to the crossing through the campaign save. */
import type { CampaignSave } from '../../sim/progression/Campaign';
import type { VehicleTransfer } from '../../sim/vehicles/types';
import { completedBefore } from '../../sim/progression/Campaign';

/** Pre-crash runs and replays replace the pending transport. After the crossing's crash, a replay must not combine a new APC
 *  with the committed hand-over. */
export function recordL8Transport(save: CampaignSave, transport: VehicleTransfer): boolean {
  if (!completedBefore(save, 'L8') || save.crossingHandover) return false;
  save.transport = structuredClone(transport);
  return true;
}
