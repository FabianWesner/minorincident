import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../assets/crowd';
import { alphaCrowdClips, civilianClips, framesPerClip, infectedClips } from './crowdClipNames';
import { ease } from './motion/pose';
import { lyingAt } from './motion/restLimbs';
import { premultiplyRow, skinnedVertexMatrix } from './skinnedCrowd';

/** Rows in which any part of the body can carry the weight. The authored hip height only fits the donor rig: a broad
 * back, a hunch or short legs leave the same roll buried in the road or hanging above it. */
export const falls = [
  'die',
  'knockdown',
  'get-up',
  'flung',
  'death-back',
  'death-side',
  'death-crumple',
  'infection-stagger',
  'infection-collapse',
  'infection-rise',
] as const;
/** Directions probed per joint. The lowest point of a turned limb lies on its hull. */
const probes = 48;
const fitted = new WeakSet<CrowdClip>();

/** Rest every fall and recovery row on its lowest drawn vertex. Run after the pose passes and the corpse repair,
 * which fits its own final pose. The thrown body keeps its flight and only its landing is fitted. */
export function groundFalls(clip: CrowdClip, geometry: BufferGeometry): void {
  const names: readonly string[] | undefined = [infectedClips, alphaCrowdClips, civilianClips].find(
    list => list.length * framesPerClip === clip.frames,
  );
  if (!names || !clip.binds || !geometry.getAttribute('_skin') || fitted.has(clip)) return;
  fitted.add(clip);
  const lowest = lowestVertex(clip, geometry);
  // A lying body with limp limbs rests on its trunk; `settleLimpFalls` lays head and limbs down afterwards.
  const joints = new Set(['hip', 'torso'].map(part => clip.parts.indexOf(part)));
  const trunk = clip.limpFalls ? lowestVertex(clip, geometry, joints) : undefined;
  const stride = clip.parts.length * 16;
  for (const name of falls) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    for (let frame = first; frame < first + framesPerClip; frame++) {
      let low = lowest(frame);
      if (trunk) low += (trunk(frame) - low) * lyingAt(clip, frame);
      const landed = name === 'flung' ? ease(0.55, 0.9, (frame - first) / (framesPerClip - 1)) : 1;
      const shift = low < 0 ? -low : -low * landed;
      if (!Number.isFinite(shift)) continue;
      for (let part = 0; part < clip.parts.length; part++)
        if (clip.parts[part] !== 'root') clip.matrices[frame * stride + part * 16 + 13] += shift;
    }
  }
  bearOnCloth(clip, geometry, names);
  bearOnTrunk(clip, geometry, names);
}

/** A head and all that hangs on it. */
const headParts = /^(head|jaw|grove)/;
/** How far big hair flattens under a lying head, in metres. */
const hairSink = 0.022;
/** Under a big knot of hair (`trunkFalls`) the head would prop the whole body off the road. The body lies down instead, and the
 * neck gives way: the head rolls to one side and up until its hair rests. */
export function bearOnTrunk(clip: CrowdClip, geometry: BufferGeometry, names: readonly string[]): void {
  if (!clip.trunkFalls || !clip.binds) return;
  const heads = clip.parts.flatMap((name, i) => (headParts.test(name) ? [i] : [])),
    head = clip.parts.indexOf('head'),
    torso = clip.parts.indexOf('torso'),
    body = lowestVertex(clip, geometry, new Set(clip.parts.flatMap((_, i) => (heads.includes(i) || i === clip.looseCloth ? [] : [i])))),
    hair = lowestVertex(clip, geometry, new Set(heads)),
    stride = clip.parts.length * 16,
    m = new Matrix4(),
    turn = new Matrix4(),
    q = new Quaternion(),
    pivot = new Vector3(),
    axis = new Vector3();
  for (const name of falls) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    for (let frame = first; frame < first + framesPerClip; frame++) {
      const base = frame * stride,
        drop = Math.max(0, body(frame)) * lyingAt(clip, frame);
      if (drop < 0.004) continue;
      for (let part = 0; part < clip.parts.length; part++) if (clip.parts[part] !== 'root') clip.matrices[base + part * 16 + 13] -= drop;
      pivot.fromArray(clip.matrices, base + head * 16 + 12);
      const swing = (angle: number) => {
        const held = heads.map(part => m.fromArray(clip.matrices, base + part * 16).clone());
        turn.makeRotationFromQuaternion(q.setFromAxisAngle(axis, angle)).setPosition(pivot.clone().sub(pivot.clone().applyQuaternion(q)));
        const set = (matrix?: Matrix4) =>
          heads.forEach((part, i) => {
            m.copy(held[i]);
            if (matrix) m.premultiply(matrix);
            m.toArray(clip.matrices as number[], base + part * 16);
          });
        set(turn);
        return () => set();
      };
      // On her back the knot goes beside her: the more it props her up, the further she turns her face away.
      const chest = new Matrix4().fromArray(clip.matrices, base + torso * 16).multiply(new Matrix4().fromArray(clip.binds, torso * 16)).elements,
        supine = ease(0.3, 0.8, chest[1]);
      axis.set(chest[4], chest[5], chest[6]).normalize();
      swing(0.75 * supine * ease(0, 0.2, drop));
      axis.fromArray(clip.matrices, base + head * 16 + 4);
      axis.set(-axis.z, 0, axis.x);
      if (axis.lengthSq() < 1e-6) continue;
      axis.normalize();
      const sink = -hairSink * ease(0, 0.12, drop);
      if (hair(frame) >= sink) continue;
      let a = 0,
        b = 1;
      for (let i = 0; i < 8; i++) {
        const middle = (a + b) / 2,
          back = swing(middle);
        if (hair(frame) < sink) a = middle;
        else b = middle;
        back();
      }
      swing(b);
    }
  }
}

