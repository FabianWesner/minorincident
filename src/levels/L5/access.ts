/** Typed access to the L5 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelFiveAftermath } from './LevelFiveAftermath';

export function l5Of(mission: Mission | null | undefined): LevelFiveAftermath | null {
  return controlledLevel<LevelFiveAftermath>(mission, 'L5');
}
