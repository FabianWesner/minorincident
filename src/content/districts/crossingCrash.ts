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

/** True for a point inside the gully box (the river and both banks): nobody walks or stands there. */
export const inCrossingGully = (x: number, z: number, margin = 0): boolean =>
  Math.abs(x - crossingCrash.gully.x) <= crossingCrash.gully.half + margin && Math.abs(z) <= 90;
