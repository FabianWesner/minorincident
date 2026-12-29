/**
 * Checkpoint restore of an infected brain after its tick fields were rebased (`rebaseEntity`, src/sim/world/rebase.ts):
 * re-arms physics projectiles and keeps the attack sequence ahead of every restored attack id.
 * Context (`RestoreContext`): sequence.
 */
import type { InfectedState } from '../types';
import type { InfectedSystem } from './InfectedSystem';

export type RestoreContext = Pick<InfectedSystem, 'sequence'>;

/** Re-arm a restored brain: projectiles in flight take their saved velocity again; attack ids stay unique. */
export function rearmRestored(sys: RestoreContext, b: InfectedState): void {
  sys.sequence = Math.max(sys.sequence, b.attackId, b.specialAttack?.attackId ?? 0, b.roar?.attackId ?? 0);
  if (b.specialAttack?.projectile?.physics) b.specialAttack.projectile.restoreVelocity = true;
  for (const flight of b.specialAttack?.barrageProjectiles ?? []) if (flight.physics) flight.restoreVelocity = true;
}
