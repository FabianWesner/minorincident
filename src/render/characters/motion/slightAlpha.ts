import { Euler, MathUtils, Matrix4, Object3D, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { AssetViewTraits } from '../../../assets/viewTraits';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';
import { lowestVertex } from '../fallGround';
import { LimbIK } from '../LimbIK';
import { ease, pulse, tau } from './pose';

/**
 * Pose pass for a slight Alpha. The shared clips are authored for upright donors with straight limbs, while the Alpha
 * rig rests hunched on bent knees: her crawl stands up, her falls end with the forearms in the air, and her blows cover
 * their whole arc in two samples. Rows keep their timing. Runs once per loaded bake.
 */
const parents: Record<string, string> = { torso: 'hip', head: 'torso', backpackSocket: 'torso' };
for (const feature of ['Smile', 'Voice', 'Chin', 'Lids', 'Brows']) parents['grove' + feature] = 'head';
for (const s of ['L', 'R'])
  Object.assign(parents, {
    ['arm' + s]: 'torso',
    ['foreArm' + s]: 'arm' + s,
    ['hand' + s]: 'foreArm' + s,
    ['weaponSocket' + s]: 'hand' + s,
    ['leg' + s]: 'hip',
    ['shin' + s]: 'leg' + s,
    ['foot' + s]: 'shin' + s,
  });
/** Width in samples of the easing spread over each blow. The contact sample stays the peak. */
const blows: Record<string, number> = {
  swing: 1.5,
  flung: 1.3,
  'stagger-left': 1.2,
  'stagger-right': 1.2,
  'alpha-strike': 0.6,
  hurt: 1,
};
const gaits = /^(walk|run|shamble|infected-(frail|lurch|run|sprint))$/;
const stances = /^(idle|infected-idle|infected-search)$/;
const Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1),
  inward = new Quaternion(),
  straight = new Quaternion();

export function poseSlightAlpha(clip: CrowdClip, matrices: Float32Array): void {
  const rig = puppet(clip, matrices);
  // Late in her idle she hangs over one hip with the head on her shoulder. That is her bearing everywhere.
  rig.load(alphaCrowdClips.indexOf('infected-idle') * framesPerClip + 20);
  const bearing = rig.pose(['torso', 'head']);
  for (const [clipIndex, name] of alphaCrowdClips.entries()) {
    const first = clipIndex * framesPerClip;
    if (first >= clip.frames) break;
    if (blows[name]) rig.soften(first, blows[name]);
    const guard = gaits.test(name) ? 0.62 : stances.test(name) ? 0.8 : 0;
    for (let f = 0; f < framesPerClip; f++) {
      const t = f / (framesPerClip - 1);
      if (name === 'crawl') {
        crawl(rig, t);
        rig.store(first + f);
      } else if (guard) {
        rig.load(first + f);
        const lean = guard === 0.8 ? (name === 'infected-search' ? 0.4 : 0.75) : 0.5;
        rig.blend(bearing, { torso: lean, head: guard === 0.8 ? lean - 0.1 : 0.8 });
        raise(rig, t, guard, name);
        rig.store(first + f);
      } else if (name === 'get-up') {
        rig.load(first + f);
        settle(rig, 1 - ease(0.1, 0.38, t), 1 - ease(0.02, 0.22, t));
        rig.store(first + f);
      } else {
        const slack = /^(knockdown|die)$/.test(name) ? ease(0.42, 0.86, t) : name === 'flung' ? ease(0.5, 0.92, t) : 0;
        if (!slack) continue;
        rig.load(first + f);
        if (name === 'die' || name === 'knockdown' || name === 'flung') lie(rig, slack);
        settle(rig, slack);
        rig.store(first + f);
      }
    }
  }
  give(rig);
}

type CrawlStretch = NonNullable<AssetViewTraits['crawlStretch']>;

/** The knee crawl alone, for an upright-donor figure whose baked crawl rows are a standing fold (`kneeCrawl`). */
export function poseKneeCrawl(clip: CrowdClip, matrices: Float32Array, geometry: BufferGeometry, shoulderM = 0.45, seatM = 0.25, wrist = 0.6, palmForeArm = false, stretch?: CrawlStretch): void {
  const first = alphaCrowdClips.indexOf('crawl') * framesPerClip;
  if (first < 0 || first + framesPerClip > clip.frames) return;
  const rig = puppet(clip, matrices);
  let frame = first,
    palm = Infinity;
  const lowest = (...limb: string[]) =>
    ['L', 'R'].map(side => {
      const low = lowestVertex({ ...clip, matrices }, geometry, new Set(limb.map(name => clip.parts.indexOf(name + side))));
      return () => {
        rig.store(frame);
        return low(frame);
      };
    });
  const soles = { palm: palmForeArm ? lowest('hand', 'foreArm') : lowest('hand'), knee: lowest('leg', 'shin'), shoe: lowest('foot') };
  for (let f = 0; f < framesPerClip; f++) {
    const t = f / (framesPerClip - 1);
    frame = first + f;
    rig.rest();
    kneel(rig, t, soles, stretch?.shoulders ?? shoulderM, seatM, wrist, stretch);
    palm = Math.min(palm, rig.at('handL').y, rig.at('handR').y);
    rig.store(first + f);
  }
  clip.kneeCrawl = { palm };
}

