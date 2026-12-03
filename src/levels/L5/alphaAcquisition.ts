/** The neighbourhood Alphas keep their active chase when hearing another human. Their own acquisition response
 * updates the target and starts an alert only from idle or wander, preserving the authored defence pressure. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { applyAlphaAcquisition } from '../../sim/ai/infected/reactions';

export function installAlphaAcquisition(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('alpha.acquiring', event => {
    if (event.type !== 'alpha.acquiring') return;
    const e = world.entities.get(event.actorId),
      b = e?.infected;
    if (!e || !b) return;
    applyAlphaAcquisition(ai, e, b, event.target, { retargetInChase: false });
    ai.completeAlphaAcquisition(e.id);
  });
}
