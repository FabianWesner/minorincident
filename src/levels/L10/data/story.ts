/** PO 2026-11-08: the hangar is a protected, enterable story space between the hunt and final delivery. */
// The canopy is cut away at close range. Paint the actual service pad beneath it.
export const motorPad = { width: 8.6, depth: 11.74, height: 0.176 } as const;

export const cureHangar = {
  centre: { x: 1057, z: 66 },
  entrance: { x: 1057, z: 53 },
  // Leave the central approach free when the courier stops on the sill.
  companionEntry: { x: 1058.4, z: 54.5 },
  outside: { x: 1057, z: 43 },
  min: { x: 1039.5, z: 53 },
  max: { x: 1074.5, z: 79 },
  terminal: { x: 1049, z: 66 },
  canister: { x: 1048, z: 73 },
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
  { x: 755, z: 80, detourZ: 104, approachX: 752.5 },
  { x: 962, z: -75, detourZ: -115 },
  // Take the alley before the burnt shops. Turning beside the fence runs into the storefront.
  { x: 1280, z: 95, detourZ: 135, approachX: 1234 },
  // The objective-bearing field crossings need the same escape choice as the road.
  { x: 743, z: -12, detourZ: -52 },
  { x: 945, z: -2, detourZ: 38 },
] as const;
/** Midway refuge on the farm road beyond the gap. */
export const cureFringeCheckpoint = { id: 'cure-fringe-mid', after: 'cure-residential', x: 760, at: { x: 760, z: 80 } } as const;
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
/** Exact line IDs from docs/design/story-script.md. Durations are active simulation ticks: a line with
 * a recording lasts as long as its voice and a breath; the last one goes on while she is already on her way. 40 s at most
 * (PO: L10 is long). */
export const cureHangarConversation = [
  ['L10.voss-intro', 187],
  ['L10.voss-sample', 455],
  ['L10.courier-carried', 108],
  ['L10.voss-cure', 83],
  ['L10.voss-delivery', 555],
  ['L10.ruiz', 398],
  ['L10.voss-prototype', 220],
  ['L10.sam-coming', 120],
  ['L10.voss-stay', 145],
  ['L10.sam-delivery', 54],
] as const;

/** Optional porch find in the dead R2 house; never an objective or weapon slot. */
export const cureCorgiToy = { x: 774, z: 83 };