/** The arm solver leaves a bone's roll free. Where it flips between two rows, the blend between them pinches the forearm: carry
 * the roll on from row to row, and close the loop evenly. */
export function steadyArmRoll(clip: CrowdClip, matrices: Float32Array): void {
  const first = alphaCrowdClips.indexOf('crawl') * framesPerClip,
    last = framesPerClip - 1,
    P = clip.parts.length;
  if (first < 0 || first + framesPerClip > clip.frames) return;
  if (clip.kneeCrawl) clip.kneeCrawl.straight = true;
  const m = new Matrix4(),
    at = new Vector3(),
    size = new Vector3(),
    axis = new Vector3(),
    q = new Quaternion(),
    before = new Quaternion(),
    step = new Quaternion(),
    undo = new Quaternion();
  for (const [bone, child] of ['L', 'R'].flatMap(s => [['arm' + s, 'foreArm' + s], ['foreArm' + s, 'hand' + s]])) {
    const [a, b] = [bone, child].map(name => clip.parts.indexOf(name));
    if (a < 0 || b < 0) continue;
    const roll = (f: number, turnBy?: number) => {
      const row = (first + f) * P;
      m.fromArray(matrices, (row + a) * 16).decompose(at, q, size);
      axis.fromArray(matrices, (row + b) * 16 + 12).sub(at).normalize();
      step.copy(before).multiply(undo.copy(q).invert());
      const angle = turnBy ?? 2 * Math.atan2(step.x * axis.x + step.y * axis.y + step.z * axis.z, step.w);
      q.premultiply(step.setFromAxisAngle(axis, angle));
      m.compose(at, q, size).toArray(matrices, (row + a) * 16);
      return Math.atan2(Math.sin(angle), Math.cos(angle));
    };
    roll(0, 0);
    before.copy(q);
    const start = q.clone();
    for (let f = 1; f <= last; f++) {
      roll(f);
      before.copy(q);
    }
    before.copy(start);
    const left = roll(last);
    for (let f = 1; f < last; f++) roll(f, (left * f) / last);
  }
}

/** Shoulder and elbow turn a sleeve by the same share about its length, where the forearm's steadied roll would wring the cloth at the
 * elbow alone. The crawl rows only; no joint moves. */
export function shareArmTwist(clip: CrowdClip, matrices: Float32Array): void {
  const first = alphaCrowdClips.indexOf('crawl') * framesPerClip,
    P = clip.parts.length,
    { binds } = clip;
  if (!binds || first < 0 || first + framesPerClip > clip.frames) return;
  const m = new Matrix4(),
    at = new Vector3(),
    size = new Vector3(),
    bindAt = (part: number) => new Vector3().setFromMatrixPosition(m.fromArray(binds, part * 16).invert()),
    // From the bind pose to the row's.
    turned = (row: number, part: number) => {
      m.fromArray(matrices, (row + part) * 16).multiply(new Matrix4().fromArray(binds, part * 16));
      return new Quaternion().setFromRotationMatrix(m.extractRotation(m));
    },
    twist = (from: Quaternion, to: Quaternion, axis: Vector3) => {
      const q = from.clone().invert().multiply(to),
        angle = 2 * Math.atan2(q.x * axis.x + q.y * axis.y + q.z * axis.z, q.w);
      return Math.atan2(Math.sin(angle), Math.cos(angle));
    };
  for (const side of ['L', 'R']) {
    const [torso, arm, foreArm, hand] = ['torso', 'arm' + side, 'foreArm' + side, 'hand' + side].map(name => clip.parts.indexOf(name));
    if (Math.min(torso, arm, foreArm, hand) < 0) continue;
    const elbow = bindAt(foreArm),
      upper = elbow.clone().sub(bindAt(arm)).normalize(),
      lower = bindAt(hand).sub(elbow).normalize();
    for (let f = 0; f < framesPerClip; f++) {
      const row = (first + f) * P,
        a = turned(row, arm),
        angle = (twist(a, turned(row, foreArm), lower) - twist(turned(row, torso), a, upper)) / 2;
      const q = new Quaternion(),
        world = upper.clone().applyQuaternion(a);
      m.fromArray(matrices, (row + arm) * 16).decompose(at, q, size);
      m.compose(at, q.premultiply(new Quaternion().setFromAxisAngle(world, angle)), size).toArray(matrices, (row + arm) * 16);
    }
  }
}

