/** Typed access to the L2 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelTwoRescue } from './LevelTwoRescue';

export function l2Of(mission: Mission | null | undefined): LevelTwoRescue | null {
  return controlledLevel<LevelTwoRescue>(mission, 'L2');
}
