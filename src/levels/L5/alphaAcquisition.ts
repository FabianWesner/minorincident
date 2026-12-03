/** The neighbourhood Alphas keep their active chase when hearing another human. Their own acquisition response
 * updates the target and starts an alert only from idle or wander, preserving the authored defence pressure. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { alert, alerted } from '../../sim/ai/infected/awareness';
import { roarTelegraph } from '../../sim/ai/infected/archetypeBrain';

export function installAlphaAcquisition(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('alpha.acquiring', event => {
    if (event.type !== 'alpha.acquiring') return;
    const e = world.entities.get(event.actorId),
      b = e?.infected;
    if (!e || !b) return;
    const seen = event.target;
    delete b.investigate;
    b.heardTargetId = seen.id;
    if (b.state === 'attracted') b.state = 'idle';
    if (b.state === 'idle' || b.state === 'wander') {
      const heard = !ai.hearing.sees(e, seen.position);
      alert(ai, e);
      if (heard) {
        b.until = world.tick + 36;
        roarTelegraph(ai, e);
      }
      alerted(ai, e, seen.id, heard ? 'hearing' : 'sight');
    }
    ai.completeAlphaAcquisition(e.id);
  });
}
