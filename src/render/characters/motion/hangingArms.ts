import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { framesPerClip } from '../crowdClipNames';
import { ease } from './pose';

/**
 * The figures were modelled with their arms spread, and the shared rows turn the joints from there: whoever stood or walked kept
 * half of that T-pose. Here each arm sinks to the side as far as the figure's own clothes let it. Both limits are measured on the
 * drawn surface; the correction is a function of the pose alone and fades out as an arm is raised or folded over the body, so
 * every clip that starts or ends with hanging arms keeps meeting `idle`. Lengths in metres, angles in radians.
 */
export interface ArmHang {
  /** Clips the limits are measured in: standing with loose arms, and a stride. */
  readonly rest: readonly string[];
  readonly gait: string;
  /** Least angle of the drawn upper arm from the body, on the left and on the right. */
  readonly least: readonly [number, number];
  /** How much of the spread between the limit and the old stance stays as movement. */
  readonly play: number;
  /** Forearms that stand out sideways or up come down as well: a claw hangs. Without it they keep what they hold. */
  readonly claws?: boolean;
}
export const relaxed: ArmHang = { rest: ['idle'], gait: 'npc-walk', least: [0.12, 0.17], play: 0.12 };
export const tense: ArmHang = { rest: ['idle', 'infected-idle'], gait: 'shamble', least: [0.28, 0.42], play: 0.3, claws: true };

/** Attacks, holds and rows on the ground or on a seat place their hands themselves. */
const ownHands = /^(crawl|swing|windup|shoot|zebra-|dog-|npc-sit$|npc-sit@|npc-carry|parcel-walk|ff-pry|civ-grabbed)/;
/** How much of a clip hangs over its time: it leaves the stance or comes back to it, and in between its hands are its own. */
const shareOf = (name: string): ((t: number) => number) => {
  if (name === 'npc-sit-down') return t => ease(0.6, 0, t);
  if (name === 'npc-stand-up') return t => ease(0.4, 1, t);
  if (/^(die|death-|knockdown|flung|infection-collapse)/.test(name)) return t => ease(0.4, 0, t);
  if (/^(get-up|infection-rise)/.test(name)) return t => ease(0.6, 1, t);
  if (name === 'alpha-charge') return t => ease(0.2, 0, t);
  if (name.startsWith('alpha-')) return t => Math.max(ease(0.2, 0, t), ease(0.8, 1, t));
  return () => 1;
};
const gaits = /walk|run|flee|shamble|frail|lurch|sprint/;
/** Past this an arm is raised and stays where the clip has it. */
const raised = 1.95;
/** How deep the sleeve may press into the coat, and the hand; a stride may brush a little deeper, and what touched before a little more. */
const press = { sleeve: 0.035, cuff: 0.05, hand: 0.045, stride: 0.01, more: 0.008 };
type Part = 'sleeve' | 'cuff' | 'hand';
const step = 0.035;

const m = new Matrix4(),
  turnedBy = new Matrix4(),
  p = new Vector3(),
  q = new Vector3(),
  r = new Vector3(),
  chest = new Quaternion(),
  still = new Quaternion(),
  roll = new Quaternion(),
  lifted = new Quaternion(),
  heading = new Vector3(1, 0, 0),
  /** Turning about it brings a hanging arm forward. */
  forward = new Vector3(0, 0, 1);

interface Arm {
  /** -1 left, 1 right. */
  readonly k: number;
  /** Row offsets of upper arm, forearm, hand and what the hand carries. */
  readonly joints: readonly number[];
}
interface Limit {
  /** Resting angle of the upper arm before and after. */
  readonly from: number;
  readonly to: number;
  /** How far the resting forearm turns outwards and how far it comes forward, past the hip. */
  readonly fore: number;
  readonly lift: number;
  /** The angle it rested at. */
  readonly resting: number;
}

