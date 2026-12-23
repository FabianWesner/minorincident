import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip } from '../crowdClipNames';
import { lowestVertex } from '../fallGround';
import { ease, pulse } from './pose';
import { give, poseSitUp, puppet, steadyArmRoll, type Rig } from './slightAlpha';

/**
 * Falls, charge and leap for a hunched figure in loose clothes (`slackCollapse: 'loose'`). The shared repair lays his bind pose on
 * the road, and that pose is bent: he ends as a bridge on shoulders and shoes. Here every part is let down until its own
 * lowest drawn point bears, each death in its own shape. Rows keep their timing. Runs once per loaded bake.
 */
const last = framesPerClip - 1;
const joints = ['hip', 'torso', 'head', ...['L', 'R'].flatMap(s => ['arm', 'foreArm', 'hand', 'leg', 'shin', 'foot'].map(n => n + s))];
type Stance = { pose: Map<string, Quaternion>; at: Vector3 };
type Clip = (typeof alphaCrowdClips)[number];
const row = (name: Clip) => alphaCrowdClips.indexOf(name) * framesPerClip;
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const target = new Vector3(),
  pole = new Vector3(),
  turn = new Quaternion();
const spun = (axis: Vector3, angle: number) => new Quaternion().setFromAxisAngle(axis, angle);

/** Rows that `poseSlackBody` wrote with the spine they need: the upright bound on standing bodies would seat him in the air. */
export const ownsSpine = (slack: unknown, clip: string) => slack === 'loose' && (clip === 'alpha-pounce' || clip === 'alpha-charge');

export function poseSlackBody(clip: CrowdClip, geometry: BufferGeometry, crumpleBack = false, paced = false, kneeling = true, firmNeck = false): void {
  if ((alphaCrowdClips.indexOf('infection-rise') + 1) * framesPerClip > clip.frames) return;
  const matrices = clip.matrices as Float32Array,
    rig = puppet(clip, matrices);
  const lows = new Map<string, (frame: number) => number>();
  /** Lowest drawn point of some joints for the pose on the rig, tried out on the row about to be written. */
  const low = (frame: number, ...names: string[]) => {
    const key = names.join();
    if (!lows.has(key)) lows.set(key, lowestVertex({ ...clip, matrices }, geometry, new Set(names.map(name => clip.parts.indexOf(name)))));
    rig.store(frame);
    return lows.get(key)!(frame);
  };
  // He sinks onto his back: a half turn over the belly would wring a stiff collar and helmet off the neck.
  if (crumpleBack) {
    const size = framesPerClip * clip.parts.length * 16,
      from = row('death-back') * clip.parts.length * 16;
    matrices.copyWithin(row('death-crumple') * clip.parts.length * 16, from, from + size);
  }
  const crumple = crumpleBack ? sunken : firmNeck ? folded : rests['death-crumple'];
  for (const [name, shape] of Object.entries({ ...rests, 'death-crumple': crumple }) as [Clip, Rest][]) fall(rig, row(name), shape, low);
  if (firmNeck) steadyNeck(rig, row('death-crumple'));
  if (paced) for (const name of ['die', 'death-back', 'death-side', 'death-crumple', 'knockdown'] as const) pace(rig, row(name));
  give(rig);
  // He gets up from the pose the knock-down left him in.
  const size = clip.parts.length * 16,
    knocked = (row('knockdown') + last) * size;
  matrices.copyWithin(row('get-up') * size, knocked, knocked + size);
  poseSitUp(clip, matrices);
  charge(rig, low);
  // Short arms jointed at the palm cannot reach the road from hands and knees: such a body keeps its own low crawl.
  if (kneeling) crawl(rig, low, clip);
  leap(rig, low);
  for (const [name, passes] of Object.entries(softened) as [Clip, number][]) soften(rig, row(name), passes, flinches.includes(name) ? [...spineJoints, ...armJoints] : armJoints);
  for (const [name, rows] of Object.entries(gathered) as [Clip, number][]) gather(rig, row(name), rows);
}

