import * as RAPIER from '@dimforge/rapier3d-compat';
import { dCos, dSin } from '../../core/deterministicMath';
import { bicycleGeometry as geometry } from '../../data/bicycleGeometry';
import { rammed } from '../interact/courierPush';
import type { SimWorld } from '../root/SimWorld';

/** The toy-scale frame box (plus 3 cm) overlaps no Rapier solid, but for what the bicycle has just thrown out of its way. */
export function frameFree(world: SimWorld, x: number, z: number, heading: number, offset = 0): boolean {
  const fx = dCos(heading),
    fz = dSin(heading),
    ground = world.systems.districts?.pavingHeight(x, z) ?? 0;
  const centre = (geometry.minX + geometry.maxX) / 2 + offset;
  const shape = new RAPIER.Cuboid((geometry.maxX - geometry.minX) / 2 + 0.03, geometry.height / 2, geometry.halfWidth + 0.03);
  return !world.physics.world!.intersectionWithShape(
    { x: x + fx * centre, y: ground + 0.01 + geometry.height / 2, z: z + fz * centre },
    { x: 0, y: dSin(-heading / 2), z: 0, w: dCos(heading / 2) },
    shape,
    RAPIER.QueryFilterFlags.EXCLUDE_SENSORS,
    undefined,
    world.physics.playerCollider!,
    undefined,
    collider => !rammed(world.systems.props?.items ?? [], collider, world.tick),
  );
}
