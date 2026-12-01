import type { Mission } from '../sim/missions/Mission';
import { presentationOf } from './levelPresentation';

/** The courier rests at a staging point (the plaza calm): the trackers show no distance. */
export function objectiveResting(mission: Mission): boolean {
  return !!presentationOf(mission?.world).objective?.resting?.(mission);
}
/** Both objective HUDs describe the same simulation conditions and deadlines: the level's line, else the step text. */
export function objectiveText(mission: Mission, fallback: string): string {
  return presentationOf(mission?.world).objective?.text?.(mission, fallback) ?? fallback;
}