/** Rows whose arms crossed most of their arc from one row to the next, and how often each row is averaged with its neighbours. */
const softened: Partial<Record<Clip, number>> = {
  hurt: 14,
  'stagger-left': 14,
  'stagger-right': 14,
  knockdown: 12,
  flung: 16,
  'death-back': 10,
  'death-side': 2,
  'death-crumple': 8,
  'infection-stagger': 2,
  'alpha-strike': 9,
  'alpha-slam': 9,
  'alpha-grab': 10,
  'alpha-heave': 9,
  'alpha-roar': 5,
  'alpha-charge': 4,
  'alpha-pounce': 6,
};
/** Hits that threw him at full speed from the first row on, and the rows in which he gathers it. */
const gathered: Partial<Record<Clip, number>> = { hurt: 9, flung: 12 };
/** Moves whose whole trunk whips along. */
const flinches: readonly Clip[] = ['hurt', 'stagger-left', 'stagger-right', 'alpha-strike', 'alpha-slam', 'alpha-heave', 'alpha-roar'];
const spineJoints = ['torso', 'head'];
const armJoints = ['L', 'R'].flatMap(s => ['arm', 'foreArm', 'hand'].map(n => n + s));

/** Spread a snap of the arms over the rows around it. First and last row stay. */
function soften(rig: Rig, first: number, passes: number, joints = armJoints) {
  let rows = Array.from({ length: framesPerClip }, (_, f) => (rig.load(first + f), rig.pose(joints)));
  for (let pass = 0; pass < passes; pass++)
    rows = rows.map((own, f) =>
      f === 0 || f === last
        ? own
        : new Map([...own].map(([name, q]) => [name, rows[f - 1].get(name)!.clone().slerp(rows[f + 1].get(name)!, 0.5).slerp(q, 0.5)])),
    );
  for (let f = 1; f < last; f++) {
    rig.load(first + f);
    rig.blend(rows[f], 1);
    rig.store(first + f);
  }
}

/** Spread a drop that took three or four rows over the whole fall: he tips, gathers speed and lands late. The way stays. */
export function pace(rig: Rig, first: number) {
  const rows = Array.from({ length: framesPerClip }, (_, f) => (rig.load(first + f), { ...held(rig), marks: ['head', 'shinL', 'shinR'].map((part) => rig.at(part)) }));
  const way = [0];
  for (let f = 1; f <= last; f++) way.push(way[f - 1] + Math.max(...rows[f].marks.map((mark, k) => mark.distanceTo(rows[f - 1].marks[k]) * (k ? 1.5 : 1))) + 0.004);
  for (let f = 1, from = 0; f < last; f++) {
    const goal = way[last] * Math.min(1, f / last / 0.9) ** 1.45;
    while (from < last - 1 && way[from + 1] < goal) from++;
    const w = Math.min(1, (goal - way[from]) / (way[from + 1] - way[from]));
    rig.load(first + f);
    rig.nodes.get('hip')!.position.lerpVectors(rows[from].at, rows[from + 1].at, w);
    rig.blend(rows[from].pose, 1);
    rig.blend(rows[from + 1].pose, w);
    rig.store(first + f);
  }
}

/** The shared crumple folds the head into the chest and draws it down into the shoulders while the body turns over. Here
 * the neck keeps its length and the head turns from its first to its last row the short way. */
function steadyNeck(rig: Rig, first: number) {
  const head = rig.nodes.get('head')!;
  rig.load(first);
  const start = rig.pose(['head']),
    neck = head.position.clone();
  rig.load(first + last);
  const end = rig.pose(['head']);
  for (let f = 1; f <= last; f++) {
    rig.load(first + f);
    head.position.copy(neck);
    rig.blend(start, 1);
    rig.blend(end, ease(2, last - 3, f));
    rig.store(first + f);
  }
}

