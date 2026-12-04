import { l10Services } from '../services';
import type { SimWorld } from '../../../sim/root/SimWorld';
/** The pursuer keeps committed attack poses and resolves crowd overlap by at most 20 cm per tick. */
export function installPursuitSeparation(world: SimWorld): () => void {
  const shifts = new Map<number, number>();
  let tick = -1;
  const concern = l10Services(world).concernHooks.separation.install(event => {
    if (event.type === 'separation.pose.considering') {
      const actor = world.entities.get(event.actorId);
      if (actor?.infected?.pursuit && actor.infected.specialAttack) return { claim: true };
    }
    if (event.type === 'separation.shift.considering') {
      const actor = world.entities.get(event.actorId);
      if (!actor?.infected?.pursuit) return;
      if (tick !== world.tick) {
        shifts.clear();
        tick = world.tick;
      }
      const used = shifts.get(actor.id) ?? 0;
      const amount = Math.min(event.shift, Math.max(0, 0.2 - used));
      shifts.set(actor.id, used + amount);
      return { shift: amount };
    }
    return undefined;
  });

  return () => {
    concern();
  };
}
