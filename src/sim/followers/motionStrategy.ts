/** Independent follower questions: the movement plan and the current self-defence record. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { FollowPlan } from './types';
import type { FollowerDefence } from '../level/level';
import type { respond } from '../../core/MotionResponse';

/** @levelStrategy The formation's movement intent; the shared controller computes and walks it. */
export interface FollowerPlanStrategy {
  /** With shared, supply the ordinary survivor band with an authored entry point; undefined uses the shared band. */
  plan?(world: SimWorld, e: EntitySnapshot, shared?: boolean): FollowPlan | undefined;
}

/** @levelStrategy The formation's current self-defence record. */
export interface FollowerDefenceStrategy {
  record?(world: SimWorld, e: EntitySnapshot): FollowerDefence | undefined;
}

/** @levelStrategy The steering response applied to the companion and to following survivors. */
export interface FollowerTrackingStrategy {
  response(world: SimWorld, e: EntitySnapshot): Parameters<typeof respond>[3];
}

/** @levelStrategy The maximum follower speed while closing a gap at the courier's perceived pace. */
export interface FollowerCatchUpStrategy {
  speed(world: SimWorld, e: EntitySnapshot, previous: { x: number; z: number }, baseMs: number, perceivedMs: number): number;
}

/** @levelStrategy Which following bodies route round corners (and how late they brake for one), and their requested travel pace. */
export interface FollowerTravelStrategy {
  plan(
    world: SimWorld,
    e: EntitySnapshot,
    goal: { x: number; z: number },
    speed: number,
    stop: number,
  ): { routed: boolean; speed: number; flowFromM?: number; waypointBrake?: number };
}

/** Travel routed followers that are companions; levels share the implementation by function identity. */
export const companionTravel: FollowerTravelStrategy = {
  plan: (_world, e, _goal, speed) => ({ speed, routed: !!e.companion }),
};

/** Travel routed companions and ordinary survivors assigned to follow their leader. */
export const followingTravel: FollowerTravelStrategy = {
  plan: (_world, e, _goal, speed) => ({ speed, routed: !!e.companion || e.civilian?.survivor?.mode === 'follow' }),
};