/** Let the upper body leave its first row slowly. */
function gather(rig: Rig, first: number, rows: number) {
  const joints = [...spineJoints, ...armJoints];
  rig.load(first);
  const start = rig.pose(joints);
  for (let f = 1; f < rows; f++) {
    rig.load(first + f);
    rig.blend(start, 1 - ease(0, rows, f));
    rig.store(first + f);
  }
}

/** Where a limb comes to lie: angle from the feet direction in degrees (180 is overhead), its reach, and the side its
 * knee or elbow falls to. */
type Limb = { angle: number; reach: number; bend: number };
interface Rest {
  prone?: true;
  /** Roll of the pelvis onto one hip, and the heading the body ends up on, radians. */
  roll?: number;
  heading?: number;
  /** The head rolls onto a cheek. */
  cheek: number;
  arms: [Limb, Limb];
  legs: [Limb, Limb];
  /** Row from which the body gives in to its final shape. */
  from?: number;
  /** Row in which he is down: he stays on that spot instead of following the donor's roll. */
  landed?: number;
}
const limb = (angle: number, reach = 0.97, bend = 1): Limb => ({ angle, reach, bend });
const rests: Partial<Record<Clip, Rest>> = {
  // Flat out, arms wide, one knee fallen open.
  die: { heading: -0.3, cheek: 0.55, arms: [limb(78), limb(104, 0.9)], legs: [limb(12), limb(26, 0.8)] },
  // Straight back with one arm thrown over his head.
  'death-back': { cheek: -0.6, arms: [limb(128, 0.9), limb(38, 0.92)], legs: [limb(9), limb(15, 0.93)] },
  // Rolled onto a hip, knees together, arms reaching the other way.
  'death-side': { heading: 0.4, roll: 0.75, cheek: 0.9, arms: [limb(62, 0.8), limb(118, 0.88)], legs: [limb(-4, 0.72, -1), limb(30, 0.62)] },
  // Face down, one arm under the brow and one along the body.
  'death-crumple': { prone: true, cheek: 1.35, arms: [limb(142, 0.72), limb(28, 0.94)], legs: [limb(10), limb(22, 0.86)] },
  knockdown: { cheek: 0.2, arms: [limb(58, 0.9), limb(66, 0.86)], legs: [limb(16, 0.86), limb(12, 0.95)], from: 7 },
  flung: { cheek: 0.2, arms: [limb(58, 0.9), limb(66, 0.86)], legs: [limb(16, 0.86), limb(12, 0.95)], from: 9 },
};

/** The crumple of `firmNeck`: face down where and as he lands, without a half turn on the road. */
const folded: Rest = { ...rests['death-crumple']!, arms: [limb(112, 0.97), limb(34, 0.97)], heading: 1.2, landed: 9 };
/** The crumple of `crumpleBack`: down on the seat and over, knees fallen apart, one hand by the helmet. */
const sunken: Rest = { heading: 0.25, cheek: 0.7, arms: [limb(112, 0.74), limb(46, 0.82)], legs: [limb(30, 0.68), limb(20, 0.84)], from: 3 };

/** The input between `low` and `high` at which a rising measure meets its goal. */
function solve(low: number, high: number, measure: (x: number) => number): number {
  for (let i = 0; i < 10; i++) {
    const middle = (low + high) / 2;
    if (measure(middle) < 0) low = middle;
    else high = middle;
  }
  measure(high);
  return high;
}

type Low = (frame: number, ...names: string[]) => number;

