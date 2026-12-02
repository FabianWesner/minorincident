/** A level builds and decorates its district geometry, walkable boundary and barricade slots before simulation starts. */
import type { DistrictLayout } from '../../content/districts/types';
import type { DistrictId } from '../../content/districts/types';
import type { Placement } from '../../content/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { BarricadeSlot } from '../interact/Barricades';
import type { LevelCarryIn } from '../level/level';
/** @levelStrategy A behavior contract for a shared concept; the architecture guard counts each method separately. */
export interface LayoutGeometryStrategy {
  /** Before the DistrictWorld is built: the level's own geometry, the destructible stock, the carried-in aftermath. */
  prepare?(layouts: DistrictLayout[], carry: LevelCarryIn['aftermath']): DistrictLayout[];
  /** Adjust one district's layout after its decor joined and before it is decayed and baked (farm landscape, extra solids). */
  district?(districtId: string, layout: DistrictLayout): void;
  /** Render-only decor this level authors for a district (`src/sim/district/decor.ts`); undefined = not this level's district.
   *  Asked of every package, so sandbox compositions of the district get it too. */
  decor?(districtId: DistrictId, placements: readonly Placement[]): Placement[] | undefined;
  /** Barricade slots of the assembled districts (building rails, defence lines). */
  barricades?(world: DistrictWorld): BarricadeSlot[];
}
