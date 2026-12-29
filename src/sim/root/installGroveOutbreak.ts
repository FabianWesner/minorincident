/** Composition wiring for D-GROVE: installs the systems it needs, the outbreak layer and the morning town (L1's opening, Scene Lab and test fixtures). */
import type { SimWorld } from './SimWorld';
import { installNpcSystems } from './npcSystems';
import { Outbreak } from '../outbreak/Outbreak';
import { groveRefuges } from '../district/GrovePopulation';
import { installGrovePopulation } from '../district/groveOutbreak';

export interface GroveOutbreakSetup {
  civilians?: number;
}
/**
 * D-GROVE's entry point: installs combat/infected/NPC systems if the composition did not (D-GROVE is not a campaign
 * level id yet), attaches the outbreak layer and populates the morning. 57 morning pedestrians plus the three scripted
 * opening civilians (60 total), within section 5.1's 50-60 census.
 */
export function installGroveOutbreak(world: SimWorld, setup: GroveOutbreakSetup = {}): Outbreak {
  if (!world.systems.infected || !world.systems.npcs) installNpcSystems(world);
  for (const e of [...world.entities.iterate()])
    if (e.civilian?.ambient || e.traffic) {
      world.entities.delete(e.id);
      world.spatial.delete(e.id);
    }
  world.systems.npcs!.setAmbient(0);
  const outbreak = new Outbreak(world, groveRefuges({ world }));
  installGrovePopulation(outbreak, setup.civilians ?? 57);
  return outbreak;
}
