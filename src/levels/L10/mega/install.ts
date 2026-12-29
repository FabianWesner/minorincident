import { megaProfiles } from './profile';
import { MegaPursuit } from './MegaPursuit';
import type { PursuitOptions } from './pursuitTypes';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { l10Services } from '../services';
/** Attach the pursuit to a world with an infected system (one per level). */
export function installMegaPursuit(world: SimWorld, options: PursuitOptions = {}): MegaPursuit {
  if (!world.systems.infected) throw new Error('Mega Alpha pursuit needs the infected system');
  const services = l10Services(world);
  services.profile = options.profile ?? megaProfiles.roaming;
  services.pursuitSystem?.dispose();
  const pursuit = new MegaPursuit(world, options);
  services.pursuitSystem = pursuit;
  services.pursuit = pursuit;
  return pursuit;
}
