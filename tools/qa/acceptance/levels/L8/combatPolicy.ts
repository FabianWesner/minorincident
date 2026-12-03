/** Owns the level's visible combat target and engagement range policy. */
import { selectCombatWeapon } from '../../../../playtest/combat';
import { ordinaryCombatPolicy, chooseCombatEquipment } from '../../../../playtest/combat-policy';
import { sidestep } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { ordinaryCombatDecision } from '../../../../playtest/combat-policy';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  equipment: state => chooseCombatEquipment(state, selectCombatWeapon, false),
  async act(event) {
    if (event.phase === 'cover') {
      const state = { keys: event.keys, lastCrowdKick: event.state.lastCrowdKick };
      await sidestep(event.eyes, event.now, { ...event.services, state });
      event.keys = state.keys;
      event.state.lastCrowdKick = state.lastCrowdKick;
    }
    return undefined;
  },
  decide: ordinaryCombatDecision,
};
