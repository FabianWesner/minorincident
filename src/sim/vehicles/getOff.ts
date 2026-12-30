import { dAtan2, dHypot } from '../../core/deterministicMath';
import { ticks } from '../../core/maths';
import { vehicleDoorId, vehicleDoors } from '../../data/vehicleDoors';
import { sendOut } from '../npc/walkOut';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import { along } from './climbIn';

/** Somebody gets off a parked vehicle through its door, as the one of this `rank` (the first right away when the door is open). */
export function getOff(world: SimWorld, vehicle: EntitySnapshot, e: EntitySnapshot, rank: number): void {
  const { way } = vehicleDoors[vehicle.archetype],
    [inside, high, foot, ground] = [way[way.length - 1], way[way.length - 2], way[1], way[0]].map(p => along(vehicle.transform, p)),
    d = dHypot(ground.x - inside.x, ground.z - inside.z),
    nx = (ground.x - inside.x) / d,
    nz = (ground.z - inside.z) / d;
  // The plane of the door is where the steps begin, half a metre before their foot.
  const door = { x: foot.x - nx * 0.5, z: foot.z - nz * 0.5, nx, nz };
  world.doors.open(vehicleDoorId(vehicle.id), door);
  Object.assign(e.transform, { x: inside.x, z: inside.z, yaw: -dAtan2(nz, nx) });
  // They leave to both sides, so the next one finds the foot of the step free.
  const side = rank % 2 ? 1 : -1;
  sendOut(
    world,
    e,
    { ...door, half: 0.42, depth: 0.9, inside: 1.4 },
    {
      at: world.tick + ticks(0.5 + rank * 0.5),
      path: [ground, { x: ground.x + nx * 1.4 - nz * side * 0.8, z: ground.z + nz * 1.4 + nx * side * 0.8 }],
      speed: 2.2,
      floor: high.up,
      steps: 1,
    },
  );
  // Until his turn he sits inside; on the step he is still the vehicle's, whose hull does not count for him.
  e.passengerOf = vehicle.id;
  e.hidden = rank > 0;
}