export function hangArms(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, names: readonly string[], hang: ArmHang): void {
  if (!clip.binds || !['armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR', 'torso'].every(name => clip.parts.includes(name))) return;
  const size = clip.parts.length * 16,
    torso = clip.parts.indexOf('torso') * 16,
    unbind = new Quaternion().setFromRotationMatrix(m.extractRotation(turnedBy.fromArray(clip.binds, torso)));
  const facing = (base: number) => chest.setFromRotationMatrix(m.extractRotation(turnedBy.fromArray(matrices, base + torso))).multiply(unbind);
  for (const [i, side] of ['L', 'R'].entries()) {
    const arm: Arm = {
      k: i ? 1 : -1,
      joints: ['arm', 'foreArm', 'hand', 'weaponSocket'].map(name => clip.parts.indexOf(name + side) * 16).filter(at => at >= 0),
    };
    const drawn = surface(clip, geometry, arm),
      within = (clips: readonly string[], room: number) => measure(clip, matrices, drawn, clips.map(name => names.indexOf(name)), arm, hang, facing, room),
      // Swinging past the hip the hand needs another way than beside a still one.
      still = within(hang.rest, 0),
      stride = within([hang.gait], press.stride);
    for (const [c, name] of names.entries()) {
      const limit = gaits.test(name) ? stride : still;
      if (!limit || ownHands.test(name) || (c + 1) * framesPerClip > clip.frames) continue;
      const share = shareOf(name);
      for (let f = 0; f < framesPerClip; f++) {
        const base = (c * framesPerClip + f) * size;
        facing(base);
        const upright = share(f / (framesPerClip - 1)) * ease(0.1, 0.5, r.set(0, 1, 0).applyQuaternion(chest).y);
        if (upright) lower(matrices, base, arm, limit, hang, upright);
      }
    }
  }
}

/** Direction from one joint to the next in the frame of the chest (`chest`). */
const bone = (matrices: ArrayLike<number>, from: number, to: number, out: Vector3) =>
  out
    .set(matrices[to + 12] - matrices[from + 12], matrices[to + 13] - matrices[from + 13], matrices[to + 14] - matrices[from + 14])
    .normalize()
    .applyQuaternion(still.copy(chest).invert());
/** Angle away from the body, seen from the front: 0 hangs, a quarter turn points sideways. */
const spread = (v: Vector3, k: number) => Math.atan2(k * v.z, -v.y);
/** A bone that points at the viewer has no such angle. */
const seen = (v: Vector3) => ease(0.08, 0.4, Math.hypot(v.y, v.z));

function lower(matrices: Float32Array, base: number, arm: Arm, limit: Limit, hang: ArmHang, share: number): void {
  const [upper, fore, hand] = arm.joints;
  const u = bone(matrices, base + upper, base + fore, p),
    now = spread(u, arm.k);
  const v = bone(matrices, base + fore, base + hand, q);
  // A forearm laid across the body holds something there: a hurt arm, a cup, the other hand.
  const busy = Math.max(ease(0.25, 0.55, -arm.k * v.z), hang.claws ? 0 : ease(-0.6, 0.35, v.y));
  const free = share * (1 - busy) * seen(u),
    sunk = free * (settled(now, limit, hang.play, hang.claws ? limit.from + 2.2 : undefined) - now);
  let bend = 0,
    lift = 0,
    ahead = -1;
  if (hang.claws) {
    const low = spread(v, arm.k),
      now = low < -Math.PI / 2 ? low + 2 * Math.PI : low,
      claw = { from: limit.resting, to: limit.resting + limit.fore };
    bend = free * seen(v) * (settled(now, claw, hang.play, claw.from + 2.2) - now);
    // A lowered claw does not trail behind its elbow.
    ahead = 1.5 * free * ease(0, 0.4, -bend) - 1;
  } else {
    const hung = now < limit.from ? free * (1 - hang.play) * turned(now, limit.from, limit.to) : sunk / (limit.to - limit.from);
    bend = limit.fore * hung;
    lift = limit.lift * hung;
  }
  turn(matrices, base, arm, sunk, bend, lift, ahead);
}

