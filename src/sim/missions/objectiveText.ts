import type { Mission } from './Mission';
import { missionPresentation } from './levelPresentation';

/** The courier rests at a staging point (the L8 plaza calm): the trackers show no distance. */
export function objectiveResting(mission: Mission): boolean {
  return !!missionPresentation(mission)?.objectiveResting?.(mission);
}
/** Both objective HUDs describe the same simulation conditions and deadlines: the level's line, else the step text. */
export function objectiveText(mission: Mission, fallback: string): string {
  return missionPresentation(mission)?.objectiveText?.(mission, fallback) ?? fallback;
}
