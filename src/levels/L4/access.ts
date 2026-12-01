/** Typed access to the L4 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelFourWar } from './LevelFourWar';

export function l4Of(mission: Mission | null | undefined): LevelFourWar | null {
  return controlledLevel<LevelFourWar>(mission, 'L4');
}
