/** Owns the level's visible combat target and engagement range policy. */
import { canShootVehicleObjective } from './playtest';
import { ordinaryCombatPolicy } from '../../../../playtest/combat-policy';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { ordinaryCombatDecision } from '../../../../playtest/combat-policy';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  status(eyes) {
    return { admitted: (!eyes.driving && !eyes.player?.riding) || canShootVehicleObjective(eyes.objective ?? ''), mandatory: false };
  },
  async act() {
    return undefined;
  },
  decide: ordinaryCombatDecision,
};
