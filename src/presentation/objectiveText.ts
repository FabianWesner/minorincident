import type { Mission } from '../sim/missions/Mission';
import { presentationOf } from './levelPresentation';

/** Both objective HUDs describe the same simulation conditions and deadlines: the level's line, else the step text. */
export function objectiveText(mission: Mission, fallback: string): string {
  return presentationOf(mission?.world).objective?.text?.(mission, fallback) ?? fallback;
}
