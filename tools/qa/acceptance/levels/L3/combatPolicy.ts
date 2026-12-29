/** Owns the level's visible combat target and engagement range policy. */
import { ordinaryCombatPolicy } from '../../../../playtest/combat-policy';
import { coverDistance } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { ordinaryCombatDecision } from '../../../../playtest/combat-policy';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  async act() {
    return undefined;
  },
  decide(state) {
    return { ...ordinaryCombatDecision(state), cover: { goal: state.ring ?? null, distance: coverDistance(state.eyes) } };
  },
};
