/** Level 4 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { regularInfectedModels } from '../../data/crowdAppearance';
import { npcTable } from '../../data/npcs';
import { l4BreakableLine } from './layout';
import { l4, l4InfectedArchetypes } from './data';

export const level4Rules = levelRules({
  props: { wire: { group: 'l4-wall', climbers: l4InfectedArchetypes } },
  weather: { timeline: [{ tick: 0, kind: 'clear' }] },
  civilians: { clearsStaleCower: true, nativeInfectedModels: regularInfectedModels, refugeDoors: true },
  allies: { civilianGuardM: 8, runReleaseM: 0.35, finishAreas: [{ ...l4.perimeter, reachM: 6 }] },
  director: { characterCaps: l4.war.caps.characters, frameMarginM: 6 },
  world: { npcTable: npcTable(4), replacedPlacements: { 'D-FAIR': l4BreakableLine.map(line => line.placementId) } },
  infected: {
    nativeContactArchetypes: l4InfectedArchetypes,
    alphaMix: ['brute', 'thrower', 'armoured'],
    // Posed convoy: body-clear passages that the civilian/player bake closes.
    infectedOnlyWalls: [],
    admissionClearanceM: 0.35,
    wideClearanceM: 0.7,
    pressMarksArmyApproach: true,
    movingBiteLimitM: Infinity,
    courierRingMaxM: 7,
    keepsDownedHorde: true,
    authoredApproach: true,
    sightingKeepsFocus: 'same-target',
    alphaAuthoredSight: true,
    arrivalHold: 'courier-focus',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
  },
});
