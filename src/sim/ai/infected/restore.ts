/**
 * Checkpoint restore: rebases the absolute special-move timers of a restored infected by `delta` ticks
 * (descriptor `infectedSpecialTicks`) and re-arms physics projectiles and the attack sequence.
 * Context (`RestoreContext`): sequence.
 */
import { rebaseTicks } from '../../../core/ticks';
import { infectedSpecialTicks, type InfectedState } from '../types';
import type { InfectedSystem } from './InfectedSystem';

export type RestoreContext = Pick<InfectedSystem, 'sequence'>;

/** Rebase serialized timers when a checkpoint is restored at a later world tick. */
export function restoreSpecialTimers(sys: RestoreContext, b: InfectedState, delta: number): void {
  rebaseTicks(b, infectedSpecialTicks, delta);
  sys.sequence = Math.max(sys.sequence, b.attackId, b.specialAttack?.attackId ?? 0, b.roar?.attackId ?? 0);
  if (b.specialAttack?.projectile?.physics) b.specialAttack.projectile.restoreVelocity = true;
  for (const flight of b.specialAttack?.barrageProjectiles ?? []) if (flight.physics) flight.restoreVelocity = true;
}

/** `recoverAt`/`deadAt` of a downed body move together, and only while a recovery is pending (`recoverAt >= 0`). */
export function rebaseRecovery(b: InfectedState, delta: number): void {
  if (b.recoverAt >= 0) {
    b.recoverAt += delta;
    b.deadAt += delta;
  }
}
