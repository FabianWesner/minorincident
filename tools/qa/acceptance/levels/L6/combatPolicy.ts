/** Owns the level's visible combat target and engagement range policy. */
import { ordinaryCombatPolicy } from '../../../../playtest/combat-policy';
import { createCrowdController, alarmKeys } from './playtest';
import { fightUnarmed } from './playtest';
import type { CombatPolicy } from '../../../../playtest/combat-policy';
import { defaultCombatReach, combatCandidates } from '../../../../playtest/combat-policy';
import { prioritizeAllyThreat } from '../../../../playtest/combat';
import { combatReach, allyThreatReach, canCoverUnarmed, visibleGroupThreat } from './playtest';
export const combatPolicy: CombatPolicy = {
  ...ordinaryCombatPolicy,
  fork() {
    const crowd = createCrowdController();
    return {
      ...combatPolicy,
      observeEquipment: (eyes, now) => crowd.weapon(eyes, now),
      async act(event) {
        if (event.phase === 'retreat')
          return (await crowd.retreat(event.eyes, { ...event.services, state: event.state })) ? true : undefined;
        if (event.phase === 'crowd')
          return (await crowd.fight(event.eyes, event.threat, event.now, { ...event.services, state: event.state })) ? true : undefined;
        return combatPolicy.act(event);
      },
    };
  },
  async act(event) {
    if (event.phase === 'cover' && !event.keys.length) event.keys = alarmKeys(event.eyes, event.services.wasdToward);
    if (event.phase === 'melee') return fightUnarmed(event.eyes, event.threat, event.now, { ...event.services, state: event.state });
    return undefined;
  },
  decide(state) {
    const e = state.eyes,
      reach = combatReach() ?? defaultCombatReach(state);
    const unarmed = !e.player?.current || /fists|kick|unarmed/.test(e.player.current);
    const { visible } = combatCandidates(state, reach, allyThreatReach, []);
    const allyThreat = e.enemies.find(
      b =>
        b.d < allyThreatReach &&
        state.eligible(b) &&
        e.allies.some(a => (!unarmed || canCoverUnarmed(e, a, b.attacking === true)) && Math.hypot(a.x - b.x, a.z - b.z) < 2.5),
    );
    return { reach, target: visibleGroupThreat(e, state.eligible) ?? prioritizeAllyThreat(unarmed, visible[0], allyThreat) };
  },
};