function fall(rig: Rig, first: number, shape: Rest, low: Low) {
  const hip = rig.nodes.get('hip')!,
    torso = rig.nodes.get('torso')!,
    head = rig.nodes.get('head')!,
    end = first + last;
  const landed = shape.landed ?? last;
  rig.load(first + landed);
  const seat = hip.position.clone();
  rig.rest();
  const face = shape.prone ? -1 : 1;
  // Up his spine and across it, on the road. Both falls end with the head behind where he stood.
  const heading = spun(Y, (shape.heading ?? 0) + (shape.prone ? Math.PI : 0));
  hip.position.set(seat.x, 0.3, seat.z);
  hip.quaternion.copy(heading).multiply(spun(X, shape.roll ?? 0)).multiply(spun(Z, (face * Math.PI) / 2));
  hip.updateMatrixWorld(true);
  hip.position.y -= low(end, 'hip');
  const bend = (joint: typeof torso, twist: Quaternion) => (angle: number) => {
    joint.quaternion.copy(spun(Z, face * angle)).multiply(twist);
    hip.updateMatrixWorld(true);
  };
  // The chest unrolls from the hips and lands on both shoulder blades.
  const chest = bend(torso, spun(Y, -(shape.roll ?? 0) * 0.8));
  const slope = solve(-0.5, 1.3, angle => (chest(angle), -low(end, 'torso')));
  const skull = bend(head, spun(Y, shape.cheek));
  solve(-0.75, 0.9, angle => (skull(angle), -low(end, 'head')));
  // A thick head of hair is a pillow: the shoulders rise until it bears.
  if (low(end, 'head') < -0.005) solve(slope - 0.7, slope, angle => (chest(angle), -low(end, 'head')));
  const down = X.clone().applyQuaternion(heading).multiplyScalar(shape.prone ? -1 : 1).setY(0).normalize();
  const place = (chain: 'arms' | 'legs', i: number) => {
    const { angle, reach, bend } = shape[chain][i],
      side = 'LR'[i],
      leg = chain === 'legs',
      ik = rig[chain][i];
    const root = rig.at((leg ? 'leg' : 'arm') + side);
    const across = Z.clone().multiplyScalar(i ? 1 : -1),
      out = across.applyQuaternion(spun(Y, shape.heading ?? 0));
    const a = (angle * Math.PI) / 180,
      way = down.clone().multiplyScalar(Math.cos(a)).addScaledVector(out, Math.sin(a));
    const span = (ik.middle.position.length() + ik.end.position.length()) * reach;
    const facing = new Quaternion();
    if (!leg) facing.setFromUnitVectors(ik.end.position.clone().normalize(), way);
    // Shoes roll outward on their heels, or lie on the inner edge.
    else if (shape.prone) facing.setFromRotationMatrix(basis(out.clone().setY(-0.35), way.clone().negate()));
    else facing.setFromRotationMatrix(basis(Y.clone().addScaledVector(out, 0.9 * bend), way.clone().negate()));
    // Elbows and knees fall sideways, a little off the road.
    if (leg) pole.copy(out).multiplyScalar(bend).setY(shape.prone ? -0.1 : 0.4);
    else pole.crossVectors(way, Y).multiplyScalar(i ? bend : -bend).setY(0.12);
    const parts = leg ? ['leg' + side, 'shin' + side, 'foot' + side] : ['foreArm' + side, 'hand' + side];
    const lay = (height: number) => {
      target.copy(root).addScaledVector(way, span * 0.985).setY(height);
      ik.solve(target, pole, facing, 1, true);
      return low(end, ...parts);
    };
    // The seat bears on the back of the thigh and its trousers: raising the shoe does not lift those, so only shin and
    // shoe are laid down. Rolled onto a hip, a thigh may bear instead.
    if (leg && (!shape.roll || lay(0.25) < 0)) parts.shift();
    solve(-0.05, 0.45, lay);
  };
  for (const i of [0, 1]) {
    place('arms', i);
    place('legs', i);
  }
  const lying = held(rig),
    lengths = joints.map(name => rig.nodes.get(name)!.position.clone());
  const from = shape.from ?? 5;
  // Backwards: the later rows start from the untouched one he lands in.
  for (let f = last; f >= from; f--) {
    rig.load(first + Math.min(f, landed));
    const w = ease(from, last - 4, f),
      late = ease(from + 2, last - 1, f);
    hip.position.lerp(lying.at, w);
    // The donor's folded row draws the limbs in: they get their length back as he stretches out.
    if (shape.landed) for (const [i, name] of joints.entries()) if (name !== 'hip') rig.nodes.get(name)!.position.lerp(lengths[i], w);
    rig.blend(lying.pose, Object.fromEntries(joints.map(name => [name, /arm|hand|head/i.test(name) ? late : w])));
    rig.store(first + f);
  }
}

