import { Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import type { CrowdClip } from '../../assets/crowd';
import { alphaCrowdClips, framesPerClip, infectedClips } from '../crowdClipNames';
import { falls, lowestVertex } from '../fallGround';
import { holdAnkles } from './armSockets';
import { lyingAt, restLimbs } from './restLimbs';
import { ease } from './pose';
import { settlePackFalls } from './packFalls';
import { puppet } from './slightAlpha';
import { pace as spreadDrop } from './slackBody';

/** How deep (m) hair, cloth and flesh press into the road under a lying body. */
const give = 0.015;
const chains = [
  { chain: ['head'], limit: 1.1, sink: 0 },
  ...['L', 'R'].flatMap(s => [
    { chain: ['arm', 'foreArm', 'hand', 'weaponSocket'].map(n => n + s), limit: 0.7, sink: give },
    { chain: ['leg', 'shin', 'foot'].map(n => n + s), limit: 0.5, sink: give },
  ]),
];

/** He folds at the knees, sits down and goes over onto his back, as when the infection takes him, but out of his own stance. */
export function crumpleBack(clip: CrowdClip): void {
  const names: readonly string[] | undefined = [infectedClips, alphaCrowdClips].find(list => list.length * framesPerClip === clip.frames);
  if (!names || !clip.binds) return;
  const rig = puppet(clip, clip.matrices as Float32Array),
    [crumple, collapse] = ['death-crumple', 'infection-collapse'].map(name => names.indexOf(name) * framesPerClip);
  rig.load(crumple);
  const stance = rig.pose([...rig.nodes.keys()]);
  for (let f = 0; f < framesPerClip; f++) {
    rig.load(collapse + f);
    rig.blend(stance, 1 - ease(0, 0.35, f / (framesPerClip - 1)));
    rig.store(crumple + f);
  }
}

/** Rolling over, the arms of the lying pose swap sides of the body in three samples. Let them ride on the chest instead. */
function rideArms(rig: ReturnType<typeof puppet>, crumple: number): void {
  if (crumple < 0) return;
  const arms = ['L', 'R'].flatMap(s => ['arm', 'foreArm', 'hand'].map(n => n + s)),
    take = (f: number) => {
      rig.load(crumple + f);
      return rig.pose(arms);
    };
  const [start, end] = [take(0), take(framesPerClip - 1)];
  for (let f = 1; f < framesPerClip - 1; f++) {
    rig.load(crumple + f);
    rig.blend(start, 1);
    rig.blend(end, ease(0.1, 0.7, f / (framesPerClip - 1)));
    rig.store(crumple + f);
  }
}

type Limb = ReturnType<typeof limbOf>;
/** One chain with how low its drawn surface hangs, and that of its shoe for a body that rests on its heels. */
function limbOf(clip: CrowdClip, geometry: BufferGeometry, { chain, limit, sink }: (typeof chains)[number]) {
  const parts = chain.map(name => clip.parts.indexOf(name)).filter(i => i >= 0);
  const low = lowestVertex({ ...clip, headSink: 0 }, geometry, new Set(parts));
  const heel = clip.limpFalls === 'heels' && chain[0].startsWith('leg') ? lowestVertex(clip, geometry, new Set([parts[2]])) : undefined;
  return { chain: chain[0], parts, limit, sink, low, heel };
}

/** Turns a raised or sunk limb about its upper joint until it lies on the road. `heelsFall` names the fall of a `heels` body. */
function limbLayer(clip: CrowdClip): (limb: Limb, frame: number, lying: number, heelsFall?: string) => void {
  const matrices = clip.matrices as Float32Array,
    stride = clip.parts.length * 16,
    m = new Matrix4(),
    q = new Quaternion(),
    [pivot, axis, at] = [new Vector3(), new Vector3(), new Vector3()];
  return ({ chain, parts, limit, sink, low, heel }, frame, lying, heelsFall) => {
    // Face down, the neck gives way until the head lies on the road too.
    const rest = heelsFall === 'death-crumple' && chain === 'head' ? low : heel,
      held = !!rest && rest(frame) > 0;
    if (low(frame) >= -sink && !held) return;
    // Turn the chain about its upper joint, in the upright plane it points along.
    const root = frame * stride + parts[0] * 16,
      from = parts.map(part => matrices.slice(frame * stride + part * 16, frame * stride + part * 16 + 16));
    pivot.fromArray(matrices, root + 12);
    if (parts.length > 1) axis.fromArray(matrices, frame * stride + parts[2] * 16 + 12).sub(pivot);
    else axis.fromArray(matrices, root + 4);
    axis.set(-axis.z, 0, axis.x);
    if (axis.lengthSq() < 1e-6) return;
    axis.normalize();
    const turnTo = (angle: number) => {
      m.makeRotationFromQuaternion(q.setFromAxisAngle(axis, angle)).setPosition(at.copy(pivot).negate().applyQuaternion(q).add(pivot));
      const turn = m.clone();
      for (const [i, part] of parts.entries()) m.fromArray(from[i]).premultiply(turn).toArray(matrices, frame * stride + part * 16);
      return low(frame);
    };
    let a = 0,
      b = held ? 0.8 : limit;
    if (held) {
      // A thick shoe held up by its ankle: the leg sinks until the heel lies on the road.
      for (let i = 0; i < 6; i++) {
        const middle = (a + b) / 2;
        turnTo(-middle);
        if (rest(frame) > 0) a = middle;
        else b = middle;
      }
      turnTo(-a * lying);
      return;
    }
    // The shoulder under her side lies too deep for any turn to help: that arm stays down.
    if (heelsFall === 'death-side' && chain.startsWith('arm') && turnTo(limit) < -sink) {
      turnTo(0);
      return;
    }
    for (let i = 0; i < 6; i++) {
      const middle = (a + b) / 2;
      if (turnTo(middle) < -sink) a = middle;
      else b = middle;
    }
    turnTo(b * lying);
  };
}

/** Big shoes hold the ankles up: lets the shin down about the knee until the shoe rests. */
function shoeDrop(clip: CrowdClip, geometry: BufferGeometry): (frame: number, lying: number) => void {
  const matrices = clip.matrices as Float32Array,
    stride = clip.parts.length * 16,
    m = new Matrix4(),
    q = new Quaternion(),
    [pivot, axis, at] = [new Vector3(), new Vector3(), new Vector3()];
  const shins = ['L', 'R'].map(s => {
    const parts = ['shin' + s, 'foot' + s].map(name => clip.parts.indexOf(name));
    return { parts, low: lowestVertex({ ...clip, headSink: 0 }, geometry, new Set([parts[1]])) };
  });
  const dropShoe = ({ parts, low }: (typeof shins)[number], frame: number, lying: number) => {
    const base = frame * stride,
      from = parts.map(part => matrices.slice(base + part * 16, base + part * 16 + 16));
    pivot.fromArray(from[0], 12);
    axis.fromArray(from[1], 12).sub(pivot);
    axis.set(axis.z, 0, -axis.x);
    if (low(frame) < 0.004 || axis.lengthSq() < 1e-6) return;
    axis.normalize();
    const turnTo = (angle: number) => {
      const turn = new Matrix4().makeRotationFromQuaternion(q.setFromAxisAngle(axis, angle)).setPosition(at.copy(pivot).negate().applyQuaternion(q).add(pivot));
      for (const [i, part] of parts.entries()) m.fromArray(from[i]).premultiply(turn).toArray(matrices, base + part * 16);
      return low(frame);
    };
    let a = 0,
      b = 1;
    for (let i = 0; i < 6; i++) {
      const middle = (a + b) / 2;
      if (turnTo(middle) > 0) a = middle;
      else b = middle;
    }
    turnTo(a * lying);
  };
  return (frame, lying) => {
    for (const side of shins) dropShoe(side, frame, lying);
  };
}

/** Halfway down, a boot or a hip can still swing through the road: lift the whole body by what is left.
 * Nor may a folding body hang in the air (`heels`): it comes down, but never lower than it will lie a moment later. */
function liftBody(
  clip: CrowdClip,
  first: number,
  body: (frame: number) => number,
  heels?: { trunk: (frame: number) => number; folds: boolean },
): void {
  const matrices = clip.matrices as Float32Array,
    stride = clip.parts.length * 16;
  let settled = 0;
  for (let frame = first + framesPerClip - 1; frame >= first; frame--) {
    const low = body(frame),
      hangs = heels?.folds && low > 0,
      shift = hangs ? -Math.min(low, Math.max(0, heels.trunk(frame) - settled)) : Math.max(0, -give - low);
    if (shift)
      for (let part = 0; part < clip.parts.length; part++)
        if (clip.parts[part] !== 'root') matrices[frame * stride + part * 16 + 13] += shift;
    if (heels) settled = Math.max(settled, heels.trunk(frame));
  }
}

/** Lay a falling body down (`limpFalls`), after `groundFalls` has set its trunk on the road: raised limbs come to rest,
 * a thick head of hair props the head up instead of sinking, and no blow or landing crosses its whole arc in one sample. */
export function settleLimpFalls(clip: CrowdClip, geometry: BufferGeometry, paced = false, evenFling = false): void {
  const names: readonly string[] | undefined = [infectedClips, alphaCrowdClips].find(list => list.length * framesPerClip === clip.frames);
  if (!clip.limpFalls || !names || !clip.binds) return;
  const rig = puppet(clip, clip.matrices as Float32Array);
  if (clip.limpFalls === 'rolled') rideArms(rig, names.indexOf('death-crumple') * framesPerClip);
  const ankles = (name: string) => {
    const first = names.indexOf(name) * framesPerClip;
    if (clip.limpFalls === 'heels' && first >= 0 && name !== 'get-up') for (let f = 0; f < framesPerClip; f++) holdAnkles(clip, first + f);
  };
  falls.forEach(ankles);
  if (paced) for (const name of ['die', 'death-back', 'death-side', 'death-crumple', 'knockdown']) if (names.includes(name)) spreadDrop(rig, names.indexOf(name) * framesPerClip);
  restLimbs(clip, names, falls);
  const limbs = chains.map(chain => limbOf(clip, geometry, chain)),
    lay = limbLayer(clip);
  // Her thick hair gives a little more than the rest once the whole body has landed.
  const heels = clip.limpFalls === 'heels',
    body = lowestVertex(heels ? { ...clip, headSink: 0.007 } : clip, geometry);
  const trunk = lowestVertex(clip, geometry, new Set(['hip', 'torso'].map(n => clip.parts.indexOf(n))));
  if (heels) {
    tellApart(clip, names, trunk);
    // Her roll onto the side has raised the upper arm and leg again.
    restLimbs(clip, names, ['death-side']);
  }
  const dropShoes = shoeDrop(clip, geometry);
  for (const name of falls) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    for (let frame = first; frame < first + framesPerClip; frame++) {
      const lying = lyingAt(clip, frame);
      if (!lying) continue;
      for (const limb of limbs) lay(limb, frame, lying, heels ? name : undefined);
      if (clip.limpFalls === 'shins' || clip.limpFalls === 'rolled') dropShoes(frame, lying);
    }
    if (name !== 'get-up') rig.soften(first, 1.3);
    ankles(name);
    if (evenFling && name === 'flung') retime(rig, first, evened);
    if (clip.limpFalls === 'heels' && pace[name]) retime(rig, first, pace[name]);
    liftBody(clip, first, body, heels ? { trunk, folds: name !== 'flung' && name !== 'get-up' } : undefined);
  }
  if (clip.limpFalls === 'pack' || clip.limpFalls === 'sprawled') settlePackFalls(clip, geometry, names);
}

