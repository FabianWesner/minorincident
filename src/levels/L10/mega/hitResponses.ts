import { l10Services } from '../services';
import { pursuitPipeBombRearmTicks } from './constants';
import './damageEvents';
import type { SimWorld } from '../../../sim/root/SimWorld';
/** The pursuer keeps its own poise, protects an existing knockdown, and receives capped crowd-impact hits. */
export function installPursuitHitResponses(world: SimWorld): () => void {
  const damage = world.systems.combat!.damage;
  return l10Services(world).concernHooks.crowdImpact.install(event => {
    if (event.type === 'damage.faction.considering') {
      if (event.hit.thrownFall && world.entities.get(event.sourceId)?.infected?.pursuit && world.entities.get(event.targetId)?.infected)
        return { claim: true };
    }
    if (event.type === 'damage.poise.preparing') {
      if (world.entities.get(event.targetId)?.infected?.pursuit) return { claim: true };
    }
    if (event.type === 'damage.knockdown.preparing') {
      const source = world.entities.get(event.sourceId),
        target = world.entities.get(event.targetId);
      if (source?.infected?.pursuit && (target?.survivor?.knockdown?.until ?? 0) > world.tick) return { claim: true };
    }
    if (event.type === 'damage.kick.sweeping') {
      if (!world.entities.get(event.targetId)?.infected?.pursuit) return;
      damage.apply({
        ...event.hit,
        sourceId: event.bodyId,
        targetId: event.targetId,
        origin: event.from,
        base: 1,
        multiplier: 1,
        type: 'status',
        knockback: 0.4,
        stagger: 0.5,
        knockdown: false,
        knockdownTicks: 0,
      });
      return { claim: true };
    }
    if (event.type === 'damage.floor.considering') {
      const target = world.entities.get(event.targetId);
      if (target?.infected?.pursuit && world.tick < (target.infected.pipeBombReady ?? 0)) return { claim: true };
    }
    if (event.type === 'damage.flooring') {
      const target = world.entities.get(event.targetId);
      if (target?.infected?.pursuit) target.infected.pipeBombReady = event.until + pursuitPipeBombRearmTicks;
    }
    return undefined;
  });
}