/** A right-handed frame with its first axis along `front`, squared to `up`. */
function basis(front: Vector3, up: Vector3) {
  const y = up.clone().normalize(),
    x = front.clone().addScaledVector(y, -front.dot(y)).normalize();
  return new Matrix4().makeBasis(x, y, x.clone().cross(y));
}

const held = (rig: Rig): Stance => ({ pose: rig.pose(joints), at: rig.nodes.get('hip')!.position.clone() });

/** A stance on both shoes or in the air. Lengths in metres; `lean` tips the pelvis forward, `curl` the chest, `nod` lifts
 * the face. Shoes are world points under a planted body, otherwise measured from the hip. */
interface Key {
  at: number;
  x?: number;
  y: number;
  lean: number;
  curl: number;
  nod: number;
  air?: true;
  shoes: [Shoe, Shoe];
  /** Hands from the chest joint: ahead, up, outward. */
  hands: [Reach, Reach];
}
type Shoe = readonly [x: number, y: number, pitch: number];
type Reach = readonly [x: number, y: number, z: number];

function strike(rig: Rig, key: Key, floor: number): Stance {
  const hip = rig.nodes.get('hip')!;
  rig.rest();
  hip.position.set(key.x ?? 0, key.y, 0);
  hip.quaternion.copy(spun(Z, -key.lean));
  rig.nodes.get('torso')!.quaternion.copy(spun(Z, -key.curl));
  rig.nodes.get('head')!.quaternion.copy(spun(Z, key.nod));
  hip.updateMatrixWorld(true);
  for (const [i, leg] of rig.legs.entries()) {
    const k = i ? 1 : -1,
      [x, y, pitch] = key.shoes[i];
    if (key.air) target.set(hip.position.x + x, key.y + y, k * 0.24);
    else target.set(x, floor + y, k * 0.3);
    pole.set(1, 0.4, k * 0.35);
    leg.solve(target, pole, spun(Z, pitch), 1, true);
  }
  for (const [i, arm] of rig.arms.entries()) {
    const k = i ? 1 : -1,
      [x, y, z] = key.hands[i],
      chest = rig.at('torso');
    target.set(chest.x + x, chest.y + y, k * z);
    pole.set(-0.5, -0.5, k);
    // The claws continue the forearm and drop a little at the wrist.
    const from = rig.at('arm' + 'LR'[i]);
    turn.setFromUnitVectors(arm.end.position.clone().normalize(), target.clone().sub(from).normalize());
    arm.solve(target, pole, turn.premultiply(spun(Z, -0.25)), 1, true);
  }
  return held(rig);
}

/** On hands and knees. The thighs hang below the hips and push the knees back in turn, the shins trail along the road and
 * the opposite hand reaches. */
