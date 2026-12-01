import type { Mission } from '../sim/missions/Mission';
import { type MarkerPoint, presentationOf } from './levelPresentation';

/** Outer edge of the objective torus, including its tube. Completion discs cover this whole area. */
export const objectiveRingRadius = 0.65;

/**
 * World position shared by the minimap pin, diamond and 3D ring: the destination marker for the current objective.
 * Route steering is separate; this anchor must not depend on the player's position. A level may choose its own
 * destination (LevelPresentation.markerAnchor); otherwise it is the anchor the mission marker names.
 */
export function markerAnchor(mission: Mission | null | undefined): MarkerPoint | null {
  const chosen = mission ? presentationOf(mission?.world).objective?.marker?.(mission) : undefined;
  if (chosen !== undefined) return chosen;
  const marker = mission?.state.marker;
  if (!mission || !marker) return null;
  return (mission.def.anchors[marker] as MarkerPoint | undefined) ?? null;
}
