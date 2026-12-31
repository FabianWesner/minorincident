import { Vector3 } from 'three';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { DistrictOcclusion } from '../district/DistrictOcclusion';
import type { VehicleView } from '../VehicleView';
import { freeReach } from './heroPose';

/** Farther than this, or turning more, the lens would race past everything on its way instead of leading back to her. */
const shortM = 2,
  smallTurn = 0.7;
/** Hair, a helmet or a shoulder reaches this far from the middle of somebody, metres. */
const bodyM = 0.5;
// With a hat.
const tallM = 1.8;
const feetM = 0.7;
const every = 0.1;
const way = new Vector3();
const at = new Vector3();

interface Surroundings {
  world: SimWorld;
  scenery?: Pick<DistrictOcclusion, 'occludesSegment'>;
  vehicles?: Pick<VehicleView, 'inside'>;
}
/**
 * May the lens go from the last picture of a film to the player's own camera in one movement? Only where that is a small step
 * through free air. Anywhere else the film ends with a clean cut. `turn`: between the two directions, radians.
 */
export function freeWayBack({ world, scenery, vehicles }: Surroundings, from: Vector3, to: Vector3, turn: number): boolean {
  way.copy(to).sub(from);
  const length = way.length();
  if (length > shortM || turn > smallTurn) return false;
  if (length < 1e-3) return true;
  way.divideScalar(length);
  if (freeReach(world, scenery, from, way, length) < length) return false;
  const near = [...world.entities.iterate()]
    .filter(e => !e.hidden && (e.id === 1 || e.civilian || e.infected || e.companion) && Math.hypot(e.transform.x - from.x, e.transform.z - from.z) < shortM + bodyM)
    .map(e => e.transform);
  for (let d = 0; ; d = Math.min(length, d + every)) {
    at.copy(from).addScaledVector(way, d);
    if (near.some(p => Math.hypot(p.x - at.x, p.z - at.z) < bodyM && at.y > p.y - feetM && at.y < p.y - feetM + tallM)) return false;
    if (vehicles?.inside(at)) return false;
    if (d === length) return true;
  }
}