/** The turned rise from her back in three beats instead of tipping up like a plank: she sits up on her hands, gathers into a crouch
 * over both shoes and rises into the standing row the clip already ended on. `size` raises the seat of a bigger body, `kneeFold`
 * (deg) that of thick legs which cannot close their knees. */
export function poseSitUp(clip: CrowdClip, matrices: Float32Array, size = 1, kneeFold = 0): void {
  const first = alphaCrowdClips.indexOf('infection-rise') * framesPerClip,
    last = framesPerClip - 1;
  if (first < 0 || first + framesPerClip > clip.frames) return;
  const rig = puppet(clip, matrices),
    hip = rig.nodes.get('hip')!,
    joints = ['hip', 'torso', 'head', ...limbs],
    take = () => ({ pose: rig.pose(joints), seat: hip.position.clone() });
  rig.load(first);
  const lying = take();
  rig.load(first + last);
  const stand = take(),
    feet = ['L', 'R'].map(s => ({ at: rig.at('foot' + s), facing: rig.facing('foot' + s) })),
    middle = feet[0].at.clone().add(feet[1].at).multiplyScalar(0.5);
  // A leg whose shin is much shorter than its thigh cannot fold any further: the knee would turn over between two samples.
  const room = ['L', 'R'].map(s => {
    const knee = rig.at('shin' + s),
      a = rig.at('leg' + s).distanceTo(knee),
      b = knee.distanceTo(rig.at('foot' + s));
    return Math.max(Math.abs(a - b) + 0.03, kneeFold && Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(kneeFold * MathUtils.DEG2RAD)));
  });
  const clearKnees = () => {
    let lift = 0;
    for (const [i, { at }] of feet.entries()) {
      const top = rig.at('leg' + 'LR'[i]),
        rise = Math.sqrt(Math.max(0, room[i] ** 2 - (top.x - at.x) ** 2 - (top.z - at.z) ** 2));
      lift = Math.max(lift, at.y + rise - top.y);
    }
    hip.position.y += lift;
    hip.updateMatrixWorld(true);
  };
  const squat = (back: number, height: number, lean: number, bend: number, nod: number, reach: number, palm: number) => {
    rig.rest();
    hip.position.set(middle.x - back * size, height * size, middle.z);
    hip.rotation.set(0, 0, lean);
    rig.nodes.get('torso')!.rotation.set(0, 0, bend);
    rig.nodes.get('head')!.rotation.set(0.08, 0, nod);
    hip.updateMatrixWorld(true);
    clearKnees();
    for (const [i, leg] of rig.legs.entries()) {
      pole.set(1, 0.5, i ? 0.35 : -0.35);
      leg.solve(feet[i].at, pole, feet[i].facing, 1, true);
    }
    for (const [i, arm] of rig.arms.entries()) {
      const k = i ? 1 : -1,
        shoulder = rig.at('arm' + 'LR'[i]);
      target.set(shoulder.x + reach * size, palm * size, shoulder.z + k * 0.1 * size);
      pole.set(-0.8, 0.3, k);
      arm.solve(target, pole, turn.setFromAxisAngle(Z, 0.5), 1, true);
    }
    return take();
  };
  const keys = [
    { at: 0, ...lying },
    { at: 0.34, ...squat(0.4, 0.17, 0.3, -0.35, -0.2, -0.14, 0.07) },
    { at: 0.66, ...squat(0.2, 0.3, -0.5, -0.4, 0.55, 0.12, 0.09) },
    { at: 1, ...stand },
  ];
  for (let f = 1; f < last; f++) {
    const t = f / last,
      b = keys.findIndex(key => key.at >= t),
      from = keys[b - 1],
      to = keys[b],
      w = ease(from.at, to.at, t);
    rig.load(first + f);
    rig.blend(from.pose, 1);
    rig.blend(to.pose, w);
    hip.position.lerpVectors(from.seat, to.seat, w);
    hip.updateMatrixWorld(true);
    // Once she sits, the shoes stay where she will stand on them.
    if (t >= 0.34) {
      clearKnees();
      for (const [i, leg] of rig.legs.entries()) {
        pole.set(1, 0.5, i ? 0.35 : -0.35);
        leg.solve(feet[i].at, pole, feet[i].facing, 1, true);
      }
    }
    rig.store(first + f);
  }
}

