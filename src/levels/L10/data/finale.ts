import type { GunPlacement } from '../../../data/minigun';
import { cureFinaleLanes } from '../../../content/districts/cureFinale';
/**
 * E32 §5.7 / L10-A7: finale assembly anchors of the R7 dispersal complex, authored for the L10-D4 district lane.
 * Local frame in metres, ground plane [x, z] like every layout and scene spec; the console is the origin and the whole hold
 * zone is the 40 m disc around it (PO 2026-11-08). D4 maps the frame to the world with one offset (console world position). `yaw` is the
 * placement yaw in degrees (scene-spec convention, 0 = the asset's +X front towards +x); only 0 and 180 are used so the
 * footprint stays an exact axis-aligned box even for the off-centre assets (platform stair, tank outlets).
 * Orchestrator defaults, changeable after measurement. tests/unit/data/l10-finale-anchors.test.ts and the arena Scene Lab
 * specs (specs/scenes/catalog/asset-l10-dispersal-arena*.json, generated from this file) validate the geometry.
 */
export type FinaleRole = 'console' | 'platform' | 'cover' | 'backdrop' | 'pipe-run';
export interface FinaleProp {
  id: string;
  role: FinaleRole;
  asset: string;
  at: [number, number];
  yaw: 0 | 180;
}
export interface Box {
  min: [number, number];
  max: [number, number];
}
export interface FinaleBreaker {
  id: string;
  at: [number, number];
  yaw: 0 | 180;
}
/** Authored breaker props on the arena apron, all outside the 40 m hold disc and clear of geometry. */
export const finaleBreakers: readonly FinaleBreaker[] = [
  { id: 'breaker-a', at: [41, 0], yaw: 0 },
  { id: 'breaker-b', at: [0, -41.2], yaw: 0 },
  { id: 'breaker-c', at: [10.7, -39.8], yaw: 0 },
];
/** The two power trips of the 60 s charge: fraction of 3,600 ticks and the breaker that goes dark. */
export const finalePowerTrips = [
  { atFraction: 0.35, breaker: 0, roles: ['infected.runner', 'infected.runner', 'infected.sprinter'] },
  { atFraction: 0.7, breaker: 1, roles: ['infected.runner', 'infected.sprinter', 'infected.firefighter'] },
] as const;
export const finaleBreaker = { radiusM: 2.2, holdS: 1.5, squadRadiusM: 3.4 } as const;
/** Deterministic authored breaker box for a power trip: varies by seed, the two trips never share a box. */
export function tripBreaker(seed: number, trip: number): number {
  const count = finaleBreakers.length,
    base = finalePowerTrips[trip]?.breaker ?? 0,
    shift = ((Math.trunc(seed) % count) + count) % count;
  return (base + shift) % count;
}

