/** Level 4 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { regularInfectedModels } from '../../data/crowdAppearance';
import { npcTable } from '../../data/npcs';
import { l4BreakableLine } from './layout';
import { l4, l4InfectedArchetypes } from './data';

/** PO 2026-12-18 (QA: the siren run was a death loop, each respawn landed inside the horde): every L4 camp, siren and key checkpoint
 * clears 14 m, blinds pursuers within 40 m for 8 s and keeps the courier invulnerable for 4 s, long enough to ring the siren (1.2 s). */
const retryMercy = { clearM: 14, pursueM: 40, delayS: 8, graceS: 4 };
const mercy = Object.fromEntries(['turn', 'key', 'line-1', 'nests', 'armor', 'line-break'].map(checkpoint => [checkpoint, retryMercy]));

export const level4Rules = levelRules({
  companion: { brakeResponse: { acceleration: 6, jerk: 48 } },
  perception: { concealedSightM: Infinity, openSightM: Infinity },
  weather: { timeline: [{ tick: 0, kind: 'clear' }] },
  civilians: { nativeInfectedModels: regularInfectedModels },
  allies: { civilianGuardM: 8, finishAreas: [{ ...l4.perimeter, reachM: 6 }] },
  director: { characterCaps: l4.war.caps.characters, frameMarginM: 6 },
  respawn: { mercy },
  world: { npcTable: npcTable(4), replacedPlacements: { 'D-FAIR': l4BreakableLine.map(line => line.placementId) } },
  infected: {
    nativeContactArchetypes: l4InfectedArchetypes,
    alphaMix: ['brute', 'thrower', 'armoured'],
    // Posed convoy: body-clear passages that the civilian/player bake closes.
    infectedOnlyWalls: [],
    admissionClearanceM: 0.35,
    courierRingMaxM: 7,
    alphaAuthoredSight: true,
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
    focusRetention: 'authored-or-same-target',
  },
});
