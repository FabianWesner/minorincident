import { worldAssets } from '../../assets/worldDefinitions';
import { compositionHooks } from '../missions/levelRules';
import type { Vec2 } from '../../input/InputFrame';
import type { SimWorld } from '../world/SimWorld';
import { ringSearch } from '../../core/maths';

const pickupFootprint = 0.45;
/** A vehicle footprint on the ground. */
export interface Hull {
  x: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}
/** The point is within `radius` of the hull. */
export function overlaps(p: Vec2, h: Hull, radius: number): boolean {
  const dx = p.x - h.x,
    dz = p.z - h.z,
    c = Math.cos(h.yaw),
    s = Math.sin(h.yaw);
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - h.length / 2), Math.max(0, Math.abs(dx * s + dz * c) - h.width / 2)) < radius;
}
/** Shared placement check, including scripted convoy stop poses which have no physics vehicle. */
function pickupPlacementClear(world: SimWorld, at: Vec2, radius = pickupFootprint): boolean {
  if (world.infected && !world.infected.nav.clear(at.x, at.z, radius)) return false;
  if (world.trapRescue && !world.trapRescue.reachable(at.x, at.z)) return false;
  for (const car of world.vehicles?.cars.values() ?? []) {
    const t = car.entity.transform,
      d = car.physics.def;
    if (overlaps(at, { ...t, length: d.length, width: d.width }, radius + 0.3)) return false;
  }
  for (const e of world.entities.iterate()) {
    if (e.kind !== 'setpiece' || !e.archetype.startsWith('veh.') || e.hidden || e.transform.y > 4) continue;
    const d = worldAssets[e.archetype]?.dimensions;
    if (d && overlaps(at, { ...e.transform, length: d.x, width: d.z }, radius + 0.3)) return false;
  }
  return !compositionHooks(world.missions?.state.id ?? world.districts?.composition.id).pickupBlocked?.(at, radius);
}
/** Deterministic nearest clear pavement. Runs at spawn, never every frame or on collected packs. */
export function clearPickupPosition(world: SimWorld, at: Vec2): Vec2 {
  if (!world.districts || pickupPlacementClear(world, at)) return at;
  const p = ringSearch(at, { from: 0.5, to: 16, step: 0.5, rays: 32 }, q => pickupPlacementClear(world, q));
  if (p) return p;
  throw new Error(`No clear pickup placement near (${at.x}, ${at.z}) in ${world.districts.composition.id}`);
}