/** The new angle of an arm at `now`: it follows evenly from hanging at the limit to raised, where nothing changes. */
function settled(now: number, { from, to }: Pick<Limit, 'from' | 'to'>, play: number, end?: number): number {
  const top = end ?? Math.max(raised, from + 1.1);
  if (now <= to || now >= top || from <= to) return now;
  // A wide gap leaves no wider movement.
  const kept = to + Math.min((from - to) * play, 0.24);
  return now < from ? to + ((now - to) * (kept - to)) / (from - to) : kept + ((now - from) * (top - kept)) / (top - from);
}

/** Share of the forearm's turn: all of it at rest, and evenly less in an arm that hangs closer already. */
const turned = (now: number, from: number, to: number) => Math.max(0, Math.min(1, (now - to + 0.3) / (from - to + 0.3)));

/** Turn the upper arm by `sunk` and what hangs on it by `bend`, both outwards as seen from the front of the chest, and that by
 * `lift` forward. The shortest way there: a bone that points forward does not roll. */
function turn(matrices: Float32Array, base: number, { k, joints }: Arm, sunk: number, bend: number, lift = 0, ahead = -1): void {
  const [upper, fore, hand] = joints;
  still.copy(chest).invert();
  const at = (joint: number) => new Vector3().fromArray(matrices, base + joint + 12);
  const shoulder = at(upper),
    elbow = at(fore),
    wrist = at(hand);
  const about = (from: Vector3, to: Vector3, out: number, up: number, least: number) => {
    lifted.setFromAxisAngle(forward, up);
    const way = to.clone().sub(from).normalize().applyQuaternion(still).applyQuaternion(lifted);
    r.copy(way).applyAxisAngle(heading, -k * out);
    r.x = Math.max(r.x, least);
    roll.setFromUnitVectors(way, r.normalize());
    turnedBy.makeRotationFromQuaternion(roll.multiply(lifted).premultiply(chest).multiply(still));
  };
  about(shoulder, elbow, sunk, 0.35 * lift, -1);
  const moved = elbow.clone().sub(shoulder).applyMatrix4(turnedBy).add(shoulder);
  m.fromArray(matrices, base + upper).setPosition(0, 0, 0).premultiply(turnedBy).setPosition(shoulder).toArray(matrices, base + upper);
  about(elbow, wrist, bend, lift, ahead);
  for (const joint of joints.slice(1)) {
    m.fromArray(matrices, base + joint);
    r.setFromMatrixPosition(m).sub(elbow).applyMatrix4(turnedBy).add(moved);
    m.setPosition(0, 0, 0).premultiply(turnedBy).setPosition(r).toArray(matrices, base + joint);
  }
}

/** Points of one body part in its own joint. */
type Points = { readonly at: number; readonly xyz: number[] };
/** The drawn surface, split into this arm and the trunk with legs and cloth. Vertices of the armhole belong to neither. */
function surface(clip: CrowdClip, geometry: BufferGeometry, { joints }: Arm) {
  const { position, _skin: skin, _parts: packed, _part_index: loose, _vein: vein } = geometry.attributes,
    parts = packed ?? loose,
    binds = clip.parts.map((_, i) => new Matrix4().fromArray(clip.binds!, i * 16)),
    split: Points[] = clip.parts.map((_, i) => ({ at: i * 16, xyz: [] })),
    limb = new Set(joints.map(at => at / 16));
  const other = clip.parts.map(name => /^(arm|foreArm|hand|weaponSocket|head|jaw|neck|lid|brow|grove|eye)/.test(name));
  for (let i = 0; i < position.count; i++) {
    if ((packed ? packed.getW(i) : (vein?.getX(i) ?? 0)) >= 1024) continue;
    const part = parts.getX(i),
      own = limb.has(part);
    if (!own && other[part]) continue;
    let mine = own ? 1 : 0;
    if (skin) {
      const code = skin.getX(i),
        weights = [skin.getY(i), skin.getZ(i), skin.getW(i) % 1];
      mine = own ? 1 - weights[0] - weights[1] - weights[2] : 0;
      for (const [n, joint] of [code % 32, Math.floor(code / 32) % 32, Math.floor(code / 1024)].entries()) if (limb.has(joint)) mine += weights[n];
    }
    if (own ? mine < 0.7 : mine > 0.08) continue;
    p.fromBufferAttribute(position, i).applyMatrix4(binds[part]);
    split[part].xyz.push(p.x, p.y, p.z);
  }
  return {
    arm: joints.map(at => split[at / 16]),
    trunk: split.filter(({ at, xyz }) => !limb.has(at / 16) && xyz.length),
  };
}

