/**
 * Special-move lifecycle shared by the dispatcher (specials.ts), the physical resolvers (physical.ts) and body state
 * (bodies.ts): per-target hit bookkeeping, finish into recovery, cancel, and releasing a pin or a mega grab.
 * Context (`SpecialLifecycleContext`): hooks, props, world.
 */
import { megaAlpha } from '../../../data/megaAlpha';
import { resetResponse } from '../../../core/MotionResponse';
import { infectedSpecialMoves, infectedSpecialRecoveryTicks, infectedTraits } from '../../../data/infected';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedSpecialAttack } from '../types';
import type { InfectedSystem } from './InfectedSystem';

export type SpecialLifecycleContext = Pick<InfectedSystem, 'hooks' | 'props' | 'world'>;
/** Active resolvers call this before each target effect, never during the windup. */
export function specialHit(sys: SpecialLifecycleContext, sourceId: number, targetId: number): boolean {
  const a = sys.world.entities.get(sourceId)?.infected?.specialAttack;
  if (!a || a.stage !== 'active' || a.hitIds.includes(targetId)) return false;
  a.hitIds.push(targetId);
  return true;
}
export function finishSpecial(sys: SpecialLifecycleContext, sourceId: number): boolean {
  const e = sys.world.entities.get(sourceId),
    b = e?.infected,
    a = b?.specialAttack;
  if (!e || !b || !a || a.stage !== 'active') return false;
  sys.props.settleSpecial(a);
  if (infectedSpecialMoves[a.move].travel?.style === 'leap')
    e.transform.y = (sys.world.systems.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
  if (e.locomotion) resetResponse(e.locomotion);
  a.stage = 'recovery';
  a.recoveryUntil = Math.max(
    sys.world.tick + (b.pursuit ? megaAlpha.recoveryTicks : b.alphaType ? 48 : infectedSpecialRecoveryTicks),
    a.obstructionUntil ?? 0,
  );
  b.specialRecoveryUntil = a.recoveryUntil;
  e.combat!.attacking = false;
  sys.world.events.emit({
    type: 'infected.special',
    tick: sys.world.tick,
    sourceId,
    move: a.move,
    attackId: a.attackId,
    stage: 'recovery',
  });
  return true;
}
export function cancelSpecial(sys: SpecialLifecycleContext, sourceId: number): void {
  const e = sys.world.entities.get(sourceId),
    b = e?.infected,
    a = b?.specialAttack;
  if (a && sys.world.systems.infected!.protectedSpecials.has(a.attackId)) return;
  if (!e || !b || !a) return;
  if (b.pursuit || a.stage === 'active') (b.specialCooldowns ??= {})[a.move] = a.cooldownExpiry;
  releaseMegaGrab(sys, a);
  sys.props.settleSpecial(a);
  if (infectedSpecialMoves[a.move].travel?.style === 'leap')
    e.transform.y = (sys.world.systems.districts?.supportBelow(e.transform.x, e.transform.z, e.transform.y - 0.7) ?? 0) + 0.7;
  b.specialRecoveryUntil = Math.max(
    b.specialRecoveryUntil ?? 0,
    sys.world.tick + (b.pursuit ? megaAlpha.recoveryTicks : b.alphaType ? 48 : infectedSpecialRecoveryTicks),
  );
  sys.world.events.emit({
    type: 'infected.special',
    tick: sys.world.tick,
    sourceId,
    move: a.move,
    attackId: a.attackId,
    stage: 'cancelled',
  });
  if (b.alphaType && e.health.current > 0) {
    a.stage = 'recovery';
    a.recoveryUntil = b.specialRecoveryUntil;
  } else delete b.specialAttack;
  e.combat!.attacking = false;
}
export function releasePin(sys: SpecialLifecycleContext, source: EntitySnapshot): void {
  const b = source.infected!,
    target = sys.world.entities.get(b.heardTargetId || 1),
    until = b.grabUntil;
  b.grabUntil = 0;
  if (b.arenaBoss?.arena === 'lion' && until > sys.world.tick) {
    const recoveryUntil = sys.world.tick + 90;
    b.arenaBoss.exposedUntil = recoveryUntil;
    b.arenaBoss.readyAt = Math.max(b.arenaBoss.readyAt, recoveryUntil);
    if (b.specialAttack) {
      b.specialAttack.stage = 'recovery';
      b.specialAttack.recoveryUntil = recoveryUntil;
    }
  }
  if ((infectedTraits(source.archetype)?.special !== 'pin' && b.alphaType !== 'leaper') || until <= sys.world.tick || !target) return;
  if (target.civilian?.knockedUntil === until) target.civilian.knockedUntil = sys.world.tick;
  if (target.escort?.knockedUntil === until) target.escort.knockedUntil = sys.world.tick;
  if (target.survivor?.knockdown?.until === until) delete target.survivor.knockdown;
  if (target.combat?.staggerUntil === until) target.combat.staggerUntil = sys.world.tick;
  if (target.combat?.reaction?.until === until) delete target.combat.reaction;
}
export function releaseMegaGrab(sys: SpecialLifecycleContext, a: InfectedSpecialAttack): void {
  if (a.grabbedId === undefined) return;
  const target = sys.world.entities.get(a.grabbedId);
  if (target?.survivor && target.survivor.knockdown?.until === a.grabReleaseTick) delete target.survivor.knockdown;
  if (target?.combat && target.combat.staggerUntil === a.grabReleaseTick) target.combat.staggerUntil = sys.world.tick;
  delete a.grabbedId;
}
