/** Authored surface speed caps for floor-damaged vehicles. Reads actual district geometry and the shared numeric cap table. */
import { surfaceUnder } from '../../content/districts/decorationSurface';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';

/** Apply the authored terrain speed table at the vehicle's current point. */
export function vehicleSurfaceCap(world: SimWorld, car: EntitySnapshot): number | undefined {
  for (const rule of world.rules.vehicles.surfaceCaps) {
    const district = world.systems.districts?.districts.find(d => d.id === rule.district);
    if (!district) continue;
    const surface = surfaceUnder(district.layout, car.transform.x - district.origin[0], car.transform.z - district.origin[1]);
    if (!rule.exemptSurfaces.includes(surface ?? '')) return rule.capMs;
  }
  return undefined;
}
