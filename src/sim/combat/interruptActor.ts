import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
/** Cancel a move and apply interruption deadlines while retaining its previous recovery. */
export function interruptActor(world: SimWorld, target: EntitySnapshot, staggerTicks: number, recoveryTicks: number): void {
  const recovery = target.infected!.specialRecoveryUntil ?? 0;
  world.systems.infected?.cancelSpecial(target.id);
  target.infected!.specialRecoveryUntil = Math.max(recovery, world.tick + recoveryTicks);
  target.combat!.staggerUntil = Math.max(target.combat!.staggerUntil, world.tick + staggerTicks);
}
