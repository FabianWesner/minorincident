/** Level 9 values for the shared systems (src/sim/missions/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/missions/levelRules';

export const level9Rules = levelRules({
  // E31 dry night: light wind/dust without rain, dawn or sightline-obscuring fog.
  weather: { timeline: [{ tick: 0, kind: 'wind', preset: { wind: 0.2, clouds: 0.15 } }] },
  followers: { routeFollowers: 'companion' },
  world: { actorEpoch: 665, safeCompanionCast: 'restored' },
  props: { keepsUnknownPushables: true },
  // The roadblock cohort issues several scripted routes at once: a lower cap spreads their searches over ticks.
  infected: { alphaMix: ['leaper', 'thrower'], routeBudget: 500 },
  vehicles: { offRoad: { district: 'D-CROSSING', topSpeedMs: 12 } },
});
