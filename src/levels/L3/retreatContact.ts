/** The retreat's runners may start their strike immediately after reaching lunge range, before separation moves the
 * crowd. This level owns that timing and uses the ordinary melee resolver for the attack itself. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { tryCourierStrike } from '../../sim/ai/infected/humanBrain';

export function installRetreatContact(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('human.moved', event => {
    if (event.type !== 'human.moved' || event.target.kind !== 'player') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected;
    if (!actor || !b) return;
    tryCourierStrike(ai, actor, b, event.target, event.reachM);
  });
}
