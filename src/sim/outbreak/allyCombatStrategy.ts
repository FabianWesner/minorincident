/** Level-supplied allied combat behavior. Shared combat owns weapon timing, perception and ordinary target scoring;
 * these strategies supply authored target ranking, firing-area constraints, finishing rules and retreat movement. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface AllyCombatStrategy {
  /** Whether an otherwise visible target point may be fired on. */
  canFireAt?(world: SimWorld, at: { x: number; z: number }): boolean;
  /** Whether this ally may finish a downed target instead of waiting for recovery. */
  canFinish?(world: SimWorld, ally: EntitySnapshot, target: EntitySnapshot): boolean;
  /** Adjust the shared rank: 0 ordinary, 1 Alpha, 2 urgent, 3 finishable, 4 rescue. */
  rankTarget?(world: SimWorld, ally: EntitySnapshot, target: EntitySnapshot, rank: number): number;
  /** Adjust the shared distance score (lower wins among equal ranks). */
  scoreTarget?(world: SimWorld, ally: EntitySnapshot, target: EntitySnapshot, score: number): number;
  /** Move an ally on a run order while its ordinary self-defence continues. */
  retreat?(world: SimWorld, ally: EntitySnapshot, player: EntitySnapshot): void;
}
