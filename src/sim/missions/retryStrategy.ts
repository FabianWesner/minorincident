/** Retry mercy, carried squad selection and post-clear actor restoration supplied by a level. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
type Vec2 = { x: number; z: number };

/** @levelStrategy A bounded behavior contract; the hook ratchet counts its supplied instance as one concept. */
export interface RetryStrategy {
  /** Retry mercy at the current checkpoint: the threat clear and pursuit ring (m) and the delay (s); undefined = the
   *  ordinary respawn rule. */
  mercy?(world: SimWorld): { readonly clearM: number; readonly pursueM: number; readonly delayS: number } | undefined;
  /** Release an infected pushed off the respawn anchor from anything it rides. */
  push?(world: SimWorld, e: EntitySnapshot): void;
  /** After the threat clear around the respawn anchor. */
  afterClear?(world: SimWorld, anchor: Vec2, pursueM: number, delayTicks: number): void;
  /** Squad ids the trap rescue carries along with the courier. */
  rescueSquad?(world: SimWorld): readonly number[] | undefined;
}
