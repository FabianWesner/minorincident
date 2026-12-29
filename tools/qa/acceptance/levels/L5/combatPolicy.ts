/** Owns the level's visible combat target and engagement range policy. */
import { combatWeapon } from './playtest';
import { ordinaryCombatPolicy, chooseCombatEquipment } from '../../../../playtest/combat-policy';
import { holdAgainstContact } from './playtest';
import { coverDistance, coverTarget } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { defaultCombatReach, combatCandidates } from '../../../../playtest/combat-policy';
import { prioritizeAllyThreat } from '../../../../playtest/combat';
import { combatReach } from './playtest';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  equipment: state => chooseCombatEquipment(state, combatWeapon, false),
  async act(event) {
    if (event.phase === 'cover' && event.keys.length && holdAgainstContact(event.eyes)) event.keys = [];
    return undefined;
  },
  decide(state) {
    const e = state.eyes,
      reach = combatReach() ?? defaultCombatReach(state);
    const unarmed = !e.player?.current || /fists|kick|unarmed/.test(e.player.current);
    const { visible, allyThreat } = combatCandidates(state, reach, 16, unarmed ? [] : e.allies);
    return {
      cover: { goal: coverTarget(e) ?? state.ring ?? null, distance: coverDistance(e) },
      reach,
      target: prioritizeAllyThreat(unarmed, visible[0], allyThreat),
    };
  },
};
