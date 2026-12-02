import type { CourierMelee } from '../../sim/level/level';
import type { GameEvent } from '../../sim/world/types';
import { l1v2 } from './data';
/** Level 1 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';

/** The authored courier melee values (fists, bat, bat finisher). */
const courierMelee: CourierMelee = {
  fists: l1v2.combat.unarmedDamage[0],
  bat: l1v2.combat.batDamage,
  batFinisher: l1v2.combat.batFinisherDamage,
  finisherFromBase: 30,
};
const infectedCrowdModels = ['inf.common-worker'];
const noiseEvents: GameEvent['type'][] = ['l1.blast', 'l1.screams'];

export const level1Rules = levelRules({
  props: { alarmsArmOn: 'l1.blast' },
  damage: { courierMelee },
  civilians: { infectedCrowdModels, noiseEvents },
  weather: {
    timeline: [
      { tick: 0, kind: 'clear' },
      { tick: 45 * 60, kind: 'clouds', blend: 40 },
    ],
  },
  world: { clearExitAnchor: 'garage-door', npcTable: npcTable(1) },
  infected: { infectedOnlyWalls: [], admissionClearanceM: 0.35, ignoresDistantShots: true, retiresFarInfected: true },
});