export type Rig = ReturnType<typeof puppet>;
const target = new Vector3(),
  pole = new Vector3(),
  turn = new Quaternion(),
  angles = new Euler(0, 0, 0, 'YXZ');

const limbs = ['L', 'R'].flatMap(s => ['arm', 'foreArm', 'hand', 'leg', 'shin', 'foot'].map(n => n + s));

/** The slight Alpha's collapse and rise for a figure that keeps its other authored rows (`slackCollapse`). Call after the
 * death repair: both start from the lying end of 'die'. */
export function poseSlackCollapse(clip: CrowdClip, crumple = false, kneeFold = 0, forearmsAhead = false): void {
  if ((alphaCrowdClips.indexOf('infection-rise') + 1) * framesPerClip > clip.frames) return;
  const matrices = clip.matrices as Float32Array;
  const rig = puppet(clip, matrices);
  if (forearmsAhead) for (const name of ['infection-stagger', 'infection-collapse'] as const) bringForearms(rig, alphaCrowdClips.indexOf(name) * framesPerClip);
  give(rig);
  if (kneeFold) openKnees(rig, alphaCrowdClips.indexOf('infection-collapse') * framesPerClip, kneeFold);
  runIn(clip, matrices);
  if (!crumple) return;
  const size = framesPerClip * clip.parts.length * 16,
    collapse = alphaCrowdClips.indexOf('infection-collapse') * size;
  matrices.copyWithin(alphaCrowdClips.indexOf('death-crumple') * size, collapse, collapse + size);
}

/** Thick legs cannot close their knees: where a row folds one sharper than `fold` (deg), the shin swings out ahead. */
function openKnees(rig: Rig, first: number, fold: number) {
  const soft = 8;
  for (let f = 0; f < framesPerClip; f++) {
    rig.load(first + f);
    for (const s of ['L', 'R']) {
      const shin = rig.nodes.get('shin' + s)!,
        knee = rig.at('shin' + s),
        thigh = rig.at('leg' + s).sub(knee),
        calf = rig.at('foot' + s).sub(knee),
        angle = thigh.angleTo(calf) * MathUtils.RAD2DEG;
      const open = fold + soft * Math.log1p(Math.exp((angle - fold) / soft)) - angle;
      if (open < 0.5) continue;
      turn.setFromAxisAngle(thigh.cross(calf).normalize(), open * MathUtils.DEG2RAD);
      const facing = rig.facing('shin' + s).premultiply(turn);
      shin.quaternion.copy(rig.facing('leg' + s).invert().multiply(facing));
      shin.updateMatrixWorld(true);
    }
    rig.store(first + f);
  }
}

/** A raised forearm that falls back over its own elbow looks cut off from the front: it stays ahead of the elbow. */
function bringForearms(rig: Rig, first: number) {
  const least = 0.3,
    soft = 0.12;
  for (let f = 0; f < framesPerClip; f++) {
    rig.load(first + f);
    for (const s of ['L', 'R']) {
      const fore = rig.nodes.get('foreArm' + s)!,
        way = rig.at('hand' + s).sub(rig.at('foreArm' + s)).normalize(),
        ahead = way.clone();
      ahead.x = way.x + soft * Math.log1p(Math.exp((least - way.x) / soft));
      turn.setFromUnitVectors(way, ahead.normalize());
      const facing = rig.facing('foreArm' + s).premultiply(turn);
      fore.quaternion.copy(rig.facing('arm' + s).invert().multiply(facing));
      fore.updateMatrixWorld(true);
    }
    rig.store(first + f);
  }
}

/** The shared charge hangs seated in the air. This figure sprints it instead, three strides to the clip. */
function runIn(clip: CrowdClip, matrices: Float32Array) {
  const size = framesPerClip * clip.parts.length * 16,
    charge = alphaCrowdClips.indexOf('alpha-charge') * size,
    run = alphaCrowdClips.indexOf('infected-run') * size,
    stride = clip.parts.length * 16;
  if (charge < 0 || run < 0) return;
  for (let f = 0; f < framesPerClip; f++) {
    const from = run + (Math.round((f / (framesPerClip - 1)) * 3 * (framesPerClip - 1)) % (framesPerClip - 1)) * stride;
    matrices.copyWithin(charge + f * stride, from, from + stride);
  }
}

