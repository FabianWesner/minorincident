import { l10Services } from '../services';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { DamageEvent } from '../../../sim/combat/Damage';
import { interruptActor } from '../../../sim/combat/interruptActor';
import { megaAlpha } from './constants';
import { ticksCeil } from '../../../core/maths';
import { pursuitProfile } from './profile';
/** The pursuer owns its interruption cooldown and per-hit reaction decisions; this bookkeeping never enters shared state. */
export function installPursuitInterruption(world: SimWorld): () => void {
  const reactions = new WeakMap<DamageEvent, boolean>();
  return l10Services(world).concernHooks.hitResponse.install(event => {
    if (event.type === 'damage.interrupting') {
      const target = world.entities.get(event.targetId),
        b = target?.infected;
      if (!target || !b?.pursuit) return;
      const hit = event.hit,
        profile = pursuitProfile(world);
      const reacted =
        !event.protectedWindup &&
        hit.base * hit.multiplier > 0 &&
        !!(
          hit.stagger > 0 ||
          hit.knockback > 0 ||
          hit.knockdown ||
          hit.knockdownTicks ||
          hit.base * hit.multiplier > profile.damageStaggerThreshold
        ) &&
        world.tick >= (b.megaStaggerReady ?? 0);
      if (reacted) {
        b.megaStaggerReady = world.tick + megaAlpha.staggerCooldownTicks;
        interruptActor(
          world,
          target,
          Math.min(megaAlpha.staggerTicks, Math.max(profile.staggerFloorTicks, ticksCeil(hit.stagger))),
          megaAlpha.staggerTicks,
        );
      }
      const adjusted = {
        ...hit,
        knockback: reacted ? Math.min(0.4, hit.knockback) : 0,
        stagger: 0,
        knockdown: false,
        knockdownTicks: 0,
        part: undefined,
      };
      reactions.set(adjusted, reacted);
      return { hit: adjusted };
    }
    if (event.type === 'damage.stagger.preparing') {
      if (!reactions.get(event.hit)) return;
      const target = world.entities.get(event.targetId)!;
      return { stagger: (target.combat!.staggerUntil - world.tick) / 60 };
    }
    if (event.type === 'damage.reaction.considering') {
      if (reactions.get(event.hit)) return { claim: true };
    }
    if (event.type === 'damage.flinch.considering') {
      const target = world.entities.get(event.targetId)!;
      if (target.infected?.pursuit && !reactions.get(event.hit) && target.health.current > 0) return { claim: true };
    }
    if (event.type === 'damage.heavy.considering') {
      if (world.entities.get(event.targetId)?.infected?.pursuit)
        return { claim: true };
    }
    return undefined;
  });
}
