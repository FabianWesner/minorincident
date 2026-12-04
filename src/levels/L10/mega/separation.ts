import type { SimWorld } from '../../../sim/root/SimWorld';
/** The pursuer keeps committed attack poses and resolves crowd overlap by at most 20 cm per tick. */
export function installPursuitSeparation(world: SimWorld): () => void {
  const ai = world.systems.infected!,
    shifts = new Map<number, number>();
  let tick = -1;
  const pose = ai.events.on('separation.pose.considering', event => {
    if (event.type !== 'separation.pose.considering') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected?.pursuit && actor.infected.specialAttack) ai.completeSeparationPose(actor.id);
  });
  const shift = ai.events.on('separation.shift.considering', event => {
    if (event.type !== 'separation.shift.considering') return;
    const actor = world.entities.get(event.actorId);
    if (!actor?.infected?.pursuit) return;
    if (tick !== world.tick) {
      shifts.clear();
      tick = world.tick;
    }
    const used = shifts.get(actor.id) ?? 0;
    const amount = Math.min(event.shift, Math.max(0, 0.2 - used));
    shifts.set(actor.id, used + amount);
    ai.completeSeparationShift(actor.id, amount);
  });
  return () => {
    pose();
    shift();
  };
}
