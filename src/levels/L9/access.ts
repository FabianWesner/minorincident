/** Typed access to the L9 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelNineCrash } from './LevelNineCrash';

export function l9Of(mission: Mission | null | undefined): LevelNineCrash | null {
  return controlledLevel<LevelNineCrash>(mission, 'L9');
}
