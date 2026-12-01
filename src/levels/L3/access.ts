/** Typed access to the L3 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelThreeCollapse } from './LevelThreeCollapse';

export function l3Of(mission: Mission | null | undefined): LevelThreeCollapse | null {
  return controlledLevel<LevelThreeCollapse>(mission, 'L3');
}
