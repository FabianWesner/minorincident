/** Checkpoint-aware pursuit fairness and retention of a living pursuer. */
import type { SimWorld } from '../root/SimWorld';

/** @levelStrategy A bounded behavior contract; the hook ratchet counts its supplied instance as one concept. */
export interface PursuitStrategy {
  /** The trail pursuer's respawn fairness gap (m) at this point of the story; undefined = the profile's gap. */
  trailGapM?(world: SimWorld): number | undefined;
  /** A restore at the current checkpoint keeps a living Mega at its captured position (no respawn fairness gap). */
  keptOnRestore?(world: SimWorld): boolean;
}