function crawl(rig: Rig, low: Low, clip: CrowdClip) {
  const first = row('crawl'),
    hip = rig.nodes.get('hip')!,
    torso = rig.nodes.get('torso')!,
    head = rig.nodes.get('head')!;
  // Travel (-1 back, 1 ahead) and clearance of a limb that bears weight for 60 % of the cycle.
  const step = (phase: number) => {
    const swing = phase > 0.6;
    return { reach: swing ? -1 + 2 * ease(0.6, 1, phase) : 1 - (2 * phase) / 0.6, lift: swing ? pulse(0.6, 0.8, 1, phase) : 0 };
  };
  /** Point a limb bone along a world direction. */
  const aim = (bone: typeof hip, end: typeof hip, way: Vector3) => {
    const parent = bone.parent!.getWorldQuaternion(new Quaternion()).invert();
    bone.quaternion.copy(parent).multiply(turn.setFromUnitVectors(end.position.clone().normalize(), way.normalize()));
    bone.updateWorldMatrix(false, true);
  };
  const legs = (t: number, frame: number) =>
    rig.legs.map((leg, i) => {
      const k = i ? 1 : -1,
        { reach, lift } = step((t + 0.5 + 0.5 * i) % 1),
        side = 'LR'[i],
        // The seat hangs back between the knees, so the long back lies low.
        swing = -0.34 + 0.5 * reach + 0.2 * lift;
      aim(leg.upper, leg.middle, new Vector3(Math.sin(swing), -Math.cos(swing), 0.16 * k));
      const trail = (rise: number) => {
        aim(leg.middle, leg.end, new Vector3(-1, rise, 0.05 * k));
        // The leg is rolled outward: the shoe trails on its inner edge, the toes to the side.
        const parent = leg.middle.getWorldQuaternion(new Quaternion()).invert();
        leg.end.quaternion.copy(parent).multiply(turn.setFromRotationMatrix(basis(new Vector3(-0.35, -0.3, k), new Vector3(1, 0.1 - rise, 0))));
        leg.end.updateWorldMatrix(false, true);
      };
      const knee = () => low(frame, 'leg' + side, 'shin' + side);
      return { trail, knee, shoe: () => low(frame, 'foot' + side), lift };
    });
  let palm = Infinity;
  for (let f = 0; f <= last; f++) {
    const t = f / last,
      beat = t * 2 * Math.PI,
      frame = first + f;
    rig.rest();
    hip.position.set(-0.12, 0.6, 0.025 * Math.sin(beat));
    hip.quaternion.copy(spun(Y, 0.16 * Math.cos(beat))).multiply(spun(X, 0.09 * Math.sin(beat))).multiply(spun(Z, -1.25));
    hip.updateMatrixWorld(true);
    // The pelvis comes down until the bearing knee meets the road.
    const pair = legs(t, frame);
    for (const leg of pair) leg.trail(0.12);
    hip.position.y -= Math.min(...pair.map(leg => leg.knee()));
    hip.updateMatrixWorld(true);
    for (const leg of pair) solve(-0.35, 0.7, rise => (leg.trail(rise), leg.shoe() - 0.05 * leg.lift));
    let chest = 0;
    solve(-0.9, 0.6, pitch => {
      chest = pitch;
      torso.quaternion.copy(spun(Y, -0.24 * Math.cos(beat))).multiply(spun(X, -0.12 * Math.sin(beat))).multiply(spun(Z, pitch));
      hip.updateMatrixWorld(true);
      return (rig.at('armL').y + rig.at('armR').y) / 2 - 0.46;
    });
    head.quaternion
      .copy(spun(Y, 0.13 * Math.sin(beat - 0.6)))
      .multiply(spun(X, 0.12 + 0.05 * Math.sin(beat)))
      .multiply(spun(Z, 1.0 - chest + 0.05 * Math.cos(beat * 2)));
    hip.updateMatrixWorld(true);
    for (const [i, arm] of rig.arms.entries()) {
      const k = i ? 1 : -1,
        side = 'LR'[i],
        { reach, lift } = step((t + 0.5 * i) % 1),
        shoulder = rig.at('arm' + side);
      solve(-0.05, 0.45, height => {
        target.set(shoulder.x + 0.17 + 0.17 * reach, height, shoulder.z + k * (0.05 + 0.04 * lift));
        pole.set(-0.7, 0.35, k);
        arm.solve(target, pole, turn.setFromAxisAngle(Z, 0.6 - 0.6 * lift), 1, true);
        return low(frame, 'hand' + side, 'foreArm' + side) - 0.07 * lift;
      });
    }
    palm = Math.min(palm, rig.at('handL').y, rig.at('handR').y);
    rig.store(frame);
  }
  // Her elbows are part of her bent rest pose: blows lift the whole arm instead of folding it over.
  const straight = clip.kneeCrawl?.straight;
  clip.kneeCrawl = { palm };
  if (straight) steadyArmRoll(clip, clip.matrices as Float32Array);
}

