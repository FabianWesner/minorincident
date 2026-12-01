/** Typed access to the L6 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelSixSubway } from './LevelSixSubway';

export function l6Of(mission: Mission | null | undefined): LevelSixSubway | null {
  return controlledLevel<LevelSixSubway>(mission, 'L6');
}
