/**
 * Encounter kit: queued door emergence and the director slots a level holds for it. A queued entry emerges only from a
 * door outside the camera frame and at least `exclusionM` from the courier; once spawned it records where and when.
 */
import type { SpawnDirector } from '../../ai/SpawnDirector';
import type { Point } from '../../npc/types';
import type { SimWorld } from '../../root/SimWorld';
import { snapToClear } from '../../../core/findClear';
import { dCos, dHypot, dSin } from '../../../core/deterministicMath';

/** A door may release a queued infected: fully off screen and at least `exclusionM` from the courier at `courier`. */
export function doorUsable(director: SpawnDirector, door: Point, courier: Point, exclusionM: number): boolean {
  return director.offscreen(door) && dHypot(door.x - courier.x, door.z - courier.z) >= exclusionM;
}

/** Bookkeeping for a queued entry that just emerged as infected `id`. */
export function recordEmergence(world: SimWorld, q: { id: number; at?: number; x?: number; z?: number; seen?: boolean }, id: number): void {
  const e = world.entities.get(id)!;
  q.id = id;
  q.at = world.tick;
  q.x = e.transform.x;
  q.z = e.transform.z;
  q.seen = !world.systems.infected!.director.offscreen(e.transform);
}

/** How far a group is moved back at most, and in what steps. */
const backM = 26,
  stepM = 2;
/**
 * Places for a group that comes running to `goal`: as authored when the picture does not reach there, else the whole group
 * further back on its way until nobody is seen coming into being (straight back first, then to either side). Without such ground
 * the authored places stay.
 */
export function beyondPicture(world: SimWorld, places: readonly Point[], goal: Point, radius = 0.35): Point[] {
  const { nav, director } = world.systems.infected!,
    x = places.reduce((sum, p) => sum + p.x, 0) / places.length - goal.x,
    z = places.reduce((sum, p) => sum + p.z, 0) / places.length - goal.z,
    d = dHypot(x, z) || 1;
  const streets = world.systems.districts?.nav,
    reached = streets?.flood([goal.x, goal.z]);
  const walks = (p: Point) => !streets || reached![streets.index(p.x, p.z)] === 1;
  const authored = places.map(p => snapToClear(nav, p, radius));
  for (let back = 0; back <= backM; back += stepM)
    for (const turn of back ? [0, 0.5, -0.5] : [0]) {
      const dx = ((x * dCos(turn) - z * dSin(turn)) / d) * back,
        dz = ((x * dSin(turn) + z * dCos(turn)) / d) * back;
      const there = places.map(p => snapToClear(nav, { x: p.x + dx, z: p.z + dz }, radius));
      if (there.every((p, i) => director.offscreen(p) && walks(p) && dHypot(p.x - places[i].x - dx, p.z - places[i].z - dz) < 1.5)) return there;
    }
  return authored;
}
