/** Actor and vehicle residency decisions for moving support and authored encounters. */
import type { SimWorld } from '../root/SimWorld';
type Vec2 = { x: number; z: number };

/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface ResidencyStrategy {
  /** The moving vehicle's collision support point kept loaded. */
  support?(world: SimWorld): Vec2 | null | undefined;
  /** A living level actor residency never sleeps (roadblock members). */
  holds?(world: SimWorld, id: number): boolean;
  /** Admitted actors residency never trims for the director cap (a finale assault). */
  pinned?(world: SimWorld): ReadonlySet<number>;
}
