/**
 * Render-only storytelling decor of a district: drawn, but no collider, pushable body or nav footprint (DistrictWorld and
 * placementColliders skip it), so the sim, its entity ids, routes, triggers and timings stay byte-identical. The level
 * packages author the pieces (`LevelLayoutHooks.decor`); this module turns spots into placements and caches each list.
 */
import { canonicalScale } from '../../content/districts/canonicalScale';
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { DistrictId, Placement } from '../../content/districts/types';
import { levelPackages } from '../level/levelRegistry';
import { dCos, dSin } from '../../core/deterministicMath';

/** One decor piece in district-local coordinates. */
export type DecorSpot = { id?: string; asset: string; x: number; z: number; y?: number; yaw?: number; scale?: number };

/** The decor placement of `spot` (default id `decor-<district>-<i>`), with its rotated visual box. */
export function decorPlacement(district: string, i: number, s: DecorSpot): Placement {
  const d = worldAssets[s.asset];
  if (!d) throw new Error(`Unregistered decor asset ${s.asset}`);
  const k = canonicalScale(s.asset, s.scale ?? 1),
    yaw = s.yaw ?? 0,
    y = s.y ?? 0,
    c = Math.abs(dCos(yaw)),
    n = Math.abs(dSin(yaw));
  const hx = ((c * d.dimensions.x + n * d.dimensions.z) * k) / 2,
    hz = ((n * d.dimensions.x + c * d.dimensions.z) * k) / 2;
  return {
    id: s.id ?? `decor-${district}-${i}`,
    assetId: s.asset,
    position: [s.x, y, s.z],
    yaw,
    scale: [k, k, k],
    minTier: 0,
    maxTier: 6,
    allowRoad: true,
    lightGroup: 'decor',
    decor: true,
    visualAabb: { min: [s.x - hx, y, s.z - hz], max: [s.x + hx, y + d.dimensions.y * k, s.z + hz] },
  };
}

const cache = new Map<string, Placement[]>();
/** Render-only decor of a district (empty when no level package dresses it). Deterministic and cached per layout. */
export function districtDecor(district: DistrictId, placements: readonly Placement[]): Placement[] {
  const key = `${district}:${placements.length}`,
    hit = cache.get(key);
  if (hit) return hit;
  const list = levelPackages().flatMap(pkg => pkg.hooks?.layout?.decor?.placements?.(district, placements) ?? []);
  cache.set(key, list);
  return list;
}
