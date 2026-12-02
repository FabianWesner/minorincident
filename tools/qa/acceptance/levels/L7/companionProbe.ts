/** Projects the level's companion and passenger observations into browser-safe tracing data. */
import type { CompanionObservation } from '../../../../playtest/companion-probe';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
export function readCompanion(world: SimWorld): CompanionObservation | null {
  const services = world.levelServices?.L7 as import('../../../../../src/levels/L7/services').L7Services | undefined;
  return services
    ? { alarm: undefined, survivors: undefined, roster: services.encounters?.state.roster, boarded: services.departure?.boarded }
    : null;
}
