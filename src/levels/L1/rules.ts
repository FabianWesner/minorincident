/** Level 1 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { l1v2 } from './data';

export const level1Rules = levelRules({
  combat: {
    playerMelee: {
      fists: l1v2.combat.unarmedDamage[0],
      bat: l1v2.combat.batDamage,
      batFinisher: l1v2.combat.batFinisherDamage,
      finisherFromBase: 30,
    },
  },
  world: { npcTableLevel: 1 },
  props: { clearsGarageExit: true },
  outbreak: { infectedCrowdModels: ['inf.common-worker'], retiresFarInfected: true },
  infected: { infectedOnlyWalls: [], admissionClearanceM: 0.35, strictHumanRoutes: true, ignoresDistantShots: true },
});