/** Which source row plays at which row: the repaired falls drop from standing to flat within four rows. */
const pace: Record<string, readonly (readonly [number, number])[]> = {
  die: [[0, 0], [4, 3], [9, 6.2], [13, 8.4], [17, 11], [23, 23]],
  'death-back': [[0, 0], [3, 3], [8, 6], [13, 8.4], [17, 11], [23, 23]],
  'death-side': [[0, 0], [4, 5], [9, 7.4], [14, 9.6], [18, 12.5], [23, 23]],
  knockdown: [[0, 0], [3, 3], [8, 7.4], [12, 10.8], [17, 14], [23, 23]],
  flung: [[0, 0], [9, 11.5], [13, 14], [18, 16.6], [21, 19], [23, 23]],
};
/** The rows in which he hardly moves lend their time to those in which he drops flat. */
const evened = [[0, 0], [9, 10], [12, 13], [19, 17.4], [23, 23]] as const;
function retime(rig: ReturnType<typeof puppet>, first: number, keys: readonly (readonly [number, number])[]): void {
  const names = [...rig.nodes.keys()];
  const rows = Array.from({ length: framesPerClip }, (_, f) => {
    rig.load(first + f);
    return { places: names.map(n => rig.nodes.get(n)!.position.clone()), turns: rig.pose(names) };
  });
  for (let f = 1; f < framesPerClip - 1; f++) {
    const k = keys.findIndex(([at]) => at >= f),
      [a, from] = keys[k - 1],
      [b, to] = keys[k],
      at = from + ((to - from) * (f - a)) / (b - a),
      low = Math.floor(at),
      high = Math.min(framesPerClip - 1, low + 1);
    rig.load(first + low);
    // Not from the loaded row: that one has already been given its new time.
    for (const [i, name] of names.entries()) rig.nodes.get(name)!.position.lerpVectors(rows[low].places[i], rows[high].places[i], at - low);
    rig.blend(rows[low].turns, 1);
    rig.blend(rows[high].turns, at - low);
    rig.store(first + f);
  }
}

