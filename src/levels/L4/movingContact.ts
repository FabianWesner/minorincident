/** During the perimeter collapse, a runner that reaches a civilian during its move bites before crowd separation.
 * The ordinary bite controller owns damage and struggle; this package owns the extra contact opportunity. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { tryCivilianContact } from '../../sim/ai/infected/humanBrain';

export function installMovingContact(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('human.moved', event => {
    if (event.type !== 'human.moved' || event.target.kind === 'player') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected;
    if (!actor || !b) return;
    tryCivilianContact(ai, actor, b, event.target, event.reachM);
  });
}
