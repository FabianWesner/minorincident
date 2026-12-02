/** Follower plans, navigation, ingress and defence records supplied by a level formation. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { FollowPlan } from './types';
import type { FollowerDefence } from '../level/level';
import type { NavGrid } from '../nav/NavGrid';
type Vec2 = { x: number; z: number };

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface FollowerMotionStrategy {
  /** The level's plan for this survivor follower this tick (slot or formation, pace, reactions); the follower
   * controller computes and walks it. Undefined = the shared survivor formation. */
  plan?(world: SimWorld, e: EntitySnapshot): FollowPlan | undefined;
  /** The level's record of a follower defending itself. */
  defence?(world: SimWorld, e: EntitySnapshot): FollowerDefence | undefined;
  /** A scripted entry goal the follower walks to first (into a shelter). */
  ingress?(world: SimWorld, e: EntitySnapshot): Vec2 | undefined;
  /** The navigation grid an NPC routes on instead of the infected grid. */
  navigation?(world: SimWorld, e: EntitySnapshot): NavGrid | undefined;
  /** A level follower crossing nav-only walkway edges back to its column. */
  crossesNavOnly?(world: SimWorld, e: EntitySnapshot): boolean;
}
