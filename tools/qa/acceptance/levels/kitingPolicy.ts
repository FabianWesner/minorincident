/** Defines encounter admission and input transport for the shared physical kiting probe. */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../src/sim/world/types';
export interface KitingPolicy {
  pursuitRange: number;
  rocketDelayTicks: number;
  patchInputs: boolean;
  encounter(world: SimWorld): boolean;
  includes(world: SimWorld, entity: EntitySnapshot, targetsCourier: (entity: EntitySnapshot) => boolean): boolean;
}
export const ordinaryKiting: KitingPolicy = {
  pursuitRange: 12,
  rocketDelayTicks: 300,
  patchInputs: false,
  encounter: () => false,
  includes: () => true,
};
