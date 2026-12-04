import type { SimWorld } from '../../../sim/root/SimWorld';
import type { DamageEvent } from '../../../sim/combat/Damage';
import { interruptActor } from '../../../sim/combat/interruptActor';
import { megaAlpha } from './constants';
import { ticksCeil } from '../../../core/maths';
import { pursuitProfile } from './profile';
/** The pursuer owns its interruption cooldown and per-hit reaction decisions; this bookkeeping never enters shared state. */
export function installPursuitInterruption(world: SimWorld): () => void {
  const damage = world.systems.combat!.damage,
    reactions = new WeakMap<DamageEvent, boolean>();
  const interrupt = damage.observations.on('damage.interrupting', event => {
    if (event.type !== 'damage.interrupting') return;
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
    damage.replaceInterruptedHit(target.id, adjusted);
  });
  const stagger = damage.observations.on('damage.stagger.preparing', event => {
    if (event.type !== 'damage.stagger.preparing' || !reactions.get(event.hit)) return;
    const target = world.entities.get(event.targetId)!;
    damage.overrideStagger(target.id, (target.combat!.staggerUntil - world.tick) / 60);
  });
  const force = damage.observations.on('damage.reaction.considering', event => {
    if (event.type === 'damage.reaction.considering' && reactions.get(event.hit)) damage.forceReaction(event.targetId);
  });
  const flinch = damage.observations.on('damage.flinch.considering', event => {
    if (event.type !== 'damage.flinch.considering') return;
    const target = world.entities.get(event.targetId)!;
    if (target.infected?.pursuit && !reactions.get(event.hit) && target.health.current > 0) damage.suppressFlinch(target.id);
  });
  const heavy = damage.observations.on('damage.heavy.considering', event => {
    if (event.type === 'damage.heavy.considering' && world.entities.get(event.targetId)?.infected?.pursuit)
      damage.suppressHeavy(event.targetId);
  });
  return () => {
    interrupt();
    stagger();
    force();
    flinch();
    heavy();
  };
}
