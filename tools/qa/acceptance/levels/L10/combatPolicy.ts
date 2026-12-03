/** Owns the level's visible combat target and engagement range policy. */
import { mandatoryBoss } from './playtest';
import { selectCombatWeapon } from '../../../../playtest/combat';
import { ordinaryCombatPolicy, chooseCombatEquipment } from '../../../../playtest/combat-policy';
import { fightTravel, recoverCoverTravel, dodgeFinale } from './playtest';
import { coverDistance } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { defaultCombatReach, combatCandidates } from '../../../../playtest/combat-policy';
import { rangedWeaponPattern as ranged, prioritizeAllyThreat } from '../../../../playtest/combat';
import { combatReach, priorityThreat } from './playtest';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  status(eyes) {
    return { ...ordinaryCombatPolicy.status(eyes), mandatory: mandatoryBoss(eyes) };
  },
  equipment: state => chooseCombatEquipment(state, selectCombatWeapon, true),
  async act(event) {
    if (event.phase === 'travel')
      return (await fightTravel(event.eyes, event.threat, event.now, { ...event.services, state: event.state, ranged })) ? true : undefined;
    if (event.phase === 'ranged') {
      if (await recoverCoverTravel(event.eyes, event.now, event.services.ring, event.state, event.services.releaseAim)) return false;
      if (await dodgeFinale(event.eyes, event.threat, event.now, { ...event.services, state: event.state })) return true;
    }
    return undefined;
  },
  decide(state) {
    const e = state.eyes,
      reach = combatReach(e, ranged.test(e.player?.current ?? '')) ?? defaultCombatReach(state);
    const unarmed = !e.player?.current || /fists|kick|unarmed/.test(e.player.current);
    const { visible, allyThreat } = combatCandidates(state, reach, 16, unarmed ? [] : e.allies);
    return {
      cover: { goal: state.ring ?? null, distance: coverDistance(e) },
      reach,
      target: prioritizeAllyThreat(unarmed, priorityThreat(e, visible) ?? visible[0], allyThreat),
    };
  },
};
