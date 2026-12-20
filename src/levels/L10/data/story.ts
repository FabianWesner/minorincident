/** PO 2026-11-08: the hangar is a protected, enterable story space between the hunt and final delivery. */
export const cureHangar = {
  centre: { x: 1327, z: 66 },
  entrance: { x: 1327, z: 53 },
  // Leave the central approach free when the courier stops on the sill.
  companionEntry: { x: 1328.4, z: 54.5 },
  outside: { x: 1327, z: 43 },
  min: { x: 1309.5, z: 53 },
  max: { x: 1344.5, z: 79 },
  terminal: { x: 1319, z: 66 },
  canister: { x: 1325, z: 66 },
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
  // Round the paddock fence between the duplex and the north row of houses.
  { x: 817, z: 80, detourZ: 104, approachX: 814.5 },
  { x: 1157, z: -75, detourZ: -115 },
  // Take the alley before the burnt shops. Turning beside the fence runs into the storefront.
  { x: 1580, z: 95, detourZ: 135, approachX: 1534 },
  // The objective-bearing field crossings need the same escape choice as the road.
  { x: 805, z: -12, detourZ: -52 },
  { x: 1140, z: -2, detourZ: 38 },
] as const;
/** Midway refuge on the farm road beyond the gap. */
export const cureFringeCheckpoint = { id: 'cure-fringe-mid', after: 'cure-residential', x: 822, at: { x: 822, z: 80 } } as const;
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
export const cureCorgiToy = { x: 843, z: 83 };