/** Lower the arm step by step until the sleeve or the hand meets the clothes, in every sampled moment of these clips. */
function measure(clip: CrowdClip, matrices: Float32Array, drawn: ReturnType<typeof surface>, clips: readonly number[], arm: Arm, hang: ArmHang, facing: (base: number) => void, brush: number): Limit | undefined {
  const stride = clip.parts.length * 16,
    rows = clips.flatMap(c => (c < 0 || (c + 1) * framesPerClip > clip.frames ? [] : [0, 5, 10, 15, 20].map(f => (c * framesPerClip + f) * stride)));
  if (!rows.length) return;
  const [upper, fore, hand] = arm.joints;
  const mean = (a: number, b: number) =>
    spread(
      rows.reduce((sum, base) => (facing(base), sum.add(bone(matrices, base + a, base + b, p))), new Vector3()),
      arm.k,
    );
  const from = mean(upper, fore),
    hanging = mean(fore, hand);
  // The resting hand holds something: this arm stays as it is.
  if (from > (hang.claws ? 2.4 : raised - 0.2) || (!hang.claws && hanging < -0.35)) return;
  const parts = { sleeve: [thin(below(drawn.arm[0], 0.75))], cuff: [thin(drawn.arm[1])], hand: drawn.arm.slice(2).map(thin) };
  const moments = rows.map(base => {
    facing(base);
    const side = outline(matrices, base, drawn.trunk, arm),
      row = matrices.slice(base, base + stride),
      room = (part: Part) => Math.max(press[part] + brush, depth(row, parts[part], side, arm.k) + press.more);
    return { chest: chest.clone(), side, row, room: { sleeve: room('sleeve'), cuff: room('cuff'), hand: room('hand') } };
  });
  // The drawn sleeve seldom runs along its bone.
  const lean = Math.max(-0.3, Math.min(0.3, drawnLean(matrices, rows[0], drawn.arm[0], arm, from))),
    least = hang.least[arm.k < 0 ? 0 : 1] - lean;
  const clear = (sunk: number, bend: number, lift: number, ...wanted: Part[]) =>
    moments.every(({ row, room, chest: facing, side }) => {
      const posed = row.slice();
      chest.copy(facing);
      const now = spread(bone(posed, upper, fore, p), arm.k),
        hung = turned(now, from, from + sunk);
      turn(posed, 0, arm, sunk * Math.max(0, Math.min(1, (now - from - sunk) / -sunk)), bend * hung, lift * hung);
      return wanted.every(part => depth(posed, parts[part], side, arm.k) < room[part]);
    });
  let best: Limit | undefined,
    cost = Infinity;
  for (let to = Math.max(least, 0.02); to < from; to += step) {
    if (to >= cost) break;
    if (!clear(to - from, 0, 0, 'sleeve')) continue;
    if (hang.claws) {
      let out = hang.least[arm.k < 0 ? 0 : 1];
      while (out < hanging && !clear(to - from, out - hanging, 0, 'cuff', 'hand')) out += step;
      return { from, to, fore: Math.min(out - hanging, 0), lift: 0, resting: hanging };
    }
    for (let lift = 0; lift < (brush ? 0.4 : 0.7); lift += 0.12)
      // An elbow does not bend outwards: the forearm hardly stands off.
      for (let angle = -0.12; angle <= Math.max(0.21, hanging); angle += 0.04) {
        const price = to + 0.8 * Math.max(0, angle - 0.04) + 0.3 * lift;
        if (price >= cost || !clear(to - from, angle - hanging, lift, 'cuff', 'hand')) continue;
        cost = price;
        best = { from, to, fore: angle - hanging, lift, resting: hanging };
      }
  }
  return best;
}

