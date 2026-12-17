/**
 * The bridge crash site where L9 ends and L10 begins (PO 2026-12-17: "The start of level 10 doesn't match the end of level 9 at all").
 * One definition for both districts, which share the global frame (D-CROSSING and D-CURE both sit at origin [0, 0]):
 * - D-CROSSING (L9) authors the gully, the sheared bridge kit and the crash anchors in layouts/D-CROSSING/layout.py with these numbers;
 *   tests/unit/content/crossing-crash.test.ts holds the generated anchors to them.
 * - D-CURE (L10) opens on the same spot: its layout copy (src/levels/L10/layout.ts) puts the kit where L9 has it, boxes in the gully
 *   (the river) and the far lip, and clears what L9's far bank does not have; L10 then stages the wreck from the committed hand-over
 *   (or from `wreck` here for a standalone L10) and starts the courier where L9 left her.
 */
export const crossingCrash = {
  /** The collapsed span's gully across the road: centre x, half width, depth and the length it tapers out over (L9 layout.py). */
  gully: { x: 516, half: 8, depth: 5.5 },
  /** The sheared bridge kit (visual only), centred on the gully. */
  kit: { assetId: 'kit.crossing-crash', x: 516, z: 0 },
  /** Where the APC lands on the far shoulder against the railing (L9 anchor `crash-wreck`); yaw east, as it drove onto the deck. */
  wreck: { archetype: 'vehicle.military-apc', x: 531, z: 9, yaw: 0 },
  /** Where she is thrown clear on the far lip (L9 anchor `crawl-start`): the L10 start for a standalone L10. */
  courier: { x: 527.5, z: 2.6 },
} as const;

/** The through road on the far bank, from the gully lip to the end of L9's road (12 m, crowned macadam, 72 m texture repeat). */
export const farBankRoad = { toX: 550, width: 12, height: 0.029, repeatM: 72 } as const;

/** The gully's sunken stretch the backdrop plane must leave open (DistrictArt.backdropHole), [x0, x1, z0, z1]. */
export const crossingGullyHole = [
  crossingCrash.gully.x - crossingCrash.gully.half,
  crossingCrash.gully.x + crossingCrash.gully.half,
  -90,
  90,
] as const;

