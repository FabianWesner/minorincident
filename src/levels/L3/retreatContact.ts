/** The retreat's runners may start their strike immediately after reaching lunge range, before separation moves the
 * crowd. This level owns that timing and uses the ordinary melee resolver for the attack itself. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { dHypot } from '../../core/deterministicMath';
import { windup } from '../../sim/ai/infected/melee';

export function installRetreatContact(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('human.moved', event => {
    if (event.type !== 'human.moved' || event.target.kind !== 'player') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected;
    if (!actor || !b || world.tick < b.cooldown) return;
    const distance = dHypot(event.target.position.x - actor.transform.x, event.target.position.z - actor.transform.z);
    if (distance > event.reachM || !(ai.humanPerception!.lineOfSight(actor.transform, event.target.position) || distance <= 1.6)) return;
    b.combo = 0;
    windup(ai, actor);
  });
}
