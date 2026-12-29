/** Perimeter defence: soldiers can finish a breached heavy at close range and prioritize Alphas inside the wire. */
import type { AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { l4 } from './data';

function inside(p: { x: number; z: number }): boolean {
  const wall = l4.perimeter;
  return p.x > wall.x0 && p.x < wall.x1 && p.z > wall.z0 && p.z < wall.z1;
}
export const perimeterDefence: AllyCombatStrategy = {
  orderTarget(_world, _ally, target, order) {
    return { ...order, rank: order.rank === 1 && inside(target.transform) ? 2 : order.rank };
  },
};
