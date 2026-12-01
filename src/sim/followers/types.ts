import type { NavGrid } from '../ai/NavGrid';
import type { Point } from '../npc/types';
import type { SimWorld } from '../world/SimWorld';
import type { EntitySnapshot } from '../world/types';

/**
 * Follower controller contract (docs/process/core-systems-design.md §5.2). `FollowerKind`/`FollowerStrategy` are the
 * registered implementations the dispatcher routes today; `FollowMode`/`Formation`/`Slot`/`PaceRule`/`FollowPlan` are
 * the plan a level supplies once the strategies merge into one controller (wave 4 flip F5).
 */

/** The registered follower implementations: shared survivor and ally follow, and the level-owned follower and companion ticks. */
export type FollowerKind = 'survivor' | 'ally' | 'level-follower' | 'level-companion';
/** Line-of-sight test an ally uses to acquire targets. */
export type Sees = (a: Point, b: Point, id: number) => boolean;
export interface FollowContext {
  sees?: Sees;
  /** The ally fights from a vehicle hatch (it is a passenger). */
  hatch?: boolean;
}
/** One tick of one follower; true = the strategy owns the tick. */
export type FollowerStrategy = (world: SimWorld, e: EntitySnapshot, ctx: FollowContext) => boolean;

export type FollowMode = 'formation' | 'column' | 'squad' | 'shoulder' | 'lookout' | 'hold' | 'boarding' | 'scripted';
/** rows = L5 3-wide; trail = L7/L8 walked trail; column = L6 lanes; squad = L3 band. */
export type Formation = 'rows' | 'trail' | 'column' | 'squad';
export interface Slot {
  x: number;
  z: number;
  reachM: number;
  heading?: Point;
}
export interface PaceRule {
  walkMs: number;
  runMs: number;
  combatMs: number;
  /** One catch-up rule (1.05x inside the band, 1.2x beyond it). */
  catchUp: { withinBandK: number; beyondBandK: number; bandM: [number, number]; capMs?: number };
  /** Perceived-pace easing (courierPace). */
  ease: number;
}
export interface FollowPlan {
  mode: FollowMode;
  leader: number;
  slot?: Slot;
  pace?: Partial<PaceRule>;
  nav?: NavGrid;
  speedMs?: number;
}
