/**
 * The one objective tracker: what the HUD tracker, the mission tracker/marker and the 3D objective ring show for the
 * current step (active and last completed step, the objective line, destination and ring anchors, the distance). Hud,
 * MissionUI and ObjectiveMarker read this instead of deriving it themselves; the level's own choices come from its
 * LevelPresentation (mission-bound members) and view config. Also owns the one story predicate that hides HUD cues.
 */
import type { Mission } from '../sim/missions/Mission';
import type { SimWorld } from '../sim/world/SimWorld';
import type { ObjectiveDef } from '../sim/missions/types';
import { type MarkerPoint, presentationOf, viewConfigOf } from './levelPresentation';
import { markerAnchor } from './markerAnchor';
import { objectiveResting, objectiveText } from './objectiveText';
import { dHypot } from '../core/deterministicMath';
import { storyShot } from '../sim/missions/story';

export interface ObjectiveView {
  /** The active (non-optional first) step. */
  readonly active: ObjectiveDef | undefined;
  /** With no active step, the last completed one (levels that show it with a tick). */
  readonly done: ObjectiveDef | undefined;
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
  /** The courier regroups with a straggler (the HUD tracker drops the distance); computed on read. */
  readonly regrouping: boolean;
}

/** The objective state for the trackers and the marker; `player` is the courier's position (distance origin). */
export function objectiveView(mission: Mission | null | undefined, player: { x: number; z: number } | undefined): ObjectiveView {
  const active = mission?.def.steps.find(step => mission.state.steps[step.id].status === 'active');
  const config = viewConfigOf(mission?.world),
    presentation = presentationOf(mission?.world).objective;
  const done =
    !active && mission && config.hud.showsLastCompletedStep
      ? [...mission.def.steps].reverse().find(step => mission.state.steps[step.id].status === 'completed')
      : undefined;
  const anchor = markerAnchor(mission);
  const ring = (mission && presentation?.ring?.(mission)) ?? { anchor, reached: false };
  const override = mission && active ? presentation?.distanceAnchor?.(mission, active) : undefined;
  const distanceAnchor = override !== undefined ? override : anchor;
  const distance =
    distanceAnchor && player && mission && !objectiveResting(mission)
      ? dHypot(distanceAnchor.x - player.x, distanceAnchor.z - player.z)
      : null;
  let text: string | undefined;
  return {
    active,
    done,
    get text() {
      return (text ??= mission && active ? objectiveText(mission, active.text) : '');
    },
    anchor,
    ring,
    distanceAnchor,
    distance,
    get regrouping() {
      return !!(mission && presentation?.regroupTarget?.(mission));
    },
  };
}

/**
 * A story shot owns the screen (src/sim/missions/story.ts). The objective marker, the mission marker, the health bars and
 * the cinematic UI mode hide on it (bars and UI mode also on the epilogue).
 */
export function storyHidesHud(world: SimWorld): boolean {
  return !!storyShot(world)?.hideHud;
}

/** The level's ending runs: the health bars and the cinematic UI mode stay hidden through all of it. */
export function endingRuns(world: SimWorld): boolean {
  return !!presentationOf(world).story?.ending?.(world);
}
