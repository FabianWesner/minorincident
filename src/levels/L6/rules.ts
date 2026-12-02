/** Level 6 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';
import { npcTable } from '../../data/npcs';

export const level6Rules = levelRules({
  followers: { tracking: { companion: 'own', brisk: 'leader-moving', calm: 'leader-moving' } },
  world: { npcTable: npcTable(6) },
  weather: { timeline: [{ tick: 0, kind: 'none' }] },
  props: { playerBarricades: true },
  infected: {
    alphaMix: ['screamer', 'leaper'],
    sightingKeepsFocus: 'same-target',
    arrivalHold: 'always',
    arrivalsKeepDestination: true,
    pressHoldsTarget: true,
  },
});
