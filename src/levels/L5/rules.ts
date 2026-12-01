/** Level 5 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';
import { l5 } from './data';

export const level5Rules = levelRules({
  perception: { closeAwarenessAll: true, hearingM: 6, hearingFloor: true },
  followers: {
    tracking: 'brisk-boost',
    speedClamp: { ms: l5.follow.runMs, catchUp: 'escort' },
    startDelayScale: 0.3,
    temperament: false,
    swayM: 0.18,
    briskSkipsSway: true,
    routeFollowers: 'companion',
    corpseDetour: true,
    escortCombat: true,
  },
  companion: { contactYield: true, yieldTicks: 30 },
  world: { npcTable: npcTable(5) },
  contact: { column: true },
  outbreak: { armsSurvivors: true },
  infected: { ignoresDistantShots: true, shotRushM: 12, alphaAuthoredSight: true, alphaRetargetsByHearing: false },
});
