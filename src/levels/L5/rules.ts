/** Level 5 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';
import { npcTable } from '../../data/npcs';
import { l5 } from './data';

export const level5Rules = levelRules({
  weather: {
    timeline: [
      { tick: 0, kind: 'ash' },
      { tick: 60 * 60, kind: 'fog', blend: 60, preset: { flakes: 0.35, wind: 0.04, clouds: 0.2 } },
    ],
  },
  perception: { closeAwarenessAll: true, hearingM: 6, hearingFloor: true },
  followers: {
    tracking: { companion: 'brisk', brisk: 'brisk', calm: 'own' },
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
  infected: {
    alphaMix: ['brute', 'thrower', 'leaper'],
    ignoresDistantShots: true,
    shotRushM: 12,
    alphaAuthoredSight: true,
    alphaRetargetsByHearing: false,
  },
});
