import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import type { CharacterRig } from '../rig';
import type { CrowdPosePalette } from '../CrowdPosePalette';
import { clothLayer } from '../motion/apron';
import type { ClothLayer } from '../motion/roadBody';
import { ease } from '../motion/pose';

const chains = {
  torso: /^(?!root|hip|leg|shin|foot|toes)/,
  head: /^(head|eye|jaw|hair|hat|face)/,
  armL: /^(arm|foreArm|hand|weaponSocket)L/,
  armR: /^(arm|foreArm|hand|weaponSocket)R/,
  foreArmL: /^(foreArm|hand|weaponSocket)L/,
  foreArmR: /^(foreArm|hand|weaponSocket)R/,
  legL: /^(leg|shin|foot|toes)L/,
  legR: /^(leg|shin|foot|toes)R/,
  shinL: /^(shin|foot|toes)L/,
  shinR: /^(shin|foot|toes)R/,
};
export type Link = keyof typeof chains;
const links = Object.keys(chains) as Link[];
const offset = new Vector3(),
  relative = new Quaternion();
const rotation = new Quaternion(),
  euler = new Euler(),
  pivot = new Vector3(),
  m = new Matrix4(),
  delta = new Matrix4();

const up = new Vector3(0, 1, 0),
  hip = new Vector3(),
  knee = new Vector3(),
  ankle = new Vector3(),
  thigh = new Vector3(),
  shin = new Vector3(),
  line = new Vector3(),
  bend = new Vector3(),
  newHip = new Vector3(),
  newKnee = new Vector3(),
  newAnkle = new Vector3();
/** How high a treading foot leaves the road, in leg lengths. */
const treadLift = 0.24;

/** Rows a link moves, in floats; `body` is all that rides on the pelvis, `feet` the shoes. */
type Layout = { links: { joint: number; children: number[] }[]; body: number[]; legs: { leg: number; shin: number; foot: number; shoe: number[] }[] };
/** A skirt or an apron laid over the knees is set to the legs of one row: whoever moves them lays it again. */
const drapes = new WeakMap<object, ClothLayer>();
function drapeOf(clip: CrowdPosePalette['clip']): ClothLayer | undefined {
  if (!clip.drapedSkirt && !clip.lapApron && !clip.skirt) return undefined;
  let drape = drapes.get(clip);
  if (!drape && (drape = clothLayer(clip, { hangingSkirt: 'draped', lapApron: clip.lapApron }))) drapes.set(clip, drape);
  return drape;
}
const layouts = new WeakMap<readonly string[], Layout>();
function layoutOf(parts: readonly string[]): Layout {
  let layout = layouts.get(parts);
  if (!layout) {
    const pick = (test: (part: string) => boolean) => parts.flatMap((part, i) => (test(part) ? [i * 16] : []));
    layout = {
      links: links.map(name => ({ joint: parts.indexOf(name), children: pick(part => chains[name].test(part)) })),
      body: pick(part => !/^(root|(leg|shin|foot|toes)[LR])/.test(part)),
      legs: ['L', 'R'].map(side => ({
        leg: parts.indexOf('leg' + side),
        shin: parts.indexOf('shin' + side),
        foot: parts.indexOf('foot' + side),
        shoe: pick(part => part.startsWith('foot' + side) || part.startsWith('toes' + side)),
      })),
    };
    layouts.set(parts, layout);
  }
  return layout;
}
const at = (row: Float32Array, joint: number, out: Vector3) => out.fromArray(row, joint * 16 + 12);
/** Turn a joint about `from` by the shortest way from one direction to another, then bring that point to `to`. */
function swing(row: Float32Array, start: number, from: Vector3, was: Vector3, is: Vector3, to: Vector3) {
  delta.makeRotationFromQuaternion(relative.setFromUnitVectors(was.normalize(), is.normalize()));
  delta.setPosition(offset.copy(to).sub(pivot.copy(from).applyMatrix4(delta)));
  m.fromArray(row, start).premultiply(delta).toArray(row, start);
}

