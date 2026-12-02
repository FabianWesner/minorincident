/** Authored set-piece clearance rejects pickup positions. */
type Vec2 = { x: number; z: number };
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface PlacementStrategy {
  /** A pickup may not be placed here (scripted convoy stops and lanes). */
  pickupBlocked?(at: Vec2, radius: number): boolean;
}
