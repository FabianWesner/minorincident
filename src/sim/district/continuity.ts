/**
 * Campaign world-state continuity: the record of what a player's run left behind in a town (PO rule "all objects persist").
 * A level package captures it into the campaign save when it completes, a later level in the same town carries it in
 * (`LevelCarryIn.aftermath`) and applies its statics in its layout preparation; the sim applies the dynamic part (props, toys).
 * The record is deterministic (sim state only, stable order, rounded).
 */
import type { PropSnapshot } from '../interact/PropSystem';
import { levelPackages } from '../level/levelRegistry';
import { excludedPlacement } from './placementExclusions';
import { rulesOf } from '../level/levelRules';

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

/**
 * A later level's set piece holds this spot (its reserved placement areas), so a record of it could never be restored there:
 * the capturing package leaves it out (before the body cap). Asked of every package, so no package names the one that
 * plays next in the town.
 */
export function heldByLaterSetPiece(at: { x: number; z: number }): boolean {
  return levelPackages().some(p => rulesOf(p).props.displacedExclusions.some(area => excludedPlacement(at, area)));
}
