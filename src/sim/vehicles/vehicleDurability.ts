/** A declared level-owned durability policy. Shared vehicles supply the actual car and use ordinary behavior
 * when no owner is installed; the owner contains its stage, presentation and speed rules. */
import type { EntitySnapshot } from '../world/types';
import type { Obstacles } from './Obstacles';
import type { Car } from './types';

export interface VehicleDurability {
  pushingProps(car: Car | undefined): boolean;
  afterProps(): void;
  canDriveAtZero(car: Car): boolean;
  exitBlocked(car: Car | undefined): boolean;
  destroyed(car: Car): void;
  beforePhysics(car: Car): void;
  absorbCrash(car: Car): boolean;
  permitsBoarding(car: Car): boolean;
  contactImpulse(car: Car, impulse: number): void;
  releasedBoarder(car: Car, target: EntitySnapshot, side: number, boarder: boolean): void;
  clearObstacle(car: Car, obstacle: Obstacles['items'][number]): void;
  speedShare(car: Car): number;
  damageState(car: Car): boolean;
}
