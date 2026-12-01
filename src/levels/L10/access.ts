/** Typed access to the L10 story controller of a mission (null when another level, or none, is loaded). */
import { controlledLevel } from '../../sim/missions/level';
import type { Mission } from '../../sim/missions/Mission';
import type { LevelTenFinale } from './LevelTenFinale';

export function l10Of(mission: Mission | null | undefined): LevelTenFinale | null {
  return controlledLevel<LevelTenFinale>(mission, 'L10');
}
