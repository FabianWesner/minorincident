/** Follower bite behavior selects squad contact recipients and applies roster-owned bite wounds. */
import type { SimWorld } from '../../root/SimWorld';
import type { EntitySnapshot } from '../../world/types';
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface FollowerBiteStrategy {
  /** A following squad member: the infected also land melee hits on him, and a bite costs his shown health first. */
  squadMember?(world: SimWorld, id: number): boolean;
  /** A bite on this follower costs its shown health first (true = the bite is absorbed). */
  woundsFollower?(world: SimWorld, target: EntitySnapshot, biter: EntitySnapshot): boolean;
}
