/**
 * The one objective tracker: what the HUD tracker, the mission tracker/marker and the 3D objective ring show for the
 * current step (the active step, the objective line, destination and ring anchors, the distance). Hud,
 * MissionUI and ObjectiveMarker read this instead of deriving it themselves; the level's own choices come from its
 * LevelPresentation (mission-bound members) and view config. Also owns the one story predicate that hides HUD cues.
 */
import type { Mission } from '../sim/missions/Mission';
import type { SimWorld } from '../sim/root/SimWorld';
import type { ObjectiveDef } from '../sim/missions/types';
import { type MarkerPoint, presentationOf } from './levelPresentation';
import { markerAnchor } from './markerAnchor';
import { objectiveText } from './objectiveText';
import { dHypot } from '../core/deterministicMath';
import { storyShot } from '../sim/missions/story';

export interface ObjectiveView {
  /** The active (non-optional first) step. */
  readonly active: ObjectiveDef | undefined;
  /** The objective line of the active step ('' without one); computed on first read. */
  readonly text: string;
  /** The destination marker (minimap pin, HUD diamond). */
  readonly anchor: MarkerPoint | null;
  /** The world ring's anchor and whether it shows the reached colour. */
  readonly ring: { readonly anchor: MarkerPoint | null | undefined; readonly reached: boolean };
  /** The point the trackers measure the distance to. */
  readonly distanceAnchor: MarkerPoint | null | undefined;
  /** Metres to the distance anchor; null without one or while the courier rests. */
  readonly distance: number | null;
}

/** The objective state for the trackers and the marker; `player` is the courier's position (distance origin). */
export function objectiveView(mission: Mission | null | undefined, player: { x: number; z: number } | undefined): ObjectiveView {
  const active = mission?.def.steps.find(step => mission.state.steps[step.id].status === 'active');
  const anchor = markerAnchor(mission);
  const ring = { anchor, reached: false };
  const distanceAnchor = anchor;
  const distance =
    distanceAnchor && player && mission
      ? dHypot(distanceAnchor.x - player.x, distanceAnchor.z - player.z)
      : null;
  let text: string | undefined;
  return {
    active,
    get text() {
      return (text ??= mission && active ? objectiveText(mission, active.text) : '');
    },
    anchor,
    ring,
    distanceAnchor,
    distance,
  };
}

// Story shots and the ending own the entire frame, including the 3D waypoint.
export function storyHidesHud(world: SimWorld): boolean {
  return !!storyShot(world)?.hideHud || !!presentationOf(world).story?.ending?.(world);
}

/**
 * The story bubble stays on screen over a story beat that hides the HUD while the sim runs (the beat frames its speaker
 * and says its line; PO 2026-12-16 "After I delivered the package, there was a speech bubble, but only visible for a
 * fraction of a second"). A mission cinematic that stands the sim still has its own caption, and the ending owns the frame.
 */
export function storyBubbleOverShot(world: SimWorld): boolean {
  const shot = storyShot(world);
  return !!shot?.hideHud && !shot.pausesSim && !presentationOf(world).story?.ending?.(world);
}
