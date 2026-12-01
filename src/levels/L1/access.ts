/** Typed access to the L1 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelOneOutbreak } from './LevelOneOutbreak';

export function l1Of(mission: Mission | null | undefined): LevelOneOutbreak | null {
  return controlledLevel<LevelOneOutbreak>(mission, 'L1');
}