/** A collapse gives way at the knees and lies down on its back. The rise starts from that same pose. */
export function give(rig: Rig) {
  const row = (name: (typeof alphaCrowdClips)[number]) => alphaCrowdClips.indexOf(name) * framesPerClip,
    last = framesPerClip - 1,
    joints = ['hip', 'torso', 'head', ...limbs],
    hip = rig.nodes.get('hip')!;
  const take = (frame: number) => {
    rig.load(frame);
    return { pose: rig.pose(joints), at: hip.position.clone() };
  };
  const down = take(row('die') + last);
  const collapse = row('infection-collapse'),
    buckle = 5,
    falling = take(collapse + buckle);
  for (let f = buckle + 1; f <= last; f++) {
    rig.load(collapse + f);
    // She sits back over folded knees, then the legs slide out.
    const w = ease(buckle, last - 8, f),
      late = ease(buckle + 1, last - 6, f),
      legs = ease(buckle + 5, last - 3, f);
    hip.position.lerpVectors(falling.at, down.at, w);
    rig.blend(falling.pose, 1);
    rig.blend(down.pose, Object.fromEntries(joints.map(name => [name, /leg|shin|foot/.test(name) ? legs : name === 'hip' ? w : late])));
    rig.store(collapse + f);
  }
  const rise = row('infection-rise'),
    crouch = 12;
  for (let f = 0; f < crouch + 3; f++) {
    const goal = take(rise + Math.max(f, crouch)),
      w = ease(3, crouch + 2, f),
      legs = ease(0, crouch - 3, f);
    hip.position.lerpVectors(down.at, goal.at, w);
    rig.blend(down.pose, 1);
    rig.blend(goal.pose, Object.fromEntries(joints.map(name => [name, /leg|shin|foot/.test(name) ? legs : w])));
    rig.store(rise + f);
  }
}

/** The back comes level with the road and the head rolls onto its cheek, off the thick ponytail. */
function lie(rig: Rig, slack: number) {
  const hip = rig.nodes.get('hip')!,
    head = rig.nodes.get('head')!;
  const spine = rig.at('torso').sub(rig.at('hip')).normalize();
  turn.setFromUnitVectors(spine, target.copy(spine).setY(0.03).normalize());
  hip.quaternion.premultiply(new Quaternion().slerp(turn, slack));
  head.quaternion.slerp(turn.setFromEuler(cheek), slack);
  hip.updateMatrixWorld(true);
}

/** Chin tucked, then turned onto the cheek. */
const cheek = new Euler(0, 1.2, -0.45, 'ZYX');

/** Both claws come up in front of the chest, elbows low. The gait still swings them. */
function raise(rig: Rig, t: number, weight: number, name: string) {
  const beat = t * tau,
    stride = gaits.test(name) ? 1 : 0.25;
  if (gaits.test(name)) {
    // Throw the shoulders over the loaded foot.
    const heavy = /shamble|frail|lurch/.test(name) ? 0.17 : 0.13;
    const torso = rig.nodes.get('torso')!;
    torso.quaternion.multiply(turn.setFromEuler(angles.set(heavy * Math.sin(beat - 0.3), heavy * 0.8 * Math.cos(beat), 0)));
    torso.updateMatrixWorld(true);
  }
  const chest = rig.at('torso');
  for (const [i, arm] of rig.arms.entries()) {
    const k = i === 0 ? -1 : 1,
      swing = Math.sin(beat - 0.5) * k * stride;
    target.set(chest.x + 0.43 + 0.1 * swing, chest.y + (k < 0 ? 0.27 : 0.2) + 0.05 * swing + 0.018 * Math.cos(beat * 2), chest.z + k * 0.5);
    // Standing, the claw on the side of the tilted head stays clear of the hair.
    if (!gaits.test(name)) target.add(pole.set(-0.05, k < 0 ? 0.07 : 0.14, k < 0 ? -0.22 : 0.1));
    // A lurch reaches with one claw, a run keeps them lower.
    if (name === 'infected-lurch') target.y += k < 0 ? 0.14 : -0.3;
    if (/run|sprint/.test(name)) target.y -= 0.16;
    // A shamble drags one arm. A run pumps.
    const drag = /shamble|frail/.test(name);
    const limp = drag && k > 0;
    if (limp) target.set(chest.x + 0.1 + 0.12 * swing, 0.84 + 0.03 * Math.cos(beat * 2), chest.z + 0.44);
    // A partial blend may roll the wrist the long way round.
    const w = stride < 1 ? 1 : drag ? 0.88 : weight * (/run|sprint/.test(name) ? 0.75 : 1);
    target.lerpVectors(rig.at('hand' + 'LR'[i]), target, w);
    pole.set(-0.35, -1, k * 0.55);
    // Fingers up, palms ahead.
    turn.setFromEuler(
      angles.set(
        k * ((stride < 1 ? -0.4 : 0.1) + 0.1 * swing),
        -k * (stride < 1 ? 0.1 : 0.35),
        (limp ? -0.9 : stride < 1 ? 2.55 : 2.1) + 0.16 * Math.sin(beat - 1.2 + i),
      ),
    );
    arm.solve(target, pole, turn, w, true);
    // Half of that bend at the wrist reads as a claw, all of it as broken.
    if (!limp) {
      arm.end.quaternion.slerp(straight, stride < 1 && k > 0 ? 0.15 : 0.5);
      arm.end.updateWorldMatrix(false, true);
    }
  }
}