/** How far the hem of a loose skirt may lie in the road. */
const hemSink = 0.022;
/** A body lies on the road and its loose skirt flattens under it. Where the hem would go deeper than cloth is thick, the falling body
 * comes down on it a little later instead. */
export function bearOnCloth(clip: CrowdClip, geometry: BufferGeometry, names: readonly string[]): void {
  if (clip.looseCloth === undefined || !clip.binds) return;
  const low = lowestVertex(clip, geometry, new Set([clip.looseCloth])),
    stride = clip.parts.length * 16;
  for (const name of falls) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    let rise = Array.from({ length: framesPerClip }, (_, f) => Math.max(0, -low(first + f) - hemSink));
    for (let round = 0; round < 4; round++) rise = rise.map((v, f) => Math.max(v, ((rise[f - 1] ?? v) + 2 * v + (rise[f + 1] ?? v)) / 4));
    for (let f = 0; f < framesPerClip; f++)
      for (let part = 0; part < clip.parts.length; part++)
        if (clip.parts[part] !== 'root') clip.matrices[(first + f) * stride + part * 16 + 13] += rise[f];
  }
}

/** Height of the lowest body vertex in one atlas frame, of the whole body or of some joints. Eye discs and hidden joint
 * caps do not count. */
export function lowestVertex(clip: CrowdClip, geometry: BufferGeometry, joints?: ReadonlySet<number>) {
  const { position, _skin: skin } = geometry.attributes,
    packed = geometry.getAttribute('_parts'),
    parts = packed ?? geometry.getAttribute('_part_index'),
    emissive = geometry.getAttribute('_emissive'),
    vein = geometry.getAttribute('_vein');
  // Keep the outermost vertices of each joint in evenly spread directions.
  const directions = Array.from({ length: probes }, (_, i) => {
    const y = 1 - (2 * i + 1) / probes,
      r = Math.sqrt(1 - y * y),
      turn = i * Math.PI * (3 - Math.sqrt(5));
    return [r * Math.cos(turn), y, r * Math.sin(turn)];
  });
  const reach = new Float32Array(clip.parts.length * probes).fill(-Infinity),
    outermost = new Int32Array(reach.length).fill(-1);
  for (let i = 0; i < position.count; i++) {
    const eye = packed ? packed.getZ(i) : (emissive?.getX(i) ?? 0),
      cap = packed ? packed.getW(i) : (vein?.getX(i) ?? 0);
    if (eye > 1.5 || cap >= 1024 || (joints ? !joints.has(parts.getX(i)) : parts.getX(i) === clip.looseCloth)) continue;
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i),
      slot = parts.getX(i) * probes;
    for (let k = 0; k < probes; k++) {
      const [a, b, c] = directions[k],
        d = a * x + b * y + c * z;
      if (d <= reach[slot + k]) continue;
      reach[slot + k] = d;
      outermost[slot + k] = i;
    }
  }
  const vertices = [...new Set(outermost)].filter(i => i >= 0);
  const head = clip.parts.indexOf('head'),
    sink = clip.headSink ?? 0;
  const count = clip.parts.length,
    pose = new Float32Array(count * 16),
    row = new Float32Array(16);
  return (frame: number) => {
    premultiplyRow(clip.matrices, pose, clip.binds!, frame * count * 16, count, 0);
    let low = Infinity;
    for (const i of vertices) {
      const m = skinnedVertexMatrix(clip, frame * count * 16, parts as never, skin as never, i, row, pose, 1);
      const y = m[1] * position.getX(i) + m[5] * position.getY(i) + m[9] * position.getZ(i) + m[13];
      low = Math.min(low, parts.getX(i) === head ? y + sink : y);
    }
    return low;
  };
}
