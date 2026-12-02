/** Owns the level's visible combat target and engagement range policy. */
import { ordinaryCombatPolicy } from '../../../../playtest/combat-policy';
import { fightEscape } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { ordinaryCombatDecision } from '../../../../playtest/combat-policy';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  async act(event) {
    if (event.phase === 'melee')
      return fightEscape(event.eyes, { ...event.services, threat: event.threat, now: event.now, state: event.state });
    return undefined;
  },
  decide: ordinaryCombatDecision,
};