/** Set a row on the road, or `lift` metres above it. */
function ground(rig: Rig, low: Low, frame: number, lift = 0) {
  rig.load(frame);
  const hip = rig.nodes.get('hip')!;
  hip.position.y += lift - low(frame, ...joints);
  rig.store(frame);
}

/** Play keys over rows, joints turning the short way. A planted shoe stays where it is set down. */
function play(rig: Rig, first: number, stances: { at: number; stance: Stance; planted?: boolean }[], from: number, to: number) {
  const hip = rig.nodes.get('hip')!;
  const spots = stances.map(({ stance }) => {
    rig.rest();
    hip.position.copy(stance.at);
    rig.blend(stance.pose, 1);
    return ['L', 'R'].map(s => ({ at: rig.at('foot' + s), facing: rig.facing('foot' + s) }));
  });
  for (let f = from; f <= to; f++) {
    const next = Math.max(1, stances.findIndex(({ at }) => at >= f)),
      a = stances[next - 1],
      b = stances[next],
      w = ease(a.at, b.at, f);
    rig.rest();
    hip.position.lerpVectors(a.stance.at, b.stance.at, w);
    rig.blend(a.stance.pose, 1);
    rig.blend(b.stance.pose, w);
    if (a.planted && b.planted)
      for (const [i, leg] of rig.legs.entries()) {
        const [here, there] = [spots[next - 1][i], spots[next][i]];
        target.lerpVectors(here.at, there.at, w);
        // A shoe that moves is lifted.
        target.y += 0.09 * Math.min(1, here.at.distanceTo(there.at) * 4) * pulse(0, 0.5, 1, w);
        pole.set(1, 0.4, i ? 0.35 : -0.35);
        leg.solve(target, pole, here.facing.clone().slerp(there.facing, w), 1, true);
      }
    rig.store(first + f);
  }
}

/** He sinks into a runner's lunge and scrapes, then sprints: the second half of the clip is one whole stride, so it loops
 * and stops without a jump. */
function charge(rig: Rig, low: Low) {
  const first = row('alpha-charge'),
    run = row('infected-run'),
    split = last / 2;
  rig.load(row('infected-idle'));
  const stand = held(rig),
    floor = Math.min(rig.at('footL').y, rig.at('footR').y);
  // The stride opens where one shoe leads and the other pushes off.
  let lead = 0,
    widest = 0;
  for (let f = 0; f < last; f++) {
    rig.load(run + f);
    const apart = rig.at('footR').x - rig.at('footL').x;
    if (apart > widest) [widest, lead] = [apart, f];
  }
  const stride = (phase: number) => {
    const x = (((lead / last + phase) % 1) + 1) % 1,
      a = Math.min(last - 1, Math.floor(x * last));
    rig.load(run + a);
    const from = held(rig);
    rig.load(run + a + 1);
    const to = held(rig);
    rig.load(run + a);
    rig.blend(from.pose, 1);
    rig.blend(to.pose, x * last - a);
    rig.nodes.get('hip')!.position.lerpVectors(from.at, to.at, x * last - a);
    rig.nodes.get('hip')!.updateMatrixWorld(true);
  };
  const lunge = (at: number, y: number, back: number, lean: number): Key => ({
    at,
    x: back,
    y,
    lean,
    curl: 0.12,
    nod: 0.5,
    shoes: [
      [-0.34, 0.06, -0.55],
      [0.26, 0, 0],
    ],
    hands: [
      [0.3, -0.1, 0.62],
      [0.42, 0.02, 0.5],
    ],
  });
  const down = strike(rig, lunge(0, 0.68, -0.1, 0.5), floor),
    lower = strike(rig, lunge(0, 0.62, -0.16, 0.58), floor);
  stride(-0.5 / split);
  const away = held(rig);
  play(
    rig,
    first,
    [
      { at: 0, stance: stand, planted: true },
      { at: 4, stance: down, planted: true },
      { at: 7, stance: lower, planted: true },
      { at: 11, stance: away },
    ],
    0,
    10,
  );
  for (let f = 11; f <= last; f++) {
    stride((f - split) / split);
    rig.store(first + f);
  }
  // Both shoes leave the road twice a stride.
  for (let f = 0; f <= last; f++) ground(rig, low, first + f, f < 11 ? 0 : 0.035 * (1 - Math.cos((4 * Math.PI * (f - split)) / split)));
}