/** Same local-space additive rotations for the courier skeleton and the crowd's absolute joint rows. */
export class JointOffsets {
  private readonly rotations = links.map(() => new Quaternion());
  private readonly active = new Set<number>();
  /** Pelvis shift ahead, down and to the right, in leg lengths, and the foot that is free (-1 right, 1 left). */
  private readonly shift = new Vector3();
  private free = 0;
  private standing = false;
  clear() {
    this.active.clear();
    this.standing = false;
  }
  /** Move the pelvis over both feet, which stay where they are except for the free one. Crowd rows only. */
  stand(ahead: number, down: number, right: number, free: number) {
    this.shift.set(ahead, -down, right);
    this.free = free;
    this.standing = true;
  }
  private tread(row: Float32Array, { body, legs }: Layout) {
    if (legs.some(l => l.leg < 0 || l.shin < 0 || l.foot < 0)) return;
    const [{ leg, shin: calf, foot }] = legs;
    const size = at(row, leg, hip).distanceTo(at(row, calf, knee)) + knee.distanceTo(at(row, foot, ankle)),
      { x, y, z } = this.shift;
    for (const start of body) {
      row[start + 12] += x * size;
      row[start + 13] += y * size;
      row[start + 14] += z * size;
    }
    for (let i = 0; i < legs.length; i++) {
      const { leg, shin: calf, foot, shoe } = legs[i];
      at(row, leg, hip);
      at(row, calf, knee);
      at(row, foot, ankle);
      thigh.copy(knee).sub(hip);
      shin.copy(ankle).sub(knee);
      const a = thigh.length(),
        b = shin.length();
      line.copy(ankle).sub(hip).normalize();
      // The way the knee already points, or ahead.
      bend.copy(thigh).addScaledVector(line, -thigh.dot(line));
      if (bend.lengthSq() < 1e-4 * a * a) bend.set(1, 0, 0);
      newHip.copy(hip).addScaledVector(this.shift, size);
      newAnkle.copy(ankle).addScaledVector(up, treadLift * size * ease(0.3, 1, i ? -this.free : this.free));
      line.copy(newAnkle).sub(newHip);
      const reach = Math.min(line.length(), (a + b) * 0.995);
      line.normalize();
      newAnkle.copy(newHip).addScaledVector(line, reach);
      const along = (a * a - b * b + reach * reach) / (2 * reach);
      bend.addScaledVector(line, -bend.dot(line)).normalize();
      newKnee.copy(newHip).addScaledVector(line, along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
      swing(row, leg * 16, hip, thigh, line.copy(newKnee).sub(newHip), newHip);
      swing(row, calf * 16, knee, shin, line.copy(newAnkle).sub(newKnee), newKnee);
      newAnkle.sub(ankle);
      for (const start of shoe) {
        row[start + 12] += newAnkle.x;
        row[start + 13] += newAnkle.y;
        row[start + 14] += newAnkle.z;
      }
    }
  }
  add(name: Link, x: number, y: number, z: number) {
    this.rotate(name, rotation.setFromEuler(euler.set(x, y, z, 'YXZ')));
  }
  rotate(name: Link, q: Quaternion) {
    const i = links.indexOf(name);
    if (this.active.has(i)) this.rotations[i].multiply(q);
    else this.rotations[i].copy(q);
    this.active.add(i);
  }
  apply(rig: CharacterRig) {
    for (const i of this.active) rig[links[i]].quaternion.multiply(this.rotations[i]);
  }
  crowd(id: number, poses: CrowdPosePalette, frame: number, blend: [number, number]) {
    if (!this.active.size && !this.standing) return frame;
    const layout = layoutOf(poses.clip.parts);
    const result = poses.correct(id, frame, ...blend, row => {
      if (this.standing) this.tread(row, layout);
      for (const i of this.active) {
        const { joint, children } = layout.links[i];
        if (joint < 0) continue;
        m.fromArray(row, joint * 16);
        pivot.setFromMatrixPosition(m);
        rotation.setFromRotationMatrix(delta.extractRotation(m));
        delta.makeRotationFromQuaternion(relative.copy(rotation).multiply(this.rotations[i]).multiply(rotation.invert()));
        delta.setPosition(offset.copy(pivot).sub(pivot.applyMatrix4(delta)));
        for (const start of children) m.fromArray(row, start).premultiply(delta).toArray(row, start);
      }
      drapeOf(poses.clip)?.(row, 0);
    });
    blend[1] = 1;
    return result;
  }
}
