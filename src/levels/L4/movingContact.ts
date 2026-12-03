/** During the perimeter collapse, a runner that reaches a civilian during its move bites before crowd separation.
 * The ordinary bite controller owns damage and struggle; this package owns the extra contact opportunity. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { dHypot } from '../../core/deterministicMath';
import { combatHeightReachable } from '../../sim/targeting/height';
import { startBite } from '../../sim/ai/infected/bites';

export function installMovingContact(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('human.moved', event => {
    if (event.type !== 'human.moved' || event.target.kind === 'player') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected,
      victim = world.entities.get(event.target.id);
    if (!actor || !b?.human || !victim) return;
    if (dHypot(event.target.position.x - actor.transform.x, event.target.position.z - actor.transform.z) > event.reachM) return;
    if (combatHeightReachable(actor, victim) && ai.humanPerception!.lineOfSight(actor.transform, event.target.position))
      startBite(ai, actor, b, b.human, event.target);
  });
}
