/** Authored set-piece clearance rejects pickup positions and carried-in displaced props. */
type Vec2 = { x: number; z: number };
/** @levelStrategy A bounded behavior contract; the hook ratchet counts its supplied instance as one concept. */
export interface PlacementStrategy {
  /** A pickup may not be placed here (scripted convoy stops and lanes). */
  pickupBlocked?(at: Vec2, radius: number): boolean;
  /** A carried-in displaced prop or aftermath record may not stay here (a level set piece); it is left out. Asked of the
   *  current level for carried props, and of every package when a town aftermath is captured (sim/district/continuity). */
  displacedBlocked?(at: Vec2): boolean;
}