/** How a spent body comes to rest on its back: arms swept out, legs and shoes rolled outwards, the head to one side (rad). */
const sprawls: Record<string, { arms: readonly [number, number]; splay: readonly [number, number]; roll: readonly [number, number]; head: number }> = {
  die: { arms: [1.25, 0.15], splay: [0.05, 0.32], roll: [0.45, 1.0], head: 0.5 },
  knockdown: { arms: [0.2, 0.95], splay: [0.3, 0.08], roll: [0.95, 0.5], head: -0.4 },
  'death-back': { arms: [0.75, 0.75], splay: [0.1, 0.3], roll: [0.6, 0.95], head: 0.35 },
};

/** The repaired deaths all end in one pose. Her side fall rolls on over the hip, the others sprawl each in their own way. */
function tellApart(clip: CrowdClip, names: readonly string[], trunk: (frame: number) => number): void {
  const matrices = clip.matrices as Float32Array,
    stride = clip.parts.length * 16,
    m = new Matrix4(),
    turn = new Matrix4(),
    q = new Quaternion(),
    pivot = new Vector3(),
    axis = new Vector3();
  const swing = (frame: number, joint: string, about: Vector3, angle: number, chain: RegExp) => {
    const base = frame * stride;
    pivot.fromArray(matrices, base + clip.parts.indexOf(joint) * 16 + 12);
    turn.makeRotationFromQuaternion(q.setFromAxisAngle(about, angle)).setPosition(pivot.clone().sub(pivot.clone().applyQuaternion(q)));
    for (const [i, part] of clip.parts.entries())
      if (chain.test(part)) m.fromArray(matrices, base + i * 16).premultiply(turn).toArray(matrices, base + i * 16);
  };
  const up = new Vector3(0, 1, 0),
    chest = (frame: number) => new Vector3().fromArray(matrices, frame * stride + clip.parts.indexOf('torso') * 16 + 12);
  for (const name of ['death-side', ...Object.keys(sprawls)]) {
    const first = names.indexOf(name) * framesPerClip;
    if (first < 0) continue;
    for (let frame = first; frame < first + framesPerClip; frame++) {
      const lying = lyingAt(clip, frame);
      if (!lying) continue;
      const sprawl = sprawls[name];
      if (sprawl) {
        for (const [i, side] of ['L', 'R'].entries()) {
          const k = i ? -1 : 1,
            leg = new RegExp('^(leg|shin|foot)' + side);
          swing(frame, 'arm' + side, up, sprawl.arms[i] * k * lying, new RegExp('^(arm|foreArm|hand|weaponSocket)' + side));
          swing(frame, 'leg' + side, up, sprawl.splay[i] * k * lying, leg);
          const at = (joint: string) => new Vector3().fromArray(matrices, frame * stride + clip.parts.indexOf(joint + side) * 16 + 12);
          axis.copy(at('foot')).sub(at('leg')).normalize();
          swing(frame, 'leg' + side, axis, -sprawl.roll[i] * 0.55 * k * lying, leg);
          swing(frame, 'foot' + side, axis, -sprawl.roll[i] * 0.45 * k * lying, new RegExp('^foot' + side));
        }
        axis.fromArray(matrices, frame * stride + clip.parts.indexOf('head') * 16 + 12).sub(chest(frame));
        swing(frame, 'head', axis.normalize(), sprawl.head * lying, /^head/);
        continue;
      }
      const before = trunk(frame);
      axis.fromArray(matrices, frame * stride + clip.parts.indexOf('head') * 16 + 12);
      axis.sub(pivot.fromArray(matrices, frame * stride + clip.parts.indexOf('hip') * 16 + 12)).normalize();
      swing(frame, 'hip', axis, 0.95 * lying, /^(?!root)/);
      const drop = before - trunk(frame);
      for (let part = 0; part < clip.parts.length; part++) if (clip.parts[part] !== 'root') matrices[frame * stride + part * 16 + 13] += drop;
      // The arm underneath comes to rest out in front of her, not through her hips.
      const at = (joint: string) => new Vector3().fromArray(matrices, frame * stride + clip.parts.indexOf(joint) * 16 + 12),
        under = at('foreArmL').y < at('foreArmR').y ? 'L' : 'R',
        reach = at('foreArm' + under).sub(at('arm' + under)).setY(0),
        front = m.fromArray(matrices, frame * stride + clip.parts.indexOf('torso') * 16).multiply(turn.fromArray(clip.binds!, clip.parts.indexOf('torso') * 16)),
        ahead = new Vector3(1, 0, 0).transformDirection(front).setY(0);
      swing(frame, 'arm' + under, up, Math.sign(reach.z * ahead.x - reach.x * ahead.z) * 0.95 * lying, new RegExp('^(arm|foreArm|hand|weaponSocket)' + under));
    }
  }
}
