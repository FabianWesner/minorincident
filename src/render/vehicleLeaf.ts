import { vehicleDoorId, vehicleDoors } from '../data/vehicleDoors';
import type { SimWorld } from '../sim/root/SimWorld';

/** Somebody of a story climbs in or out through the door of vehicle `id` (its own passengers have their own clock). */
export function holdCrewDoor(world: SimWorld, id: number, record: { doorHeldAt: number }, alpha: number): boolean {
  const e = world.entities.get(id);
  if (!e || !vehicleDoors[e.archetype] || !used(world, id)) return false;
  record.doorHeldAt = world.tick + alpha - 1;
  return true;
}
function used(world: SimWorld, id: number): boolean {
  if (world.doors.opened.has(vehicleDoorId(id))) return true;
  for (const e of world.entities.iterate()) if (e.passengerOf === id && !e.hidden && e.health.current > 0) return true;
  return false;
}
