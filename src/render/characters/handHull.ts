import { Matrix4, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../assets/crowd';

const probes = 24;
/** The outermost drawn points of both hands (left, right), in their own joint: x, y, z after each other. The bones say
 * nothing about a big glove or a long claw below the wrist. */
export function handHull(geometry: BufferGeometry, clip: CrowdClip): readonly Float32Array[] | undefined {
  return hulls(geometry, clip, ['handL', 'handR']);
}
function hulls(
  geometry: BufferGeometry,
  { parts: names, binds }: CrowdClip,
  joints: readonly string[],
  counts: (p: Vector3, joint: number) => boolean = () => true,
): readonly Float32Array[] | undefined {
  const { position, _parts: packed, _part_index: loose, _vein: vein } = geometry.attributes,
    parts = packed ?? loose,
    hands = joints.map(name => names.indexOf(name));
  if (!parts || !binds || hands.includes(-1)) return;
  return hands.map(hand => {
    const bind = new Matrix4().fromArray(binds, hand * 16),
      p = new Vector3(),
      reach = new Float32Array(probes).fill(-Infinity),
      hull = new Float32Array(probes * 3);
    for (let i = 0; i < position.count; i++) {
      if (parts.getX(i) !== hand || (packed ? packed.getW(i) : (vein?.getX(i) ?? 0)) >= 1024) continue;
      p.fromBufferAttribute(position, i);
      if (!counts(p, hand)) continue;
      p.applyMatrix4(bind);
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
/** The outermost points of everything a crawling body can rest on, by body part: hands, elbows, knees, shoes and the trunk. */
export function crawlHulls(geometry: BufferGeometry, clip: CrowdClip): CrowdClip['bearing'] {
  const names = ['hip', 'torso', ...['L', 'R'].flatMap(side => ['foreArm', 'hand', 'leg', 'shin', 'foot', 'toes'].map(name => name + side))].filter(name =>
    clip.parts.includes(name),
  );
  return hulls(geometry, clip, names)?.flatMap((hull, i) => (hull.some(Boolean) ? [{ part: names[i], offset: clip.parts.indexOf(names[i]) * 16, hull }] : []));
}
/** What can bear on the road: the hand, and the part of the palm and cuff that hangs on the forearm joint (`palmForeArm`, long gloves). */
export interface PalmHull {
  /** None where no drawn point hangs on the hand joint. */
  hand?: Float32Array;
  cuff?: Float32Array;
}
export function palmHulls(geometry: BufferGeometry, clip: CrowdClip): readonly PalmHull[] | undefined {
  const hands = handHull(geometry, clip),
    { parts, binds } = clip;
  if (!hands || !binds || !parts.includes('foreArmL') || !parts.includes('foreArmR')) return;
  const at = (joint: number) => new Vector3().setFromMatrixPosition(new Matrix4().fromArray(binds, joint * 16).invert());
  const joints = ['foreArmL', 'foreArmR'],
    ends = new Map(joints.map(name => [parts.indexOf(name), [at(parts.indexOf(name)), at(parts.indexOf('hand' + name.slice(-1)))]]));
  const cuffs = hulls(geometry, clip, joints, (p, joint) => {
    const [elbow, wrist] = ends.get(joint)!;
    return !!clip.palmForeArm || p.distanceTo(wrist) < p.distanceTo(elbow);
  });
  return hands.map((hand, i) => ({ hand: hand.some(Boolean) ? hand : undefined, cuff: cuffs?.[i].some(Boolean) ? cuffs[i] : undefined }));
}
/** Height of the lowest bearing point of an arm (`armsOf`) in a joint row. */
export const palmLow = ({ hand, cuff }: PalmHull, row: ArrayLike<number>, joints: readonly number[], first = 0): number =>
  Math.min(hand ? hullLow(hand, row, first + joints[2]) : Infinity, cuff ? hullLow(cuff, row, first + joints[1]) : Infinity);
/** Height of the lowest of these points under a joint matrix at `offset` of `m`. */
export function hullLow(hull: Float32Array, m: ArrayLike<number>, offset = 0): number {
  let low = Infinity;
  for (let i = 0; i < hull.length; i += 3) low = Math.min(low, m[offset + 1] * hull[i] + m[offset + 5] * hull[i + 1] + m[offset + 9] * hull[i + 2]);
  return low + m[offset + 13];
}
