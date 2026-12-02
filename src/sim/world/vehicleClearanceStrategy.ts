/** Moving convoy clearance shares one model between passenger solid queries and body admission near vehicle hulls. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from './types';
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface VehicleClearanceStrategy {
  /** Hull supporting a hidden passenger, if any. */
  passengerHull?(world: SimWorld, entity: EntitySnapshot): number | undefined;
  /** False when a body would enter the moving convoy's clearance band. */
  clearOfMovingVehicles?(world: SimWorld, at: { x: number; z: number }, entity: EntitySnapshot, radius: number): boolean | undefined;
}
