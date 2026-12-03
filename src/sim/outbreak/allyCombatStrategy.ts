/** Level-supplied allied combat behavior. Shared combat owns weapon timing, perception and ordinary target scoring;
 * these strategies supply authored target ranking, firing-area constraints, finishing rules and retreat movement. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** @levelStrategy A bounded behavior contract; the hook ratchet counts its supplied instance as one concept. */
export interface AllyCombatStrategy {
  /** Whether an otherwise visible target point may be fired on. */
  canFireAt?(world: SimWorld, at: { x: number; z: number }): boolean;
  /** Whether this ally may finish a downed target instead of waiting for recovery. */
  canFinish?(world: SimWorld, ally: EntitySnapshot, target: EntitySnapshot): boolean;
  /** One target ordering hook: rank 0 ordinary, 1 Alpha, 2 urgent, 3 finishable, 4 rescue; lower score wins ties. */
  orderTarget?(world: SimWorld, ally: EntitySnapshot, target: EntitySnapshot, rank: number, score: number): { rank: number; score: number };
  /** Move an ally on a run order while its ordinary self-defence continues. */
  retreat?(world: SimWorld, ally: EntitySnapshot, player: EntitySnapshot): void;
}

/** Prioritize an infected biting an evacuee selected by the level. */
export function protectEscorted(isEscorted: (world: SimWorld, id: number) => boolean): AllyCombatStrategy {
  return {
    orderTarget(world, _ally, target, rank, score) {
      const brain = target.infected?.human;
      return { rank: brain?.mode === 'bite' && isEscorted(world, brain.biteTargetId) ? 4 : rank, score };
    },
  };
}
