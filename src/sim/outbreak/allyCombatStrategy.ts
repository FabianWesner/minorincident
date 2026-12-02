/** Level-supplied allied combat behavior. Shared combat owns weapon timing, perception and ordinary target scoring;
 * these strategies supply authored target ordering, firing-area constraints and retreat movement. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** Target ordering is lexicographic: higher rank first, then lower distance score. */
export interface TargetOrder {
  readonly rank: number;
  readonly score: number;
}

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface AllyCombatStrategy {
  /** Whether an otherwise visible target point may be fired on. */
  canFireAt?(world: SimWorld, at: { x: number; z: number }): boolean;
  /** Adjust the target's complete ordering. This query is pure and must not mutate combat state. */
  orderTarget?(world: SimWorld, ally: EntitySnapshot, target: EntitySnapshot, order: TargetOrder): TargetOrder;
  /** Move an ally on a run order while its ordinary self-defence continues. */
  retreat?(world: SimWorld, ally: EntitySnapshot, player: EntitySnapshot): void;
}

/** Soldiers prioritize a biter holding a member of the supplied evacuation roster. */
export function protectEscorted(ally: EntitySnapshot, target: EntitySnapshot, order: TargetOrder, roster: readonly number[]): TargetOrder {
  if (ally.civilian?.ally?.role !== 'soldier' || order.rank === 4) return order;
  const brain = target.infected?.human;
  return brain?.mode === 'bite' && roster.includes(brain.biteTargetId) ? { ...order, rank: 4 } : order;
}