/** Enough points to find where a limb touches. */
function thin({ at, xyz }: Points): Points {
  const every = Math.ceil(xyz.length / 3 / 160);
  return { at, xyz: every > 1 ? xyz.filter((_, i) => Math.floor(i / 3) % every === 0) : xyz };
}
/** The outer part of a limb, past this share of its length: at the armhole every lowered sleeve folds into the coat. */
function below({ at, xyz }: Points, share: number): Points {
  let far = 0;
  const reach = (i: number) => Math.hypot(xyz[i], xyz[i + 1], xyz[i + 2]);
  for (let i = 0; i < xyz.length; i += 3) far = Math.max(far, reach(i));
  return { at, xyz: xyz.filter((_, i) => reach(i - (i % 3)) > share * far) };
}

/** How much further the drawn upper arm stands off than its bone. */
function drawnLean(matrices: Float32Array, base: number, { at, xyz }: Points, { k }: Arm, from: number): number {
  m.fromArray(matrices, base + at);
  const points: Vector3[] = [];
  for (let i = 0; i < xyz.length; i += 3) points.push(new Vector3(xyz[i], xyz[i + 1], xyz[i + 2]).applyMatrix4(m));
  if (points.length < 8) return 0;
  points.sort((a, b) => b.y - k * b.z - (a.y - k * a.z));
  const third = Math.ceil(points.length / 4),
    middle = (list: Vector3[]) => list.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(list.length);
  return spread(middle(points.slice(-third)).sub(middle(points.slice(0, third))), k) - from;
}

const cell = 0.025,
  cells = 128;
const slot = (x: number, y: number) => {
  const i = Math.round(x / cell) + cells / 2,
    j = Math.round(y / cell);
  return i < 0 || j < 0 || i >= cells || j >= cells ? -1 : j * cells + i;
};
/** How far the trunk reaches to this side, over a grid seen from the side. Beside the upper arm nothing of it reaches past the
 * shoulder joint: what is drawn there belongs to the sleeve. */
function outline(matrices: Float32Array, base: number, trunk: readonly Points[], { k, joints }: Arm): Float32Array {
  const [shoulder, elbow] = joints.map(at => r.fromArray(matrices, base + at + 12).clone()),
    armhole = shoulder.y - 0.9 * shoulder.distanceTo(elbow);
  const reach = new Float32Array(cells * cells).fill(-Infinity);
  for (const { at, xyz } of trunk) {
    m.fromArray(matrices, base + at);
    for (let i = 0; i < xyz.length; i += 3) {
      p.set(xyz[i], xyz[i + 1], xyz[i + 2]).applyMatrix4(m);
      const s = slot(p.x, p.y);
      if (s >= 0) reach[s] = Math.max(reach[s], p.y > armhole ? Math.min(k * p.z, k * shoulder.z - 0.01) : k * p.z);
    }
  }
  const filled = reach.slice();
  for (let s = cells; s < reach.length - cells; s++)
    if (reach[s] === -Infinity) filled[s] = Math.max(reach[s - 1], reach[s + 1], reach[s - cells], reach[s + cells]);
  return filled;
}
/** Deepest point of these parts inside the trunk. */
function depth(row: Float32Array, limb: readonly Points[], side: Float32Array, k: number): number {
  let deepest = -Infinity;
  for (const { at, xyz } of limb) {
    m.fromArray(row, at);
    for (let i = 0; i < xyz.length; i += 3) {
      p.set(xyz[i], xyz[i + 1], xyz[i + 2]).applyMatrix4(m);
      const s = slot(p.x, p.y);
      if (s >= 0 && k * p.z > 0) deepest = Math.max(deepest, side[s] - k * p.z);
    }
  }
  return deepest;
}
