/** Owns the level's visible combat target and engagement range policy. */
import { ordinaryCombatPolicy } from '../../../../playtest/combat-policy';
import { fightHold } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { ordinaryCombatDecision } from '../../../../playtest/combat-policy';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  async act(event) {
    if (event.phase === 'prepare') return fightHold(event.eyes, event.services);
    return undefined;
  },
  decide: ordinaryCombatDecision,
};