/** On knees and palms. One knee and the opposite hand travel together. */
export function crawl(rig: Rig, t: number, palm = 0.145, ankle = 0.2) {
  const beat = t * tau;
  rig.rest();
  const { nodes } = rig;
  const hip = nodes.get('hip')!,
    torso = nodes.get('torso')!,
    head = nodes.get('head')!;
  hip.position.set(-0.12, 0.49 + 0.01 * Math.cos(beat * 2), 0.03 * Math.sin(beat));
  hip.rotation.set(0.07 * Math.sin(beat), 0.1 * Math.cos(beat), -0.92, 'YXZ');
  torso.rotation.set(-0.09 * Math.sin(beat), -0.17 * Math.cos(beat), 0.16, 'YXZ');
  head.rotation.set(0.16 + 0.05 * Math.sin(beat), 0.13 * Math.sin(beat - 0.6), 0.86 + 0.05 * Math.cos(beat * 2), 'YXZ');
  hip.updateMatrixWorld(true);
  for (const [i, arm] of rig.arms.entries()) {
    const k = i === 0 ? -1 : 1,
      { reach, lift } = step((t + 0.5 * i) % 1);
    target.set(0.6 + 0.12 * reach, palm + 0.12 * lift, k * (0.34 + 0.05 * lift));
    pole.set(-0.7, 0.35, k);
    turn.setFromAxisAngle(Z, -0.05 - 0.35 * lift);
    arm.solve(target, pole, turn, 1, true);
  }
  for (const [i, leg] of rig.legs.entries()) {
    const k = i === 0 ? -1 : 1,
      { reach, lift } = step((t + 0.5 + 0.5 * i) % 1);
    // The ankle trails its knee.
    target.set(-0.46 + 0.12 * reach, ankle + 0.03 * lift, k * 0.25);
    pole.set(0.5, -1, k * 0.25);
    // The shoe trails on its instep.
    turn.setFromAxisAngle(Z, -1.8 + 0.1 * lift);
    leg.solve(target, pole, turn, 1, true);
  }
}

/** Lowest drawn point of the left and right limb for the pose now on the rig. */
type Soles = Record<'palm' | 'knee' | 'shoe', (() => number)[]>;

/** An upright donor's arms are too short for the slight Alpha's stance. The pelvis sinks until the knees bear, the
 * chest until the palms do, and each limb then lowers until its drawn glove, knee and shoe meet the road. */
