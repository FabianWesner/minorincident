/**
 * Campaign world-state continuity: the record of what a player's run left behind in a town (PO rule "all objects persist").
 * A level package captures it into the campaign save when it completes, a later level in the same town carries it in
 * (`LevelCarryIn.aftermath`) and applies its statics in its layout preparation; the sim applies the dynamic part (props, toys).
 * The record is deterministic (sim state only, stable order, rounded).
 */
import type { PropSnapshot } from '../interact/PropSystem';

export interface TownAftermath {
  version: 1;
  /** Pushable props the run moved (PropSystem snapshot ids `D-GROVE/<placement id>`), final poses. */
  props: PropSnapshot;
  /** Dumpster toys (`dumpster-N` anchors) pushed into their passage (one-way, so they stay there). */
  dumpsters: string[];
  /** Yard gates (`gate-N` anchors) left closed (they start open). */
  gatesClosed: string[];
  /** Pedestrians who died (killed, not turned), where they fell, with their look. At most `MAX_BODIES`. */
  bodies: { x: number; z: number; yaw: number; model: string; tint: string }[];
  /** Where the courier left the bicycle, or null (still at the start, or unknown). */
  bike: { x: number; z: number; yaw: number } | null;
}
export const MAX_BODIES = 12;
