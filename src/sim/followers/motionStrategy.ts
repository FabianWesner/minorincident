/** Independent follower questions: the movement plan and the current self-defence record. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { FollowPlan } from './types';
import type { FollowerDefence } from '../level/level';

/** @levelStrategy The formation's movement intent; the shared controller computes and walks it. */
export interface FollowerPlanStrategy {
  /** With shared, supply the ordinary survivor band with an authored entry point; undefined uses the shared band. */
  plan?(world: SimWorld, e: EntitySnapshot, shared?: boolean): FollowPlan | undefined;
}

/** @levelStrategy The formation's current self-defence record. */
export interface FollowerDefenceStrategy {
  record?(world: SimWorld, e: EntitySnapshot): FollowerDefence | undefined;
}
