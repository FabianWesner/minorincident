/** Level 4 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';
import { l4 } from './data';

export const level4Rules = levelRules({
  weather: { timeline: [{ tick: 0, kind: 'clear' }] },
  civilians: { clearsStaleCower: true, nativeInfectedModels: true, refugeDoors: true },
  allies: { civiliansGuardHaven: true, releasesRunAtPost: true },
  director: { characterCaps: l4.war.caps.characters, frameMarginM: 6 },
  world: { npcTable: npcTable(4) },
  infected: {
    alphaMix: ['brute', 'thrower', 'armoured'],
    // Posed convoy: body-clear passages that the civilian/player bake closes.
    infectedOnlyWalls: [],
    admissionClearanceM: 0.35,
    wideClearanceM: 0.7,
    pressMarksArmyApproach: true,
    contactBiteOnMove: true,
    courierRingSlots: true,
    keepsDownedHorde: true,
    authoredApproach: true,
    sightingKeepsFocus: 'same-target',
    alphaAuthoredSight: true,
    arrivalHold: 'courier-focus',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
  },
});
