import { Matrix4, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../assets/crowd';

const probes = 24;
/** The outermost drawn points of both hands (left, right), in their own joint: x, y, z after each other. The bones say
 * nothing about a big glove or a long claw below the wrist. */
export function handHull(geometry: BufferGeometry, { parts: names, binds }: CrowdClip): readonly Float32Array[] | undefined {
  const { position, _parts: packed, _part_index: loose, _vein: vein } = geometry.attributes,
    parts = packed ?? loose,
    hands = ['handL', 'handR'].map(name => names.indexOf(name));
  if (!parts || !binds || hands.includes(-1)) return;
  return hands.map(hand => {
    const bind = new Matrix4().fromArray(binds, hand * 16),
      p = new Vector3(),
      reach = new Float32Array(probes).fill(-Infinity),
      hull = new Float32Array(probes * 3);
    for (let i = 0; i < position.count; i++) {
      if (parts.getX(i) !== hand || (packed ? packed.getW(i) : (vein?.getX(i) ?? 0)) >= 1024) continue;
      p.fromBufferAttribute(position, i).applyMatrix4(bind);
      for (let k = 0; k < probes; k++) {
        const y = 1 - (2 * k + 1) / probes,
          r = Math.sqrt(1 - y * y),
          turn = k * Math.PI * (3 - Math.sqrt(5)),
          d = p.x * r * Math.cos(turn) + p.y * y + p.z * r * Math.sin(turn);
        if (d <= reach[k]) continue;
        reach[k] = d;
        p.toArray(hull, k * 3);
      }
    }
    return hull;
  });
}
/** Height of the lowest of these points under a joint matrix at `offset` of `m`. */
export function hullLow(hull: Float32Array, m: ArrayLike<number>, offset = 0): number {
  let low = Infinity;
  for (let i = 0; i < hull.length; i += 3) low = Math.min(low, m[offset + 1] * hull[i] + m[offset + 5] * hull[i + 1] + m[offset + 9] * hull[i + 2]);
  return low + m[offset + 13];
}
