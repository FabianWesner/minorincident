/** The collapsing perimeter owns its pursuit assignments, closed-rail arrival distances, travel pace and held soldiers.
 * It publishes real movement/clock quantities; shared AI advances every authored order through the same pipeline. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { l4Of } from './access';

export function installApproachOrders(world: SimWorld): void {
  const ai = world.systems.infected!;
  const pace = (id: number) => {
    const actor = world.entities.get(id),
      b = actor?.infected;
    if (b?.armyApproach && l4Of(world.systems.missions)?.s.phase === 'collapse')
      ai.scriptPaceMs.set(id, b.human?.runSpeed ?? Math.max(b.speed, 3.4));
    else ai.scriptPaceMs.delete(id);
  };
  ai.events.on('pursuit.ordered', event => {
    if (event.type !== 'pursuit.ordered') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected) actor.infected.armyApproach = event.targetId !== 1;
    pace(event.actorId);
  });
  ai.events.on('brains.ready', () => {
    const story = l4Of(world.systems.missions),
      state = story && world.systems.missions!.state.l4;
    ai.directedSearchScale = state?.director.lines[2].brokeAt ? 1 : 0.85;
    world.systems.npcs!.civilians.heldFightTicks.soldier = state?.phase === 'collapse' ? 0 : Infinity;
    ai.scriptArrivalM.clear();
    ai.scriptGoalRadiusM.clear();
    for (const actor of ai.active) {
      pace(actor.id);
      ai.scriptGoalRadiusM.set(actor.id, actor.combat!.radius);
      if (!state || !actor.infected?.alphaType) continue;
      const breach = state.director.alphaJobs.find(job => job.alphaId === actor.id)?.breach;
      if (breach && !state.breaches?.[breach]?.openAt) ai.scriptArrivalM.set(actor.id, 0.1);
    }
  });
}
