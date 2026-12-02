/** Authored fire-proof surfaces and road segments constrain vegetation fire spread. */
import type { DistrictLayout } from '../../content/districts/types';
import type { Placement } from '../../content/districts/types';
type Vec2 = { x: number; z: number };
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface FireSpreadStrategy {
  /** Extra fire-proof surfaces of a district (an evacuation lane) for the fire spread checks. */
  fireSurfaces?(districtId: string, placements: readonly Placement[]): DistrictLayout['surfaces'] | undefined;
  /** A vegetation fire never spreads across this segment (authored road lanes). */
  fireBreak?(a: Vec2, b: Vec2): boolean;
}
