/**
 * Post-seal walk-in cohorts on the route legs between enclosures that are not covered by the three outer regions
 * (LevelEightZoo.region: north 1, south 2, east 4; plaza 8). The first time the courier stands in one of these rects a
 * cohort of `count` ordinary runners climbs in over the cell fence nearest perimeter gate `gate`, out of her view
 * (zoo/gates.ts releaseGate / sealedEntry), and hunts her.
 *
 * PO UAT 2026-12-12 (UAT 4): "also L8 is missing Zombies. I walked to Flamingos and then to Lions without meeting a single
 * Zombie". The pond-to-lion corridor (x -46..-14 between the two enclosures) and the lion-to-primate connector lay in no
 * region, so no cohort was ever released on those two legs. Ordinary infected, same stats as everywhere.
 */
export interface L8LegWave {
  bit: number;
  gate: number;
  count: number;
  rect: { x0: number; z0: number; x1: number; z1: number };
  /** Ambush ahead: once `afterArena` is cleared (she is still inside it, her group waiting outside its entry) the cohort
   * climbs in at `at`, out of her view on the leg ahead, and meets her at the exit before the group's guns. */
  ambush?: { afterArena: string; at: { x: number; z: number } };
}
export const l8LegWaves: readonly L8LegWave[] = [
  // Pond exit (-14, -32) to the lion entry (-46, -32): the cell between the two enclosures.
  // Coordinator 2026-12-13: 'the soldiers kill the runners before they reach her' -> six, waiting ahead at the lion end
  // (the strip west of the corridor wall, out of view from the pond; they come through the wall gap at z -34..-30).
  {
    bit: 16,
    gate: 2,
    count: 6,
    rect: { x0: -45, z0: -50, x1: -16.5, z1: -14 },
    ambush: { afterArena: 'flamingo', at: { x: -43, z: -42 } },
  },
  // Lion exit (-60, -18) to the primate entry (-20, 20): the connector north of the lion habitat, west of the plaza.
  { bit: 32, gate: 2, count: 4, rect: { x0: -74, z0: -16, x1: -23, z1: 10 } },
];

/** Rings (m from the courier) searched in order for a post-seal cohort's out-of-view climb-in point (zoo/gates.ts
 * sealedEntry); the far ring only when the near one has no point out of her view. */
export const l8SealedEntryRings = [
  { from: 18, to: 26 },
  { from: 26, to: 40 },
] as const;

/** Walk from a post-seal climb-in point to the courier, as a multiple of its straight distance (zoo/gates.ts sealedEntry):
 * a point within `direct` wins over a closer-to-the-gate one within `fallback` (a detour round a parallel fence). */
export const l8SealedEntryWalk = { direct: 1.5, fallback: 2 } as const;
