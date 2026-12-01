/**
 * Checkpoint restore: rebases the absolute special-move timers of a restored infected by `delta` ticks.
 * Context (`RestoreContext`): sequence.
 */
import type { InfectedSpecialMove } from '../../../data/infected';
import type { InfectedState } from '../types';
import type { InfectedSystem } from './InfectedSystem';

export type RestoreContext = Pick<InfectedSystem, 'sequence'>;

/** Rebase serialized timers when a checkpoint is restored at a later world tick. */
export function restoreSpecialTimers(sys: RestoreContext, b: InfectedState, delta: number): void {
  if (b.arenaBoss?.scavengeProgress) b.arenaBoss.scavengeProgress.at += delta;
  if (b.arenaBoss?.approachProgress) b.arenaBoss.approachProgress.at += delta;
  if (b.arenaBoss?.motionProgress) b.arenaBoss.motionProgress.at += delta;
  if (b.arenaBoss?.hunt) b.arenaBoss.hunt.until += delta;
  if (b.arenaBoss?.traversal) b.arenaBoss.traversal.start += delta;
  if (b.arenaBoss) {
    b.arenaBoss.exposedUntil += delta;
    b.arenaBoss.readyAt += delta;
  }
  sys.sequence = Math.max(sys.sequence, b.attackId, b.specialAttack?.attackId ?? 0, b.roar?.attackId ?? 0);
  if (b.proximityNotice) b.proximityNotice.until += delta;
  if (b.alphaSpecialStarted !== undefined) b.alphaSpecialStarted += delta;
  if (b.pressureTarget) b.pressureTarget.until += delta;
  if (b.l8ShotRefreshAt !== undefined) b.l8ShotRefreshAt += delta;
  if (b.megaStaggerReady !== undefined) b.megaStaggerReady += delta;
  if (b.pipeBombReady !== undefined) b.pipeBombReady += delta;
  if (b.staggerReady !== undefined) b.staggerReady += delta;
  if (b.specialAttack?.grabReleaseTick !== undefined) b.specialAttack.grabReleaseTick += delta;
  if (b.roar) {
    b.roar.until += delta;
    if (b.roar.speedUntil !== undefined) b.roar.speedUntil += delta;
  }
  if (b.specialAttack?.projectile) {
    b.specialAttack.projectile.started += delta;
    if (b.specialAttack.projectile.physics) b.specialAttack.projectile.restoreVelocity = true;
  }
  for (const flight of b.specialAttack?.barrageProjectiles ?? []) {
    flight.started += delta;
    if (flight.physics) flight.restoreVelocity = true;
  }
  if (b.specialAttack?.barrageNextTick !== undefined) b.specialAttack.barrageNextTick += delta;
  if (b.specialAttack?.impactTick !== undefined) b.specialAttack.impactTick += delta;
  if (b.specialAttack?.obstructionUntil) b.specialAttack.obstructionUntil += delta;
  if (b.specialRecoveryUntil) b.specialRecoveryUntil += delta;
  if (b.specialCooldowns) for (const move of Object.keys(b.specialCooldowns) as InfectedSpecialMove[]) b.specialCooldowns[move]! += delta;
  const a = b.specialAttack;
  if (a) {
    a.startTick += delta;
    a.activeTick += delta;
    a.cooldownExpiry += delta;
    if (a.recoveryUntil) a.recoveryUntil += delta;
  }
}
