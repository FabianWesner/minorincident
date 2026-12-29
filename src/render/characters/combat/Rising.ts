import { Matrix4, Quaternion, Vector3 } from 'three';
import type { EntitySnapshot } from '../../../sim/world/types';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import { ease } from '../motion/pose';

const a = new Matrix4(),
  b = new Matrix4(),
  point = new Vector3(),
  end = new Vector3();
const q = new Quaternion(),
  target = new Quaternion(),
  scale = new Vector3(),
  size = new Vector3();

function blendMatrix(from: Matrix4, to: Matrix4, weight: number) {
  from.decompose(point, q, scale);
  to.decompose(end, target, size);
  return to.compose(point.lerp(end, weight), q.slerp(target, weight), scale.lerp(size, weight));
}

/** The animation mixer knows the previous clip but not the corpse layout's rotation
 * or final corrected row. Carry both through the first half of the get-up. */
export class Rising {
  private readonly rest = new Map<number, { row: Float32Array; transform: Matrix4; parts: string[] }>();
  clear() {
    this.rest.clear();
  }
  blend(e: EntitySnapshot, tick: number, poses: CrowdPosePalette, frame: number, blend: [number, number], transform: Matrix4) {
    const saved = this.rest.get(e.id);
    if (e.infected?.state === 'dead' && e.infected.recoverAt >= 0) {
      if (!saved && this.rest.size >= 128) this.rest.delete(this.rest.keys().next().value!);
      const record =
        saved?.parts === poses.clip.parts
          ? saved
          : { row: new Float32Array(poses.clip.parts.length * 16), transform: new Matrix4(), parts: poses.clip.parts };
      poses.pose(frame, ...blend, record.row);
      record.transform.copy(transform);
      this.rest.set(e.id, record);
    } else if (saved) {
      const r = e.combat?.reaction;
      if (
        !r?.heavy ||
        tick >= r.until ||
        saved.row.length !== poses.clip.parts.length * 16 ||
        (saved.parts !== poses.clip.parts && saved.parts.some((name, i) => name !== poses.clip.parts[i]))
      ) {
        this.rest.delete(e.id);
        return frame;
      }
      const start = Math.min(r.until - 1, r.started + 42);
      const weight = ease(start, start + (r.until - start) * 0.53, tick);
      if (weight === 1) {
        this.rest.delete(e.id);
        return frame;
      }
      // Recovery may have reserved a different clear footprint from the cosmetic corpse layout.
      // Blend the pose and rotation there without dragging planted feet across the street.
      saved.transform.elements[12] = transform.elements[12];
      saved.transform.elements[14] = transform.elements[14];
      blendMatrix(saved.transform, transform, weight);
      frame = poses.correct(e.id, frame, ...blend, row => {
        for (let i = 0; i < row.length; i += 16) blendMatrix(a.fromArray(saved.row, i), b.fromArray(row, i), weight).toArray(row, i);
      });
      blend[1] = 1;
    }
    return frame;
  }
}
