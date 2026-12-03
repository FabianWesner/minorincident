/** Gate routes are an authored transition table. The shared script walker retains the current leg through hits,
 * advances to the next point, and starts an ordinary pursuit when the table ends. */
import { sideOf } from '../../core/agent';
import { keyed } from '../../sim/world/AgentKeys';
import type { SimWorld } from '../../sim/root/SimWorld';
import { gateLeg } from './gateActorState';

const gateLegs = new Set(['gate', 'south-gate', 'west-gate', 'north-gate', 'north-side', 'north-attack']);
export function publishGateRoutes(world: SimWorld): void {
  const ai = world.systems.infected!;
  const previous = new Map(
    ai.active.flatMap(actor => {
      const order = ai.authoredOrder(actor.id);
      return order ? [[actor.id, order] as const] : [];
    }),
  );
  ai.clearAuthoredOrders();
  for (const actor of ai.active) {
    const b = actor.infected!,
      key = gateLeg(actor);
    if (!key || !gateLegs.has(key)) {
      const focus = previous.get(actor.id);
      if (focus?.holdsFocus && (b.human?.focusUntil ?? 0) > world.tick)
        ai.setAuthoredOrder(actor.id, { ...focus, point: actor.transform, leg: undefined, nextLeg: undefined, hitPolicy: 'interrupt' });
      continue;
    }
    const next =
      key === 'north-gate'
        ? { key: 'north-side' as const, point: { x: sideOf(keyed(actor)) * -7, z: 82 } }
        : key === 'north-side' && b.scripted
          ? { key: 'north-attack' as const, point: { x: b.scripted.x, z: 70 } }
          : undefined;
    ai.setAuthoredOrder(actor.id, {
      point: b.scripted ?? actor.transform,
      leg: key,
      nextLeg: next,
      targetId: 1,
      paceMs: b.human?.runSpeed,
      arrivalM: 0.6,
      hitPolicy: 'keep-until-breach',
      holdsFocus: previous.get(actor.id)?.holdsFocus ?? b.human?.focusId === 1,
    });
  }
}
