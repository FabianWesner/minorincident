/** PO 2026-11-08: the hangar is a protected, enterable story space between the hunt and final delivery. */
export const cureHangar = {
  centre: { x: 2707, z: 66 },
  entrance: { x: 2707, z: 53 },
  outside: { x: 2707, z: 43 },
  min: { x: 2689.5, z: 53 },
  max: { x: 2724.5, z: 79 },
  terminal: { x: 2699, z: 66 },
  canister: { x: 2705, z: 66 },
} as const;
export function insideCureHangar(p: { x: number; z: number }, margin = 0): boolean {
  return (
    p.x >= cureHangar.min.x + margin &&
    p.x <= cureHangar.max.x - margin &&
    p.z >= cureHangar.min.z + margin &&
    p.z <= cureHangar.max.z - margin
  );
}
/** These fences have a courier-width opening; the stalker's authored route goes around the long end. */
export const cureEscapeGaps = [
  { x: 937, z: 80, detourZ: 120 },
  { x: 2137, z: -75, detourZ: -115 },
  { x: 3317, z: 95, detourZ: 135 },
  // The objective-bearing field crossings need the same escape choice as the road.
  { x: 925, z: -12, detourZ: -52 },
  { x: 2110, z: -2, detourZ: 38 },
] as const;
/** Midway recovery point on the ~600 m residential-fringe route (`cure-residential` at x 740 to `cure-industrial` at x
 * 1237): committed when the courier first passes `x` while the residential checkpoint is current, at the authored route
 * point `at` (the farm road after the fence gate). Without it a death near the industrial edge cost a ~430 m walk back
 * (g-headless-qa, orchestrator decision 2026-12-13). */
export const cureFringeCheckpoint = { id: 'cure-fringe-mid', after: 'cure-residential', x: 990, at: { x: 990, z: 80 } } as const;
/** L10 rack capacity: leaves room for carried actions and checkpoint compatibility. */
export const cureRackCapacity = 32;
/** The weapons the courier can gain in L10 (the hangar armory, the farm and the route); the HUD's rack slots. */
export const cureRackPickups = [
  'weapon.machete',
  'weapon.handgun',
  'weapon.shotgun',
  'weapon.assault-rifle',
  'weapon.hunting-rifle',
  'weapon.nail-gun',
  'weapon.flamethrower',
  'weapon.rocket-launcher',
  'weapon.molotov',
  'weapon.pipe-bomb',
] as const;
/** Exact line IDs from docs/design/story-script.md. Durations are active simulation ticks. */
export const cureHangarConversation = [
  ['L10.voss-intro', 180],
  ['L10.voss-sample', 360],
  ['L10.courier-carried', 120],
  ['L10.voss-cure', 180],
  ['L10.voss-delivery', 420],
  ['L10.ruiz', 300],
  ['L10.voss-prototype', 180],
  ['L10.sam-coming', 120],
  ['L10.voss-stay', 180],
  ['L10.sam-delivery', 180],
] as const;

/** Optional porch find in the dead R2 house; never an objective or weapon slot. */
export const cureCorgiToy = { x: 1013, z: 83 };
