/**
 * The placed-light registry of a loaded district world: every light anchor of every surviving placement, positioned in
 * world space, with its power group and whether it starts lit (the level's `anchorPowerGroups` rule decides which
 * groups follow the anchor's own circuit). LightPower switches them; the render light views draw them.
 */
import { anchorsFor, placeAnchor, placedLightId, type PlacedLight } from '../../data/placedLights';
import { rulesOf } from '../level/levelRules';
import type { DistrictWorld } from '../world/DistrictWorld';

/** Build the anchor registry once from the resolved layout, including lights without pools.
 * Parked vehicles use the vehicle owner's headlight/brake/beacon state instead. */
export function placedLights(world: DistrictWorld): PlacedLight[] {
  const lights: PlacedLight[] = [];
  const anchorPowered = rulesOf(world.level).world.anchorPowerGroups;
  for (const district of world.districts) {
    const removed = new Set(district.decay.removed),
      lit = new Set(district.decay.lights);
    for (const placement of district.decay.placements) {
      if (removed.has(placement.id) || placement.assetId.startsWith('veh.')) continue;
      for (const authored of anchorsFor(placement.assetId)) {
        const anchor = placement.lightAnchor
          ? { ...authored, ...placement.lightAnchor }
          : (district.gameplay.retuneLight?.(placement, authored) ?? authored);
        lights.push({
          id: placedLightId(district.id, district.origin, placement.id, anchor.name),
          placementId: placement.id,
          assetId: placement.assetId,
          group: anchor.powerGroup === 'self' ? placement.lightGroup : anchor.powerGroup,
          anchor,
          ...placeAnchor(
            anchor,
            [placement.position[0] + district.origin[0], placement.position[1], placement.position[2] + district.origin[1]],
            placement.yaw,
            placement.scale,
          ),
          ground: placement.position[1],
          ...(placement.decorLights ? { decor: true } : {}),
          on: lit.has(anchorPowered.includes(anchor.powerGroup) ? anchor.powerGroup : placement.lightGroup),
        });
      }
    }
  }
  return lights;
}
