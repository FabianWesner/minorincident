import type { BufferGeometry } from 'three';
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
}

/** A coarser detail level plays the falls of the nearest one (`fitFigure`). Its surface is a little thicker or thinner in places, so
 * a lying body comes up or down until its trunk rests as high, but never so far that it is seen to jump when the level changes. */
export function settleLevel(clip: CrowdClip, geometry: BufferGeometry, near: { clip: CrowdClip; geometry: BufferGeometry }): void {
  if (!clip.binds) return;
  const trunk = new Set(['hip', 'torso', 'body'].map(part => clip.parts.indexOf(part))),
    [own, ownTrunk] = [lowestVertex(clip, geometry), lowestVertex(clip, geometry, trunk)],
    [low, lowTrunk] = [lowestVertex(near.clip, near.geometry), lowestVertex(near.clip, near.geometry, trunk)],
    stride = clip.parts.length * 16;
  for (const name of falls) {
    // Only for good: who gets up again is carried by the live contacts, which would plant a hand elsewhere for a body two centimetres
    // lower, and a body lowered in mid-fall drags its shoes over the road.
    if (!/^(die$|death-)/.test(name)) continue;
    const first = infectedClips.indexOf(name) * framesPerClip;
    let rise = Array.from({ length: framesPerClip }, (_, f) => {
      const frame = first + f,
        // What the body lies on: its trunk, or a shoulder or a hip bone where that is kept off the road.
        [goal, now] = lowTrunk(frame) < 0.03 ? [lowTrunk(frame), ownTrunk(frame)] : [low(frame), own(frame)],
        // No limb goes deeper into the road than on the nearest level, or than cloth is thick.
        floor = Math.min(low(frame), -hemSink) - own(frame),
        by = Math.max(floor, Math.min(goal, 0.004) - now),
        lying = ease(0.75, 0.95, f / (framesPerClip - 1));
      return Number.isFinite(by) ? Math.max(-levelShift, Math.min(levelShift, by)) * lying : 0;
    });
    for (let round = 0; round < 3; round++) rise = rise.map((v, f) => ((rise[f - 1] ?? v) + 2 * v + (rise[f + 1] ?? v)) / 4);
    for (const [f, by] of rise.entries())
      for (let part = 0; part < clip.parts.length; part++) if (clip.parts[part] !== 'root') clip.matrices[(first + f) * stride + part * 16 + 13] += by;
  }
}
const levelShift = 0.024;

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
  const lows = partLows(clip, geometry, joints),
    head = clip.parts.indexOf('head'),
    sink = clip.headSink ?? 0;
  return (frame: number) => lows(frame).reduce((low, y, part) => Math.min(low, part === head ? y + sink : y), Infinity);
}

/** The same per joint: Infinity for a joint that carries no surface. A call may ask for some joints only; the rest is left as it was.
 * The result is reused by the next call. */
export function partLows(clip: CrowdClip, geometry: BufferGeometry, joints?: ReadonlySet<number>) {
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
  const vertices = clip.parts.map((_, part) => [...new Set(outermost.subarray(part * probes, (part + 1) * probes))].filter(i => i >= 0)),
    all = clip.parts.map((_, part) => part);
  const count = clip.parts.length,
    lows = new Float64Array(count),
    pose = new Float32Array(count * 16),
    row = new Float32Array(16);
  return (frame: number, wanted: readonly number[] = all) => {
    premultiplyRow(clip.matrices, pose, clip.binds!, frame * count * 16, count, 0);
    for (const part of wanted) {
      lows[part] = Infinity;
      for (const i of vertices[part]) {
        const m = skinnedVertexMatrix(clip, frame * count * 16, parts as never, skin as never, i, row, pose, 1);
        lows[part] = Math.min(lows[part], m[1] * position.getX(i) + m[5] * position.getY(i) + m[9] * position.getZ(i) + m[13]);
      }
    }
    return lows;
  };
}
