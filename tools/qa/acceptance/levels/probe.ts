/**
 * The level-probe contract of the sim observer (tools/qa/accept/observer.ts). The observer owns the hooks into the
 * simulation (update, spawn, events, attack starts) and every measurement that applies to all levels; a level probe
 * holds only what one level measures or excludes (its story windows, census exceptions, escort route, extra receipt
 * fields). Probes only read the world. Every hook is optional; the registry (registry.ts) builds one probe per level.
 */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot, GameEvent } from '../../../../src/sim/world/types';
import type { NavGrid } from '../../../../src/sim/nav/NavGrid';
import type { PathProbe } from '../../accept/census';
import type { FollowerPaceCoverage } from '../../accept/followerPace';

export type Point = { x: number; z: number };

/** Count the shared escort alarm in the common follower prompt receipt. */
export function countFollowerAlarms(ctx: ProbeContext): void {
  ctx.world.events.on('follower.alarm', event => {
    if (event.type === 'follower.alarm') ctx.prompts[event.kind]++;
  });
}

/** What the observer lends a probe for the threat census. */
export interface ProbeContext {
  readonly world: SimWorld;
  identity(e: EntitySnapshot): string;
  readonly paths: PathProbe;
  /** Live entity records in insertion order (cached per store revision). */
  entities(): readonly EntitySnapshot[];
  /** Follower prompt counters of the follower-wait receipt. */
  readonly prompts: { wait: number; attack: number; lost: number };
}

export interface LevelProbe {
  acceptance?(): object;
  capture?(world: SimWorld): object;
  threatReceipt?(world: SimWorld): object;
  // Acceptance observation.
  /** Extra subscriptions of the acceptance observation (installed once, before the level begins). */
  installAcceptance?(world: SimWorld): void;
  /** Before each simulation tick (after the first-tick capture). */
  beforeTick?(world: SimWorld): void;
  /** After a tick that advanced, before the shared per-tick observation; `before` is the courier's pre-tick position. */
  afterTick?(world: SimWorld, before: Point): void;
  /** Inside the shared per-tick observation; `alive` are the living, non-corpse infected. */
  observe?(world: SimWorld, alive: EntitySnapshot[]): void;
  /** Every emitted event, before its listeners run. */
  onEvent?(world: SimWorld, event: GameEvent): void;
  /** The level's quiet opening (no combat expected). */
  calm?(world: SimWorld): boolean;
  /** Story phase name for the acceptance phase ledger (falls back to the mission phase). */
  storyPhase?(world: SimWorld): string | undefined;

  // Threat observation.
  /** Controller phase for the `phase/<name>` threat window. */
  controllerPhase?(world: SimWorld): string | undefined;
  /** Extra subscriptions of the full threat observation (not installed for follower-only seed receipts). */
  installThreat?(ctx: ProbeContext): void;
  /** A fresh infected spawn (not a chunk restore) and its spawn token. */
  onBirth?(world: SimWorld, token: string, requested: Point, e: EntitySnapshot): void;
  /** Start of a window's first-attack clock (default: the window start); undefined means the clock has not started. */
  attackClock?(world: SimWorld, key: string, start: number): number | undefined;
  /** Start of the threat per-tick observation (full observation only). */
  observeThreat?(world: SimWorld): void;
  /** Follower wait/pace window key (default: the active threat windows). */
  followerWindow?(world: SimWorld): string;
  /** Authored escort polyline for the backtrack measurement. */
  readonly escortPath?: readonly Point[];
  /** Followers whose walking pace is reported (phase window and follower ids). */
  readonly followerPace?: FollowerPaceCoverage;
  /** A follower deliberately held back by a level order (counted as arena waiting). */
  arenaWait?(world: SimWorld, e: EntitySnapshot): boolean;
  /** A follower outside this level's escort window. */
  followerExcluded?(world: SimWorld, e: EntitySnapshot): boolean;
  /** A chaser that is engaging the player's vehicle hull rather than standing in a safe pocket. */
  vehicleHullAttacker?(world: SimWorld, e: EntitySnapshot): boolean;
  /** No path census while the level's intended enclosure holds. */
  censusPaused?(world: SimWorld): boolean;
  /** Infected confined away from the courier by the level's design (spawn tokens), for the rows in `exclusionRows`. */
  censusExclusions?(ctx: ProbeContext, alive: EntitySnapshot[], activeKeys: readonly string[]): Set<string>;
  readonly exclusionRows?: readonly string[];
  /** The authored walk an actor still owns before ordinary navigation, and a ground point it is measured from instead of its
   * body (a tunnel entrance, a fixed drop point off a perch). */
  authoredRoute?(world: SimWorld, e: EntitySnapshot): { authored: Point[]; entrance?: { ox: number; oz: number } };
  /** A body that is not a ground sample for the bounded census (e.g. mid-climb). */
  skipBoundedSample?(e: EntitySnapshot): boolean;
  /** Level-owned rule for bodies that are not valid ground-path start points. */
  skipPhysicalPathEntry?(world: SimWorld, e: EntitySnapshot): boolean;
  /** A pursuit controller may own a distinct grid and destination. */
  pursuitRoute?(world: SimWorld, e: EntitySnapshot, player: Point): { goal: Point; source: NavGrid } | undefined;
  /** Presentation-only health-bar traits contributed by the owning level. */
  healthBarTraits?(e: EntitySnapshot): { hidden?: boolean; mandatory?: boolean };
  setupHealthBarFixture?(label: string, e: EntitySnapshot): void;
  /** Additional health-bar boundary cells owned by a level. */
  healthBarCells?(specimen: EntitySnapshot): { label: string; archetype: string; distance: number; expected: boolean; eligible: boolean }[];
  /** A level-owned fixture identity for QA proof assertions. */
  fixtureActorId?(world: SimWorld, index: number): number | undefined;
  /** Path length through a destructible barrier (Infinity when none within `limit`). */
  barrierDistance?(ctx: ProbeContext, source: NavGrid, e: EntitySnapshot, goal: Point, limit: number): number;
  /** Every infected needs a body-clear path at its own radius; records the per-window legal-path minimum. */
  readonly strictLegalPaths?: boolean;
  /** Extra diagnostic on an unreachable census position. */
  blockedDiagnostic?(ctx: ProbeContext, e: EntitySnapshot, token: string, goal: Point, source: NavGrid): Record<string, unknown>;
}
