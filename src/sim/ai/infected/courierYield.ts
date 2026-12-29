/**
 * Courier knockdown guard (orchestrator 12-19, L8 fairness; uniform for every level): whoever knocked the courier down
 * (an infected or an animal) drops its attack and holds at `courierKnockdownGuard.holdM` until she stands, backing away
 * when closer. Stats, timings and reach are unchanged; the knockdown keeps its natural length (data/motionTimings).
 */
import { infectedVariants } from '../../../data/infected';
import { courierKnockdownGuard } from '../../../data/motionTimings';
import { dAtan2, dHypot } from '../../../core/deterministicMath';
import { moveAgent } from '../../locomotion/AgentMotion';
import type { EntitySnapshot } from '../../world/types';
import type { InfectedState } from '../types';
import { cancelSpecial, type SpecialLifecycleContext } from './specialLifecycle';
import { place, type BodiesContext } from './bodies';

export type CourierYieldContext = SpecialLifecycleContext & BodiesContext;

/** True when `e` yields this tick (its brain is skipped). */
export function yieldToDownedCourier(sys: CourierYieldContext, e: EntitySnapshot, b: InfectedState, courier: EntitySnapshot): boolean {
  const down = courier.survivor?.knockdown,
    tick = sys.world.tick;
  if (!down?.by?.includes(e.id) || tick >= down.until || down.pinned) return false;
  const dx = e.transform.x - courier.transform.x,
    dz = e.transform.z - courier.transform.z,
    d = dHypot(dx, dz);
  // A throw already under way from beyond the hold distance (an Alpha barrage) finishes; she takes it at half damage.
  // Pounces, charges and swipes are cancelled.
  const throwing = !!b.specialAttack && (!!b.specialAttack.projectile || !!b.specialAttack.barrageProjectiles?.length || !!b.specialAttack.barrageRemaining);
  if (throwing && d >= courierKnockdownGuard.holdM) return false;
  if (b.specialAttack) cancelSpecial(sys, e.id);
  if (b.state === 'attack') b.state = 'chase';
  b.grabUntil = 0;
  e.combat!.attacking = false;
  // No new attack before she stands, even for variants that can still approach.
  b.cooldown = Math.max(b.cooldown, down.until);
  // This guard runs before the normal stagger check. Never initiate a retreat during the attacker's own fall.
  const reaction = e.combat!.reaction;
  if (d < courierKnockdownGuard.holdM && d > 1e-4 && !(reaction?.heavy && tick < reaction.until)) {
    const speed = Math.max(1.5, b.speed);
    moveAgent(e, (dx / d) * speed, (dz / d) * speed, sys.infectedNav, tick);
    place(sys, e);
  }
  e.transform.yaw = -dAtan2(-dz, -dx);
  const margin = infectedVariants.get(b.variant)?.knockdownApproachMarginM;
  if (margin !== undefined && d > courierKnockdownGuard.holdM + margin) return false;
  return true;
}
