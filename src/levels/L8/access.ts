/** Typed access to the L8 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelEightZoo } from './LevelEightZoo';

export function l8Of(mission: Mission | null | undefined): LevelEightZoo | null {
  return controlledLevel<LevelEightZoo>(mission, 'L8');
}
