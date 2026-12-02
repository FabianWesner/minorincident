/** Retry mercy, carried squad selection and post-clear actor restoration supplied by a level. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
type Vec2 = { x: number; z: number };

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface RetryStrategy {
  /** Release an infected pushed off the respawn anchor from anything it rides. */
  push?(world: SimWorld, e: EntitySnapshot): void;
  /** After the threat clear around the respawn anchor. */
  afterClear?(world: SimWorld, anchor: Vec2, pursueM: number, delayTicks: number): void;
  /** Squad ids the trap rescue carries along with the courier. */
  rescueSquad?(world: SimWorld): readonly number[] | undefined;
}
