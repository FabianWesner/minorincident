/** Perimeter defence: soldiers can finish a breached heavy at close range and prioritize Alphas inside the wire. */
import type { AllyCombatStrategy } from '../../sim/outbreak/allyCombatStrategy';
import { infectedTraits } from '../../data/infected';
import { dist } from '../../core/maths';
import { l4 } from './data';

function inside(p: { x: number; z: number }): boolean {
  const wall = l4.perimeter;
  return p.x > wall.x0 && p.x < wall.x1 && p.z > wall.z0 && p.z < wall.z1;
}
export const perimeterDefence: AllyCombatStrategy = {
  canFinish(world, ally, target) {
    const a = ally.civilian!.ally!;
    return (
      a.role === 'soldier' &&
      !!a.gun &&
      !!infectedTraits(target.archetype)?.alpha &&
      target.health.current <= 0 &&
      (target.infected?.recoverAt ?? -1) >= world.tick &&
      !target.corpse &&
      inside(target.transform) &&
      dist(target.transform, ally.transform) <= 6
    );
  },
  orderTarget(_world, _ally, target, rank, score) {
    return { rank: rank === 1 && inside(target.transform) ? 2 : rank, score };
  },
};
