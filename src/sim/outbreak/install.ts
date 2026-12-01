import { installNpcSystems } from '../npc/install';
import type { SimWorld } from '../world/SimWorld';
import { Outbreak } from './Outbreak';
import { groveRefuges, populateGrove } from './Population';
import { gameplayTierOf } from '../ai/SpawnDirector';

export interface GroveOutbreakSetup {
  tier?: 'high' | 'low';
  civilians?: number;
}
/**
 * Lane E entry point for D-GROVE: installs combat/infected/NPC systems if the composition did not
 * (D-GROVE is not a campaign level id yet), attaches the outbreak layer and populates the morning.
 * High tier: 57 morning pedestrians plus the three scripted opening civilians (60 total), low tier: 50 plus those three
 * (53 total), within section 5.1's 50-60 census; the infected cap is 60 / 30 (section 5.9).
 */
export function installGroveOutbreak(world: SimWorld, setup: GroveOutbreakSetup = {}): Outbreak {
  if (!world.infected || !world.npcs) installNpcSystems(world);
  for (const e of [...world.entities.iterate()])
    if (e.civilian?.ambient || e.traffic) {
      world.entities.delete(e.id);
      world.spatial.delete(e.id);
    }
  world.npcs!.setAmbient(0);
  // Game.loadLevel applies the quality tier before the mission installs this layer: keep it unless told otherwise.
  const tier = setup.tier ?? world.infected!.director.tier;
  const outbreak = new Outbreak(world, { ...groveRefuges({ world }), tier });
  world.npcs!.civilians.outbreak = outbreak;
  populateGrove(outbreak, setup.civilians ?? (gameplayTierOf(tier) === 'low' ? 50 : 57));
  return outbreak;
}
