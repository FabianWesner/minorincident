/** Level 9 values for the shared systems (src/sim/level/levelRules.ts lists every field and its default). */
import { levelRules } from '../../sim/level/levelRules';

export const level9Rules = levelRules({
  companion: { brakeResponse: { acceleration: 6, jerk: 48 } },
  perception: { concealedSightM: Infinity, openSightM: Infinity },
  vehicles: { surfaceCaps: [{ district: 'D-CROSSING', capMs: 12, exemptSurfaces: ['asphalt'] }] },
  // E31 dry night: light wind/dust without rain, dawn or sightline-obscuring fog.
  weather: { timeline: [{ tick: 0, kind: 'wind', preset: { wind: 0.2, clouds: 0.15 } }] },
  // The roadblock cohort issues several scripted routes at once: a lower cap spreads their searches over ticks.
  infected: { focusRetention: 'never', alphaMix: ['leaper', 'thrower'], routeBudget: 500 },
});
