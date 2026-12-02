/** Installs the outbreak layer on a D-GROVE world and fills the morning town (L1's opening, Scene Lab and test fixtures). */
import { installNpcSystems } from '../../sim/root/npcSystems';
import type { SimWorld } from '../../sim/root/SimWorld';
import { Outbreak } from '../../sim/outbreak/Outbreak';
import { groveRefuges, populateGrove } from './population';

export interface GroveOutbreakSetup {
  civilians?: number;
}
/**
 * Lane E entry point for D-GROVE: installs combat/infected/NPC systems if the composition did not
 * (D-GROVE is not a campaign level id yet), attaches the outbreak layer and populates the morning.
 * 57 morning pedestrians plus the three scripted opening civilians (60 total), within section 5.1's 50-60 census.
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
  world.systems.npcs!.civilians.outbreak = outbreak;
  populateGrove(outbreak, setup.civilians ?? 57);
  return outbreak;
}
