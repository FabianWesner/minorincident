import * as RAPIER from '@dimforge/rapier3d-compat';
import { dCos, dSin, dHypot3 } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { Car } from './types';
import type { Obstacles } from './Obstacles';

/** Shared heavy hull operations; callers supply the car selected by their policy. */
export function clearHullObstacle(car: Car, obstacle: Obstacles['items'][number]): void {
  if (!obstacle.body) return;
  const p = car.entity.transform,
    c = dCos(p.yaw),
    s = dSin(p.yaw),
    t = obstacle.body.translation();
  const dx = t.x - p.x,
    dz = t.z - p.z,
    x = dx * c - dz * s,
    localZ = dx * s + dz * c;
  const halfZ = Math.abs(s) * obstacle.halfX + Math.abs(c) * obstacle.halfZ;
  const side = Math.sign(localZ || 1),
    z = side * (car.physics.def.width / 2 + halfZ + 0.1);
  obstacle.body.setTranslation({ x: p.x + x * c + z * s, y: t.y, z: p.z - x * s + z * c }, true);
  const v = obstacle.body.linvel(),
    lateral = v.x * s + v.z * c;
  if (lateral * side < 2) obstacle.body.setLinvel({ x: v.x + s * (side * 2 - lateral), y: v.y, z: v.z + c * (side * 2 - lateral) }, true);
}

export function clearHullProps(world: SimWorld, car: Car): void {
  const body = car.physics.body,
    at = body.translation(),
    q = body.rotation();
  const shell = new RAPIER.Cuboid(car.physics.def.length / 2, 1.5, car.physics.def.width / 2);
  const center = {
    x: at.x + 0.3 * 2 * (q.x * q.y - q.w * q.z),
    y: at.y + 0.3 * (1 - 2 * (q.x * q.x + q.z * q.z)),
    z: at.z + 0.3 * 2 * (q.y * q.z + q.w * q.x),
  };
  const yaw = car.physics.transform.yaw,
    c = dCos(yaw),
    s = dSin(yaw);
  for (const item of world.systems.props!.items) {
    if (
      item.fixed ||
      item.braced ||
      !item.body.isEnabled() ||
      car.physics.hullDistance(item.pose.p[0], item.pose.p[2]) > item.radius + 0.5
    )
      continue;
    const contact = item.collider.contactShape(shell, center, q, 0);
    if (!contact || contact.distance >= -0.001) continue;
    const t = item.body.translation(),
      dx = t.x - at.x,
      dz = t.z - at.z,
      x = dx * c - dz * s,
      z = dx * s + dz * c;
    const side = Math.sign(z || 1),
      edge = side * (car.physics.def.width / 2 + dHypot3(item.half[0], item.half[1], item.half[2]) + 0.04);
    item.body.setTranslation({ x: at.x + x * c + edge * s, y: t.y, z: at.z - x * s + edge * c }, true);
    world.systems.props!.mirror(item);
  }
}
