/** The collapsing perimeter owns its pursuit assignments, closed-rail arrival distances, travel pace and held soldiers.
 * It publishes real movement/clock quantities; shared AI advances every authored order through the same pipeline. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { l4Of } from './access';

export function installApproachOrders(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('pursuit.ordered', event => {
    if (event.type !== 'pursuit.ordered') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected) actor.infected.armyApproach = event.targetId !== 1;
  });
  ai.events.on('brains.ready', () => {
    const story = l4Of(world.systems.missions),
      state = story && world.systems.missions!.state.l4;
    world.systems.npcs!.civilians.heldFightTicks.soldier = state?.phase === 'collapse' ? 0 : Infinity;
    ai.clearAuthoredOrders();
    for (const actor of ai.active) {
      const b = actor.infected!;
      const breach = state?.director.alphaJobs.find(job => job.alphaId === actor.id)?.breach;
      ai.setAuthoredOrder(actor.id, {
        point: b.scripted ?? actor.transform,
        ...(b.breachApproach ? { leg: b.breachApproach } : {}),
        paceMs: b.armyApproach && state?.phase === 'collapse' ? (b.human?.runSpeed ?? Math.max(b.speed, 3.4)) : undefined,
        paceScale: state?.director.lines[2].brokeAt ? 1 : 0.85,
        arrivalM: breach && !state?.breaches?.[breach]?.openAt ? 0.1 : 0.6,
        goalRadiusM: actor.combat!.radius,
        detourRadiusM: state?.phase === 'war' || state?.phase === 'collapse' ? 2.5 : 0,
        hitPolicy: b.breachApproach ? 'keep-until-breach' : 'interrupt',
      });
    }
  });
}