export const finale = {
  /** E32 §5.7: charge only advances while the player is within this planar distance of the console. */
  holdRadius: 40,
  /** The three authored breaker boxes, the two power trips and their reset ring. */
  breakers: finaleBreakers,
  powerTrips: finalePowerTrips,
  breaker: finaleBreaker,
  /** The Mega is held outside until this charge fraction, then breaches the east perimeter wall and heads for the console. */
  entrance: {
    atFraction: 0.8,
    /** Perimeter wall breach in the console's local frame: east wall, 11 m opening centred on the console line. */
    wall: [55, 0] as [number, number],
    wallHalfM: 5.5,
    wallHeightM: 3.2,
    wallAsset: 'prop.cure-mil-fence',
    wallPlacement: 'l10-setpiece-breach-wall',
    wallScale: [3.4, 1.3, 1] as [number, number, number],
    /** Hidden staging point outside the east wall (relative to the console). */
    stage: [62, 0] as [number, number],
    /** Where the Mega lands after breaking the wall (relative to the console). */
    burst: [53, 0] as [number, number],
    /** The console cable the Mega rips if it reaches the operator position. */
    reachRadiusM: 4,
    cableLossFraction: 0.15,
  },
  serviceEntry: { at: [10, -6] as [number, number], spawn: [4, -6] as [number, number] },
  /** r31-megafight: once the charge has started and the Mega has entered the yard, it stays within this distance of the console
   * (the arena disc with the machinery, tanks and gate). A courier who runs further out does not drag it away: it waits at the edge
   * and goes back in with her. Spec: "leash/return when it drifts beyond ~25 m from the console". */
  leashRadius: 25,
  /** r42-arenas (r41-vqa: 'there is no arena edge ... the courier ran 200 m and 340 m out into an empty dark plain'): once the Mega is in the yard a service-fence square of this half-size (m) closes around the console and stays until the cure is released. */
  perimeterHalf: 55,
  /** Electric fence, two metres clear of the pipe run. */
  gateOffsetZ: 26,
  /** The Mega must be within this distance of the console before the perimeter closes (it arrives from the west road and must not be walled out). */
  perimeterArm: 45,
  /** The HUD says "Back to the dispersal arena" only for a courier this far from the console (the Mega is then at the leash edge). */
  fightRadius: 33,
  /** E32 §5.7: the mounted gun stands at most this far from the console. */
  gunMaxDistance: 20,
  console: {
    id: 'console',
    asset: 'kit.dispersal-console',
    at: [0, 0] as [number, number],
    yaw: 0 as const,
    operator: [1, 0] as [number, number],
  },
  /** Mounted rotary minigun on the central service platform (deck 3 m above ground; wpn.minigun-mounted). In a scene spec a
   * 3-element prop `at` is [x, y, z]: the gun is placed at [x, deckHeight, z]. */
  gun: { id: 'gun', asset: 'wpn.minigun-mounted', at: [-10, -6] as [number, number], yaw: 0 as const, deckHeight: 3, platform: 'platform' },
  /** Stair of the central platform: foot on the ground 6 m from the console, top on the deck. */
  platformStair: { at: [0.2, -6] as [number, number], top: [-4, -6] as [number, number], topHeight: 3 },
  /** Cure installation (consumes the carried canister, captures `cure-disperse-ready`): in front of the bullet tank outlet. */
  installation: { id: 'cure-install', at: [6.5, -12] as [number, number], facing: 180, tank: 'tank-a', port: 'portOutlet' },
  /** Approach from R6, heading +x towards the arena (D4 chains its first point to the region seam). */
  arrival: {
    id: 'arrival',
    at: [-60, 2] as [number, number],
    route: [
      [-60, 2],
      [-45, 2],
      [-32, 4],
      [-22, 2],
    ] as [number, number][],
  },
  props: [
    { id: 'console', role: 'console', asset: 'kit.dispersal-console', at: [0, 0], yaw: 0 },
    { id: 'platform', role: 'platform', asset: 'kit.dispersal-platform', at: [-8, -6], yaw: 0 },
    { id: 'tank-a', role: 'cover', asset: 'kit.dispersal-tank-bullet', at: [14, -12], yaw: 180 },
    { id: 'tank-b', role: 'cover', asset: 'kit.dispersal-tank-bullet', at: [-14, 14], yaw: 0 },
    { id: 'sphere', role: 'cover', asset: 'kit.dispersal-tank-sphere', at: [22, 16], yaw: 180 },
    { id: 'tower-e', role: 'backdrop', asset: 'kit.dispersal-filtration-tower', at: [31, -4], yaw: 0 },
    { id: 'tower-nw', role: 'backdrop', asset: 'kit.dispersal-filtration-tower', at: [-30, 26], yaw: 180 },
    { id: 'fan-w', role: 'backdrop', asset: 'kit.dispersal-fan-housing', at: [-38, -16], yaw: 0 },
    { id: 'hall-s', role: 'backdrop', asset: 'kit.dispersal-turbine-hall', at: [0, -32], yaw: 0 },
    { id: 'pipe-straight', role: 'pipe-run', asset: 'kit.dispersal-pipe-straight', at: [-8.1, 32], yaw: 0 },
    { id: 'pipe-tee', role: 'pipe-run', asset: 'kit.dispersal-pipe-tee', at: [0, 32], yaw: 0 },
    { id: 'pipe-elbow', role: 'pipe-run', asset: 'kit.dispersal-pipe-elbow', at: [8.1, 32], yaw: 0 },
  ] as FinaleProp[],
  /** Connected rocket-dodge / run lanes (src/content/districts/cureFinale.ts: the D-CURE anchors name them). */
  lanes: cureFinaleLanes,
};

/** The finale gun in world metres: `origin` is the console's world position (D4 maps the local frame with one offset). */
export function finaleGunPlacement(origin: { x: number; z: number } = { x: 0, z: 0 }): GunPlacement {
  const { at, deckHeight, yaw } = finale.gun;
  return { x: origin.x + at[0], z: origin.z + at[1], y: deckHeight, yaw, shielded: true };
}
