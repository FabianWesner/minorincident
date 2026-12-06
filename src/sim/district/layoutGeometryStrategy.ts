/** Independent layout questions: pre-assembly geometry, district decoration and assembled barricade slots. */
import type { DistrictLayout, DistrictId, Placement } from '../../content/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { BarricadeSlot } from '../interact/Barricades';
import type { LevelCarryIn } from '../level/level';

/** A level-authored reusable layout contribution, passed to another level's geometry hook by shared preparation. */
export interface AftermathLayout {
  prepare(layouts: DistrictLayout[]): DistrictLayout[];
  retires(placement: Placement): boolean;
  readonly shellAssets: readonly string[];
}

/** @levelStrategy The level's geometry before world assembly. */
export interface LayoutGeometryStrategy {
  prepare?: (layouts: DistrictLayout[], context: LayoutContext) => DistrictLayout[];
  prepareWithAftermath?: (layouts: DistrictLayout[], context: LayoutContext & { aftermathLayout: AftermathLayout }) => DistrictLayout[];
}

export interface LayoutContext { carry: LevelCarryIn['aftermath']; }
export interface AftermathLayoutContext extends LayoutContext { aftermathLayout: AftermathLayout; }

/** @levelStrategy Render-only placements owned by a district's packages. */
export interface LayoutDecorationStrategy {
  placements?(districtId: DistrictId, placements: readonly Placement[]): Placement[] | undefined;
}

/** @levelStrategy Barricade slots of the assembled districts. */
export interface LayoutBarricadeStrategy {
  slots?(world: DistrictWorld): BarricadeSlot[];
}