/** A cat's leap: coil, spring, sail with the claws ahead, come down on all fours, then up again. The row at a fifth is the
 * half crouch in which he stands and waits. */
function leap(rig: Rig, low: Low) {
  const first = row('alpha-pounce');
  rig.load(row('infected-idle'));
  const stand = held(rig),
    floor = Math.min(rig.at('footL').y, rig.at('footR').y);
  const feet = ['L', 'R'].map(s => rig.at('foot' + s).x) as [number, number];
  const planted = (pitch = 0, heel = 0): [Shoe, Shoe] => [
    [feet[0], heel, pitch],
    [feet[1], heel, pitch],
  ];
  const keys: Key[] = [
    { at: 4.5, y: 0.74, x: -0.06, lean: 0.35, curl: 0.1, nod: 0.4, shoes: planted(), hands: [[0.5, 0.2, 0.5], [0.46, 0.1, 0.46]] },
    { at: 6.5, y: 0.54, x: -0.13, lean: 0.72, curl: 0.2, nod: 0.75, shoes: planted(-0.3, 0.04), hands: [[0.12, -0.26, 0.6], [0.08, -0.24, 0.62]] },
    { at: 9, y: 0.6, x: -0.1, lean: 0.72, curl: 0.12, nod: 0.7, shoes: planted(-0.4, 0.06), hands: [[0.38, -0.04, 0.55], [0.36, 0.0, 0.55]] },
    { at: 12.4, y: 1.0, x: 0.12, lean: 0.55, curl: -0.15, nod: 0.45, air: true, shoes: [[-0.42, -0.62, -0.9], [-0.3, -0.66, -0.8]], hands: [[0.62, 0.3, 0.42], [0.6, 0.42, 0.4]] },
    { at: 15, y: 1.22, x: 0.1, lean: 1.05, curl: 0.0, nod: 0.8, air: true, shoes: [[-0.7, -0.12, -1.5], [-0.52, -0.34, -1.2]], hands: [[0.75, 0.12, 0.36], [0.68, 0.34, 0.36]] },
    // These rows last as long as the leap does: he swings his legs through under him and spreads the claws.
    { at: 16.9, y: 0.95, x: 0.05, lean: 0.62, curl: 0.2, nod: 0.6, air: true, shoes: [[-0.06, -0.52, -0.35], [0.16, -0.5, -0.05]], hands: [[0.6, 0.16, 0.6], [0.64, 0.34, 0.52]] },
    { at: 19, y: 0.6, x: 0.0, lean: 0.75, curl: 0.3, nod: 0.65, shoes: planted(), hands: [[0.56, -0.2, 0.42], [0.54, -0.14, 0.4]] },
    { at: 20, y: 0.53, x: -0.02, lean: 0.85, curl: 0.38, nod: 0.55, shoes: planted(), hands: [[0.5, -0.32, 0.38], [0.52, -0.26, 0.36]] },
  ];
  const stances = keys.map(key => ({ at: key.at, stance: strike(rig, key, floor), planted: !key.air }));
  play(rig, first, [{ at: 0, stance: stand, planted: true }, ...stances, { at: last, stance: stand, planted: true }], 0, last);
  const arc = [
    [9.4, 0],
    [12.4, 0.2],
    [15, 0.46],
    [16.9, 0.24],
    [19, 0],
  ];
  for (let f = 0; f <= last; f++) {
    const next = arc.findIndex(([at]) => at >= f),
      [a, from] = arc[Math.max(0, next - 1)],
      [b, to] = arc[Math.max(0, next)];
    ground(rig, low, first + f, next < 1 ? 0 : from + ((to - from) * (f - a)) / (b - a));
  }
}