function kneel(rig: Rig, t: number, soles: Soles, shoulderM = 0.45, seatM = 0.25, rest = 0.6, { ahead = 0.05, reach: far = 0.1, knee = 1.8, handsIn = 0, wrist = rest }: Partial<CrawlStretch> = {}) {
  const beat = t * tau;
  const hip = rig.nodes.get('hip')!,
    torso = rig.nodes.get('torso')!,
    head = rig.nodes.get('head')!;
  const height = (joint: string) => ['L', 'R'].reduce((sum, s) => sum + rig.at(joint + s).y, 0) / 2;
  // The hip on the swinging side rises with its knee.
  hip.position.set(-0.12, 0.4, 0.02 * Math.sin(beat));
  hip.rotation.set(0.1 * Math.sin(beat), 0.14 * Math.cos(beat), -1.2, 'YXZ');
  hip.updateMatrixWorld(true);
  hip.position.y += seatM + 0.006 * Math.cos(beat * 2) - height('leg');
  const chest = solve(-0.9, 0.5, shoulderM, pitch => {
    torso.rotation.set(-0.11 * Math.sin(beat), -0.2 * Math.cos(beat), pitch, 'YXZ');
    hip.updateMatrixWorld(true);
    return height('arm');
  });
  head.rotation.set(0.14 + 0.05 * Math.sin(beat), 0.13 * Math.sin(beat - 0.6), 0.96 - chest + 0.05 * Math.cos(beat * 2), 'YXZ');
  hip.updateMatrixWorld(true);
  for (const [i, arm] of rig.arms.entries()) {
    const k = i === 0 ? -1 : 1,
      { reach, lift } = step((t + 0.5 * i) % 1);
    const shoulder = rig.at('arm' + 'LR'[i]);
    solve(-0.05, wrist < 0 ? 0.6 : 0.35, 0.06 * lift, height => {
      target.set(shoulder.x + ahead + far * reach, height, shoulder.z + k * (0.04 + 0.03 * lift));
      pole.set(-0.7, 0.35, k);
      // These hands hang from the wrist: lay them forward on the road. Big fists stand on their knuckles, higher up.
      arm.solve(target, pole, turn.setFromAxisAngle(Z, wrist - 0.5 * lift).premultiply(inward.setFromAxisAngle(Y, k * handsIn)), 1, true);
      return soles.palm[i]();
    });
  }
  for (const [i, leg] of rig.legs.entries()) {
    const { lift } = step((t + 0.5 + 0.5 * i) % 1),
      clearance = 0.035 * lift;
    const thigh = leg.upper.parent!,
      facing = thigh.getWorldQuaternion(new Quaternion()).invert();
    const bend = (hipPitch: number, toe: number) => {
      leg.upper.quaternion.copy(facing).multiply(turn.setFromAxisAngle(Z, hipPitch));
      leg.middle.quaternion.setFromAxisAngle(Z, -knee);
      leg.end.quaternion.setFromAxisAngle(Z, toe - hipPitch + knee);
      leg.upper.updateWorldMatrix(false, true);
    };
    const hipPitch = solve(0.1, -1.6, clearance, angle => {
      bend(angle, -2.4);
      return Math.min(soles.knee[i](), soles.shoe[i]());
    });
    // The shoe trails on its instep.
    solve(-1, -2.4, clearance, toe => {
      bend(hipPitch, toe);
      return soles.shoe[i]();
    });
  }
}

/** The input between `low` and `high` at which a rising measure meets its goal. Leaves the pose there. */
export function solve(low: number, high: number, goal: number, measure: (x: number) => number): number {
  for (let i = 0; i < 11; i++) {
    const middle = (low + high) / 2;
    if (measure(middle) < goal) low = middle;
    else high = middle;
  }
  measure(high);
  return high;
}

/** Travel (-1 back, 1 ahead) and clearance of a limb that carries weight for 60 % of the cycle. */
export function step(phase: number) {
  const swing = phase > 0.6;
  return { reach: swing ? -1 + 2 * ease(0.6, 1, phase) : 1 - (2 * phase) / 0.6, lift: swing ? pulse(0.6, 0.8, 1, phase) : 0 };
}

/** A spent body gives in to the road: arms fall open, legs slide out and the back lands. */
function settle(rig: Rig, slack: number, legs = slack) {
  const hip = rig.at('hip'),
    chest = rig.at('torso');
  const along = target.subVectors(chest, hip).setY(0).normalize().clone();
  const across = new Vector3().crossVectors(along, new Vector3(0, 1, 0));
  const floor = Math.min(hip.y, chest.y) - 0.12;
  for (const [i, arm] of rig.arms.entries()) {
    const shoulder = rig.at('arm' + 'LR'[i]),
      out = Math.sign(target.subVectors(shoulder, chest).dot(across)) || 1;
    target
      .copy(shoulder)
      .addScaledVector(across, out * (i ? 0.44 : 0.36))
      .addScaledVector(along, i ? -0.3 : 0.24)
      .setY(floor + 0.09);
    target.lerpVectors(rig.at('hand' + 'LR'[i]), target, slack);
    pole
      .copy(across)
      .multiplyScalar(out)
      .addScaledVector(along, i ? 0.5 : -0.5)
      .setY(0.15);
    arm.solve(target, pole, rig.facing('hand' + 'LR'[i]), slack, true);
  }
  for (const [i, leg] of rig.legs.entries()) {
    const joint = rig.at('leg' + 'LR'[i]),
      out = Math.sign(target.subVectors(joint, hip).dot(across)) || 1;
    target
      .copy(joint)
      .addScaledVector(along, i ? -0.76 : -0.66)
      .addScaledVector(across, out * (i ? 0.1 : 0.2))
      .setY(floor + 0.1);
    target.lerpVectors(rig.at('foot' + 'LR'[i]), target, legs);
    pole
      .copy(across)
      .multiplyScalar(out)
      .setY(i ? 0.9 : 0.35);
    // Heels down, toes up and out.
    const toes = across
      .clone()
      .multiplyScalar(out * 0.7)
      .setY(1);
    toes.addScaledVector(along, -toes.dot(along)).normalize();
    turn.setFromRotationMatrix(new Matrix4().makeBasis(toes, along, toes.clone().cross(along)));
    leg.solve(target, pole, rig.facing('foot' + 'LR'[i]).slerp(turn, legs), legs, true);
  }
}

