/** Level 4 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';
import { l4, l4InfectedArchetypes } from './data';

export const level4Rules = levelRules({
  weather: { timeline: [{ tick: 0, kind: 'clear' }] },
  director: { lowTierCap: l4.war.caps.infected.low, characterCaps: l4.war.caps.characters, frameMarginM: 6 },
  world: { actorEpoch: 24, npcTable: npcTable(4) },
  contact: { emergingSolid: true },
  props: { wireGroup: 'l4-wall', wireClimbers: l4InfectedArchetypes },
  outbreak: { clearsStaleCower: true, nativeInfectedModels: true, refugeDoors: true, keepsDownedHorde: true },
  allies: { perimeter: l4.perimeter, civiliansGuardHaven: true, releasesRunAtPost: true },
  infected: {
    alphaMix: ['brute', 'thrower', 'armoured'],
    // Posed convoy: body-clear passages that the civilian/player bake closes.
    infectedOnlyWalls: [],
    admissionClearanceM: 0.35,
    wideClearanceM: 0.7,
    authoredApproach: true,
    sightingKeepsFocus: 'same-target',
    alphaAuthoredSight: true,
    arrivalHold: 'courier-focus',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
    pressMarksArmyApproach: true,
    contactBiteOnMove: true,
    courierRingSlots: true,
    nativeContactArchetypes: l4InfectedArchetypes,
  },
});
