/** D-GROVE's population activation: attach its outbreak service and populate the authored morning census. */
import type { Outbreak } from '../outbreak/Outbreak';
import { populateGrove } from './GrovePopulation';

export function installGrovePopulation(outbreak: Outbreak, count = 57): number[] {
  outbreak.world.systems.npcs!.civilians.outbreak = outbreak;
  return populateGrove(outbreak, count);
}
