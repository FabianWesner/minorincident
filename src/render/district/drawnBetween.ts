import { Raycaster, Vector3, type Object3D } from 'three/webgpu';
import type { DressingEntry, LodBatch } from './DistrictBuild';

/** Head, chest and knees over the middle of her body (m). */
const heights = [0.55, 0.2, -0.35] as const;
const ray = Object.assign(new Raycaster(), { firstHitOnly: true });
const point = new Vector3();
const way = new Vector3();

/** Whether something that is drawn of this placement stands between the lens and her. The boxes the policy goes by say so
 * for everything the lens passes closely, also when it only stands beside her. */
export function drawnBetween(lens: Vector3, her: { x: number; y: number; z: number }, entry: LodBatch | DressingEntry, ref: Object3D): boolean {
  const batches = 'batch' in entry ? [entry.batch] : [entry.hero, entry.near, entry.far];
  return heights.some(height => {
    point.set(her.x, her.y + height, her.z);
    ray.set(lens, way.copy(point).sub(lens).normalize());
    ray.far = lens.distanceTo(point) - 0.2;
    return batches.some(batch => batch.occludesReference(ray, ref));
  });
}
