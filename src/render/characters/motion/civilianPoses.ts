import { balanceGaze } from './gaze';
import { Euler, type Group, Matrix4, Quaternion, Vector3 } from 'three';
import { civilianClips, framesPerClip } from '../crowdClipNames';
import type { PreparedCivilian } from '../../npc/prepareCivilianGeometry';
import { facePalette, residentExpression, moveFeature } from '../residentFace';
import { fieldBearing, personalize } from './bearing';
import { turned } from './infected';
import { rescue } from './rescue';
import { routines } from './routines';
import { residents } from './residents';
import type { Movement } from './pose';

type Clip = PreparedCivilian['clip'];
export const civilianPoseNames = [...civilianClips, 'ally-swing', 'parcel-walk'] as const;
const motions: Record<string, Movement> = { ...residents, ...routines, ...rescue, ...turned };
const campaignAtlases = new WeakMap<Clip, Clip>();

// Poses lowered to the road must fit each outfit, even for the rigid,
// precomputed corpse meshes. Work in bind space exactly as the shader does.
function floorSamples(baked: PreparedCivilian, parts: string[], binds: Float32Array) {
  const pos = baked.geometry.getAttribute('position'),
    part = baked.geometry.getAttribute('_parts');
  const points = parts.map(() => [] as number[]);
  const inv = parts.map((_, i) => new Matrix4().fromArray(binds, 16 * i));
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    const j = part.getX(i);
    v.fromBufferAttribute(pos, i).applyMatrix4(inv[j]);
    points[j].push(v.x, v.y, v.z);
  }
  return points;
}
function settle(world: Matrix4[], points: number[][]) {
  let min = Infinity;
  for (let i = 0; i < world.length; i++) {
    const m = world[i].elements,
      p = points[i];
    for (let j = 0; j < p.length; j += 3) min = Math.min(min, p[j] * m[1] + p[j + 1] * m[5] + p[j + 2] * m[9] + m[13]);
  }
  for (const m of world) m.elements[13] += 0.006 - min;
}

/** Assemble absolute joint-world matrices in the original palette order.
 * Keep the shared clip immutable, including after a quality switch. */
export function civilianPoseAtlas(baked: PreparedCivilian, model: Group, id: string): Clip {
  const clip = baked.clip;
  const { parts, binds } = facePalette(baked, model);
  const hit = campaignAtlases.get(clip);
  if (hit) return hit;
  const frames = civilianPoseNames.length * framesPerClip;
  const matrices = new Float32Array(frames * parts.length * 16);
  const local = parts.map((name, i) => {
    const parent = parts.indexOf(model.getObjectByName(name)?.parent?.name ?? '');
    if (parent >= i) throw new Error('Parent must precede ' + name + ' in the pose palette');
    const m = new Matrix4().fromArray(binds, i * 16).invert();
    if (parent >= 0) m.premultiply(new Matrix4().fromArray(binds, parent * 16));
    const at = new Vector3(),
      q = new Quaternion(),
      size = new Vector3();
    m.decompose(at, q, size);
    return { parent, at, q, size };
  });
  const world = parts.map(() => new Matrix4());
  const points = floorSamples(baked, parts, binds);
  const scale = new Vector3();
  const rotation = new Quaternion(),
    euler = new Euler(),
    v = new Vector3();
  for (const [index, name] of civilianPoseNames.entries()) {
    const sample = motions[name];
    if (!sample) throw new Error('Missing civilian motion ' + name);
    const floor = /^(civ-grabbed|crawl|die|death-|knockdown|flung|get-up|infection-collapse|infection-rise)/.test(name);
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / (framesPerClip - 1),
        pose = sample(t);
      personalize(pose, id, name, t);
      fieldBearing(pose, id, name, t);
      balanceGaze(pose, id, name);
      const face = residentExpression(name, t);
      for (let i = 0; i < parts.length; i++) {
        const { at, q, size, parent } = local[i];
        const move = pose[parts[i]];
        v.copy(at);
        rotation.copy(q);
        if (move) {
          const [x, y, z, dx = 0, dy = 0, dz = 0] = move;
          v.x += dx;
          v.y += dy;
          v.z += dz;
          rotation.setFromEuler(euler.set(x, y, z, 'YXZ')).premultiply(q);
        }
        scale.copy(size);
        if (i >= clip.parts.length) moveFeature(parts[i], face, v, scale);
        world[i].compose(v, rotation, scale);
        if (parent >= 0) world[i].premultiply(world[parent]);
      }
      if (floor) settle(world, points);
      const offset = (index * framesPerClip + f) * parts.length;
      for (let i = 0; i < world.length; i++) world[i].toArray(matrices, (offset + i) * 16);
    }
  }
  const result = { ...clip, frames, matrices, parts, binds };
  campaignAtlases.set(clip, result);
  return result;
}
