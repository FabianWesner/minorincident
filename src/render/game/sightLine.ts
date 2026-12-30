import { Vector3, type Camera } from 'three';
import type { SceneryRay } from '../../sim/combat/SceneryHits';
import { actionTraits } from '../../data/actions/catalog';

type Direction = { x: number; z: number };

/** The opening round follows the displayed cross. Further rounds in the burst
 * keep their simulated yaw. All take their pitch from the displayed camera. */
export class SightLine {
  private last = -Infinity;
  private weapon = '';
  private readonly paths: { aim: { origin: Vector3; direction: Vector3 }; action: string; from: Direction; yaw: Direction; tick: number }[] = [];

  /** A flying round reports one wall segment each tick. Follow the line it
   * left on even when the camera or the player has since moved. */
  segment(ray: SceneryRay, tick: number) {
    for (let i = this.paths.length - 1; i >= 0; i--) {
      const { action, from, yaw, aim, tick: fired } = this.paths[i];
      if (action !== ray.action || fired > tick || tick - fired > 60) continue;
      const dx = ray.origin.x - from.x, dz = ray.origin.z - from.z;
      const along = dx * yaw.x + dz * yaw.z;
      if (along < -0.01 || Math.abs(dx * yaw.z - dz * yaw.x) > 0.01) continue;
      if (Math.hypot(yaw.x - ray.direction.x, yaw.z - ray.direction.z) > 0.001) continue;
      const speed = actionTraits(action)?.projectile?.speed;
      if (speed && Math.abs(along - (tick - fired - 1) * speed / 60) > speed / 15) continue;
      return { origin: aim.origin.clone().addScaledVector(aim.direction, along), direction: aim.direction.clone() };
    }
  }

  shot(camera: Camera | undefined, action: string, tick: number, direction: Direction, from?: Direction) {
    if (!camera) return;
    const def = actionTraits(action);
    if (!def || def.category !== 'ranged' || def.rocket || def.splash || def.stream || (def.pellets ?? 1) > 1) return;
    const forward = camera.getWorldDirection(new Vector3());
    const flat = Math.hypot(forward.x, forward.z);
    if (flat < 0.001) return;
    forward.divideScalar(flat);
    if (tick >= this.last && tick - this.last <= 15 && this.weapon === action) {
      forward.x = direction.x;
      forward.z = direction.z;
    }
    this.last = tick;
    this.weapon = action;
    const aim = { origin: camera.position.clone(), direction: forward };
    if (from) {
      this.paths.push({ aim, action, tick, from: { x: from.x, z: from.z }, yaw: { x: direction.x, z: direction.z } });
      if (this.paths.length > 32) this.paths.shift();
    }
    return aim;
  }
}

/** Connect the drawn barrel to the end of the sight ray, including at close range. */
export function converge(muzzle: { x: number; y: number; z: number }, origin: Vector3, ray: Vector3, range: number) {
  const offset = origin.clone().addScaledVector(ray, range).sub(muzzle);
  const distance = Math.hypot(offset.x, offset.z);
  if (distance < 0.001 || offset.x * ray.x + offset.z * ray.z <= 0) return;
  return { direction: offset.divideScalar(distance), distance };
}
