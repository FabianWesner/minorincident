/** Owns the level's visible combat target and engagement range policy. */
import { selectCombatWeapon } from '../../../../playtest/combat';
import { ordinaryCombatPolicy, chooseCombatEquipment } from '../../../../playtest/combat-policy';
import { coverDistance } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { ordinaryCombatDecision } from '../../../../playtest/combat-policy';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  equipment: state => chooseCombatEquipment(state, selectCombatWeapon, true),
  async act() {
    return undefined;
  },
  decide(state) {
    return { ...ordinaryCombatDecision(state), cover: { goal: state.ring ?? null, distance: coverDistance() } };
  },
};