/** The bake's joint rows as a posable hierarchy. */
export function puppet(clip: CrowdClip, matrices: Float32Array) {
  const { parts } = clip,
    size = parts.length * 16;
  const bind = parts.map((_, i) => new Matrix4().fromArray(clip.binds!, i * 16).invert());
  const nodes = new Map<string, Object3D>(parts.filter(n => n === 'hip' || parents[n]).map(n => [n, new Object3D()]));
  for (const [name, node] of nodes) nodes.get(parents[name])?.add(node);
  // Parents before children.
  const order = [...nodes.keys()].sort((a, b) => depth(a) - depth(b));
  const world = new Matrix4(),
    inverse = new Matrix4(),
    unit = new Vector3();
  function adopt(name: string, matrix: Matrix4) {
    const node = nodes.get(name)!,
      parent = nodes.get(parents[name]);
    if (parent) world.multiplyMatrices(inverse.copy(parent.matrixWorld).invert(), matrix);
    else world.copy(matrix);
    world.decompose(node.position, node.quaternion, node.scale);
    node.updateMatrix();
    node.matrixWorld.copy(matrix);
  }
  const row = new Matrix4();
  const limb = (a: string, b: string, c: string) =>
    ['L', 'R'].map(s => new LimbIK(nodes.get(a + s)!, nodes.get(b + s)!, nodes.get(c + s)!));
  const load = (frame: number) => {
    for (const name of order) adopt(name, row.fromArray(matrices, frame * size + parts.indexOf(name) * 16).clone());
  };
  const store = (frame: number) => {
    nodes.get('hip')!.updateMatrixWorld(true);
    for (const name of order) nodes.get(name)!.matrixWorld.toArray(matrices, frame * size + parts.indexOf(name) * 16);
  };
  /** Spread each joint's motion over its neighbouring samples. Both ends hold. */
  function soften(first: number, width: number) {
    const samples = Array.from({ length: framesPerClip }, (_, f) => {
      load(first + f);
      return order.map(name => ({ p: nodes.get(name)!.position.clone(), q: nodes.get(name)!.quaternion.clone() }));
    });
    const reach = Math.ceil(width * 2.5);
    for (let f = 0; f < framesPerClip; f++) {
      const span = Math.min(reach, f, framesPerClip - 1 - f);
      for (const [j, name] of order.entries()) {
        const node = nodes.get(name)!,
          centre = samples[f][j].q;
        const q = new Quaternion(0, 0, 0, 0),
          p = new Vector3();
        let total = 0;
        for (let d = -span; d <= span; d++) {
          const w = Math.exp((-d * d) / (2 * width * width)),
            s = samples[f + d][j],
            sign = s.q.dot(centre) < 0 ? -w : w;
          q.set(q.x + s.q.x * sign, q.y + s.q.y * sign, q.z + s.q.z * sign, q.w + s.q.w * sign);
          p.addScaledVector(s.p, w);
          total += w;
        }
        node.quaternion.copy(q.normalize());
        node.position.copy(p.divideScalar(total));
      }
      store(first + f);
    }
  }
  const pose = (names: string[]) => new Map(names.map(name => [name, nodes.get(name)!.quaternion.clone()]));
  /** Turn joints towards a stored pose, each the short way round. */
  function blend(goal: Map<string, Quaternion>, weight: number | Record<string, number>) {
    for (const [name, q] of goal) nodes.get(name)!.quaternion.slerp(q, typeof weight === 'number' ? weight : weight[name]);
    nodes.get('hip')!.updateMatrixWorld(true);
  }
  return {
    nodes,
    pose,
    blend,
    arms: limb('arm', 'foreArm', 'hand'),
    legs: limb('leg', 'shin', 'foot'),
    load,
    store,
    soften,
    rest() {
      for (const name of order) adopt(name, bind[parts.indexOf(name)]);
      for (const name of order) nodes.get(name)!.quaternion.identity();
    },
    at: (name: string) => new Vector3().setFromMatrixPosition(nodes.get(name)!.matrixWorld),
    facing(name: string) {
      const q = new Quaternion();
      nodes.get(name)!.matrixWorld.decompose(new Vector3(), q, unit);
      return q;
    },
  };
}
function depth(name: string): number {
  return parents[name] ? 1 + depth(parents[name]) : 0;
}
