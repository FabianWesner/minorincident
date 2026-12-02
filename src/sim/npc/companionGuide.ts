/** A companion guide owns authored turns, lookouts, escort goals and follow phases. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { NavGrid } from '../nav/NavGrid';
type Vec2 = { x: number; z: number };

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface CompanionGuide {
  /** The level drives the companion this tick, after its door transition (the level's own escort); true = owned. */
  step?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Where the companion goes instead of the courier's trail: a 'lookout' it holds (arena fights), a 'threshold' it must clear,
   *  or the moving courier's escort 'shoulder' it trots to; null/undefined = none. */
  goal?(world: SimWorld, kind: 'lookout' | 'threshold' | 'shoulder', player: EntitySnapshot, dog: EntitySnapshot): Vec2 | null | undefined;
  /** The grid a far companion routes on to its lookout. */
  lookoutNav?(world: SimWorld): NavGrid | undefined;
  /** The companion's lead time and follow pace in a scripted phase (overrides the level's ordinary values). */
  phase?(world: SimWorld): { leadS: number; paceMs: number; paceWithinM: number } | undefined;
  /** A separated companion follows the reverse flow field even when it is close (breach catch-up). */
  flowCatchup?(world: SimWorld): boolean;
}
