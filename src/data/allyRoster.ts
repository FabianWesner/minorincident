/**
 * Ally stat blocks shared across the campaign: firefighters and officers (first seen in L2), the police crew (L3) and the
 * army line (L4). Levels that field these allies read them here; each level's own table keeps its keys by reference.
 */

/** Firefighters and police officers: view cone, guard and regroup radii, melee and gun stats. */
export const civicAllies = {
  coneDeg: 140,
  rangeM: 16,
  regroupM: 6,
  /** engageM: they guard the doors and the people coming out, they do not clear the streets. */
  /**
   * PO 2026-10-09 (verbatim): "When firefighter fight Zombies, then they need to make fight moves. Also they are currently too
   * strong". Helpers, not killers: was hp 100, 25 damage every 0.8 s (a 40 hp runner fell in 2 hits / 1.6 s, as fast as the
   * courier's bat); now 14 damage every 1.3 s (3 hits, about 2.6 s per runner, the courier's bat needs 2 hits at ~0.35 s) and
   * hp 70 (4 infected bites at 10 x 1.8), so three infected overwhelm one. Windup 0.4 s = the swing clip's strike frame.
   * engageM 8 (was 10): they guard the doors and the people coming out.
   */
  firefighter: { hp: 70, damage: 14, swingS: 1.3, reachM: 1.8, windupS: 0.4, moveMs: 3.8, rescueWindowS: 1, engageM: 8 },
  officer: { hp: 100, damage: 40, shotS: 0.7, rangeM: 15 },
} as const;

/** The police crew on the highway deck (L3) and the guards that reuse it later (L7, L8). */
export const policeAllies = {
  hp: 150,
  gun: { damage: 25, shotS: 0.45, rangeM: 26, nearM: 20, hitNear: 0.85, hitFar: 0.5 },
} as const;

/** The army line (L4) and the soldiers that reuse it later (L3 heavy gunner, L10, armed pickups). */
export const armyAllies = {
  hp: 120,
  /** PO 2026-10-13 ("they kill all Zombies before i see them myself"): near the player the view rule (Allies.ts, option 3) caps
   * what an ally may shoot; away from the player these ranges apply as before. */
  rifle: { damage: 18, shotS: 0.4, rangeM: 26, nearM: 20, hitNear: 0.65, hitFar: 0.35 },
  hmg: { damage: 30, shotS: 0.16, rangeM: 40, nearM: 30, hitNear: 0.7, hitFar: 0.4 },
  /** Engagement radius around the post: the line holds ground. */
  postRangeM: 24,
  hmgRangeM: 36,
  moveMs: 3.8,
} as const;

/** Armed civilians (first armed in L4): HP, armed share, panic, the civilian pistol and hunting rifle, improvised melee. */
export const armedCivilians = {
  hp: 80,
  armedShare: 0.4,
  panicInfected: 3,
  panicRadiusM: 4,
  panicS: 6,
  pistol: { damage: 20, shotS: 0.7, rangeM: 12, nearM: 8, hitNear: 0.5, hitFar: 0.25 },
  rifle: { damage: 60, shotS: 0.6 / 1, rangeM: 16, nearM: 10, hitNear: 0.6, hitFar: 0.4 },
  /** Improvised melee (bat, pipe, crowbar): the firefighter swing with these numbers. */
  melee: { damage: 24, reachM: 1.9, swingS: 0.8 },
};
