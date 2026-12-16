/** The collapsing perimeter owns its pursuit assignments, closed-rail arrival distances, travel pace and held soldiers.
 * It publishes real movement/clock quantities; shared AI advances every authored order through the same pipeline. */
import type { SimWorld } from '../../sim/root/SimWorld';
import { l4Of } from './access';
import { armyApproach, breachLeg, clearingStreet, flankTarget, setArmyApproach, setBreachLeg } from './actorState';
import { dHypot } from '../../core/deterministicMath';

export function installApproachOrders(world: SimWorld): void {
  const ai = world.systems.infected!;
  ai.events.on('order.interruption.considering', event => {
    if (event.type !== 'order.interruption.considering') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected;
    if (!actor || !b || !breachLeg(actor) || ai.authoredOrder(actor.id)?.goalRadiusM === undefined) return;
    const assigned = flankTarget(actor);
    if (event.reason === 'hit' && event.sourceId !== 1 && !assigned) ai.setOrderInterruptionHeld(actor.id);
    if (
      event.reason === 'noise' &&
      breachLeg(actor) !== 'outside' &&
      (b.pressureTarget?.id ?? b.human?.focusId ?? assigned ?? 1) === event.sourceId
    )
      ai.setOrderInterruptionHeld(actor.id);
    if (event.reason === 'notice' && b.scripted) {
      const courier = world.entities.get(event.sourceId)!;
      const assignedActor = world.entities.get(b.pressureTarget?.id ?? b.human?.focusId ?? assigned ?? 1) ?? courier;
      const visibleNear = (target: typeof actor) =>
        dHypot(actor.transform.x - target.transform.x, actor.transform.z - target.transform.z) <= 3 &&
        world.systems.combat!.query.visible(actor.transform, target.transform);
      if (!visibleNear(courier) || !visibleNear(assignedActor)) ai.setOrderInterruptionHeld(actor.id);
    }
  });
  ai.events.on('route.flow.considering', event => {
    if (event.type !== 'route.flow.considering') return;
    const actor = world.entities.get(event.actorId),
      b = actor?.infected;
    if (actor && b && breachLeg(actor) === 'inside' && b.pressureTarget?.id === 1 && b.pressureTarget.until > world.tick)
      ai.setScriptedFlowAllowed(event.actorId);
  });
  ai.events.on('order.interrupted', event => {
    if (event.type !== 'order.interrupted') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected) setBreachLeg(actor, undefined);
  });
  ai.events.on('pursuit.ordered', event => {
    if (event.type !== 'pursuit.ordered') return;
    const actor = world.entities.get(event.actorId);
    if (actor?.infected) {
      setArmyApproach(actor, event.targetId !== 1);
      const order = ai.authoredOrder(actor.id);
      if (order)
        ai.setAuthoredOrder(actor.id, {
          ...order,
          navigationRadiusM: armyApproach(actor) || breachLeg(actor) ? actor.combat!.radius : undefined,
        });
    }
  });
  ai.events.on('brains.ready', () => {
    const story = l4Of(world.systems.missions),
      state = story && world.systems.missions!.state.l4;
    world.systems.npcs!.civilians.heldFightTicks.soldier = state?.phase === 'collapse' ? 0 : Infinity;
    ai.clearAuthoredOrders();
    for (const actor of ai.active) {
      const b = actor.infected!;
      const breach = state?.director.alphaJobs.find(job => job.alphaId === actor.id)?.breach;
      // perf: each actor-state read once, in the order the order literal first read them (they upgrade old saves once).
      const leg = breachLeg(actor),
        clearing = clearingStreet(actor),
        army = armyApproach(actor);
      ai.setAuthoredOrder(actor.id, {
        point: b.scripted ?? actor.transform,
        ...(leg ? { leg } : {}),
        paceMs: clearing
          ? (b.human?.runSpeed ?? Math.max(b.speed, 4.8))
          : army && state?.phase === 'collapse'
            ? (b.human?.runSpeed ?? Math.max(b.speed, 3.4))
            : leg
              ? b.human?.runSpeed
              : undefined,
        paceScale: state?.director.lines[2].brokeAt ? 1 : 0.85,
        arrivalM: breach && !state?.breaches?.[breach]?.openAt ? 0.1 : 0.6,
        goalRadiusM: actor.combat!.radius,
        navigationRadiusM: army || leg ? actor.combat!.radius : undefined,
        detourRadiusM: state?.phase === 'war' || state?.phase === 'collapse' ? 2.5 : 0,
        hitPolicy: leg ? 'keep-until-breach' : 'interrupt',
      });
    }
  });
}
