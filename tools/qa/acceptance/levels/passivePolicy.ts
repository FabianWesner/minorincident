/** Defines where a passive audit holds position and where the native approach still needs combat input. */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
export interface PassivePolicy {
  hold(world: SimWorld): boolean;
  combat(world: SimWorld): boolean;
}
export const ordinaryPassive: PassivePolicy = { hold: () => false, combat: () => false };
