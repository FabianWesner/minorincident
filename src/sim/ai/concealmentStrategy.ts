/** Concealing landscape queries shared by perception, companion warnings and courier noise. */
import type { SimWorld } from '../root/SimWorld';
type Vec2 = { x: number; z: number };

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface ConcealmentStrategy {
  /** A point inside concealing cover limits infected sight there and hides an infected from the corgi. */
  concealedAt?(world: SimWorld, x: number, z: number): boolean;
  /** Extra sight blocker between two ground points. */
  blocked?(world: SimWorld, from: Vec2, to: Vec2): boolean;
}
