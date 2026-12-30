/** Concealing placements share point and segment queries across perception, movement and companion warnings.
 * Authored model rosters and world-space strips select the cover; empty rosters leave every query clear. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { DistrictLayout, Placement, Point } from '../../content/districts/types';
import { dHypot } from '../../core/deterministicMath';

type CropIndex = Map<string, Placement[]>;
const indexes = new WeakMap<DistrictLayout, { models: readonly string[]; cells: CropIndex }>();
function cropIndex(layout: DistrictLayout, models: readonly string[]): CropIndex {
  const cached = indexes.get(layout);
  if (cached?.models === models) return cached.cells;
  const index: CropIndex = new Map();
  for (const p of layout.placements)
    if (models.includes(p.assetId)) {
      const { min, max } = p.visualAabb;
      for (let x = Math.floor(min[0] / 32); x <= Math.floor(max[0] / 32); x++)
        for (let z = Math.floor(min[2] / 32); z <= Math.floor(max[2] / 32); z++) {
          const key = `${x}:${z}`,
            rows = index.get(key);
          if (rows) rows.push(p);
          else index.set(key, [p]);
        }
    }
  indexes.set(layout, { models, cells: index });
  return index;
}
/** Somebody crouched in a hiding place of their own choice is overlooked from farther off than this (m). */
const crouchedSightM = 3.5;
export function overlooked(from: { x: number; z: number }, e: EntitySnapshot | undefined): boolean {
  if (e?.mind?.intent !== 'hide' || !e.civilian?.panic?.haven?.cower) return false;
  return dHypot(e.transform.x - from.x, e.transform.z - from.z) > crouchedSightM;
}
export function concealedAt(world: SimWorld, x: number, z: number): boolean {
  return world.rules.perception.concealingAreas.some(area => {
    if (x < area.minX || x > area.maxX) return false;
    const d = world.systems.districts?.districts.find(d => d.id === area.district);
    if (!d) return false;
    const localX = x - d.origin[0],
      localZ = z - d.origin[1];
    return (cropIndex(d.layout, area.models).get(`${Math.floor(localX / 32)}:${Math.floor(localZ / 32)}`) ?? []).some(
      p => localX >= p.visualAabb.min[0] && localX <= p.visualAabb.max[0] && localZ >= p.visualAabb.min[2] && localZ <= p.visualAabb.max[2],
    );
  });
}
/** Sight also breaks when both endpoints are outside but the ray crosses a standing-crop block. Hearing never uses this. */
export function coverBlocksSight(world: SimWorld, from: Point, to: Point): boolean {
  if (!world.rules.perception.concealingAreas.some(area => Math.min(from[0], to[0]) <= area.maxX && Math.max(from[0], to[0]) >= area.minX))
    return false;
  const dx = to[0] - from[0],
    dz = to[1] - from[1],
    distance = dHypot(dx, dz);
  if (distance <= 3) return false;
  const steps = Math.ceil(distance); // one metre < narrowest crop block; ordinary vision is only 14–16 m
  for (let i = 0; i <= steps; i++) if (concealedAt(world, from[0] + (dx * i) / steps, from[1] + (dz * i) / steps)) return true;
  return false;
}
