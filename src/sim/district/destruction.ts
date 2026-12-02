/**
 * Destructible stock: a level opts parts of its authored layouts into the destruction system (vehicles, timber sheds,
 * metal props) before the district colliders and the sim destruction owner are built. The level package decides which
 * placements (its `layout.geometry.prepare` strategy); this module owns the copy-and-mark mechanics and the shared stock rules.
 */
import { worldAssets } from '../../assets/worldDefinitions';
import type { DistrictLayout, Placement } from '../../content/districts/types';

/** A parked civilian car or wreck (the ordinary street stock). */
export const civilianCar = (assetId: string): boolean => !!worldAssets[assetId]?.world.civilianCar;

/** Neighbourhood stock buildings that break as timber. */
const timberStock: ReadonlySet<string> = new Set(['bld.shed']);
/** Copies of `layouts` in which `mark` may set `placement.destruction`; districts `inDistrict` rejects stay untouched. */
export function markDestructible(
  layouts: DistrictLayout[],
  mark: (p: Placement) => void,
  inDistrict: (district: string) => boolean = () => true,
): DistrictLayout[] {
  return layouts.map(source => {
    if (!inDistrict(source.district)) return source;
    const layout = structuredClone(source);
    for (const p of layout.placements) mark(p);
    return layout;
  });
}

/** The neighbourhood stock: parked civilian cars and sheds, except the level's authored combat dressing (cover, burning
 *  wrecks and route blockers whose placement ids start with `combatPrefix`). */
export function neighbourhoodStock(combatPrefix?: string): (p: Placement) => void {
  return p => {
    if (civilianCar(p.assetId) && !(combatPrefix && p.id.startsWith(combatPrefix))) p.destruction = { class: 'vehicle' };
    if (timberStock.has(p.assetId)) p.destruction = { class: 'timber' };
  };
}
