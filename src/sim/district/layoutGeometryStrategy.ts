/** Independent layout questions: pre-assembly geometry, district decoration and assembled barricade slots. */
import type { DistrictLayout, DistrictId, Placement } from '../../content/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { BarricadeSlot } from '../interact/Barricades';
import type { LevelCarryIn } from '../level/level';

/** @levelStrategy The level's geometry before world assembly. */
export interface LayoutGeometryStrategy {
  prepare?(layouts: DistrictLayout[], carry: LevelCarryIn['aftermath']): DistrictLayout[];
}

/** @levelStrategy Render-only placements owned by a district's packages. */
export interface LayoutDecorationStrategy {
  placements?(districtId: DistrictId, placements: readonly Placement[]): Placement[] | undefined;
}

/** @levelStrategy Barricade slots of the assembled districts. */
export interface LayoutBarricadeStrategy {
  slots?(world: DistrictWorld): BarricadeSlot[];
}
