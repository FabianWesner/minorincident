/** Level 1 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';
import { l1v2 } from './data';

export const level1Rules = levelRules({
  weather: {
    timeline: [
      { tick: 0, kind: 'clear' },
      { tick: 45 * 60, kind: 'clouds', blend: 40 },
    ],
  },
  combat: {
    playerMelee: {
      fists: l1v2.combat.unarmedDamage[0],
      bat: l1v2.combat.batDamage,
      batFinisher: l1v2.combat.batFinisherDamage,
      finisherFromBase: 30,
    },
  },
  world: { actorEpoch: 78, npcTable: npcTable(1) },
  props: { clearExitAnchor: 'garage-door', alarmsArmOn: 'l1.blast' },
  outbreak: { infectedCrowdModels: ['inf.common-worker'], retiresFarInfected: true, noiseEvents: ['l1.blast', 'l1.screams'] },
  infected: { infectedOnlyWalls: [], admissionClearanceM: 0.35, strictHumanRoutes: true, ignoresDistantShots: true },
});
